/**
 * @module scripts/build-dictionary-shards
 * @scope Zero-dependency offline CLI compiler transforming Project Gutenberg Webster's 1913 plain text (`#29765`) or JSON seed maps into bounded 2-letter gzipped dictionary shards (`dict/en/<prefix>.json.gz`) for private Cloudflare R2 storage.
 * @invariant Enforce max `3` definitions per headword, max `240` chars per definition, and `<= 512 KiB` uncompressed JSON per shard; reject invalid/empty input paths; keep all R2 uploads strictly behind `scripts/lib/r2-sigv4.js` `isAllowedR2EndpointUrl` AWS SigV4 `PUT` at bounded concurrency `8` (`--upload`); and export `parseWebsters1913Text`, `buildDictionaryShardsMap`, and `serializeDictionaryShards` for deterministic testing.
 * @rationale Pre-compiling public-domain classic lexicography offline avoids shipping a multi-megabyte lexicon inside the web bundle or making external dictionary API calls at runtime.
 * @adr ADR-083, ADR-084, ADR-095
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const {
  EMPTY_PAYLOAD_SHA256,
  assertValidR2ConfigIfPresent,
  isAllowedR2EndpointUrl,
  signR2Request,
  runWithConcurrency,
} = require('./lib/r2-sigv4');

const MAX_DEFS_PER_WORD = 3;
const MAX_DEF_LENGTH = 240;
const MAX_SHARD_UNCOMPRESSED_BYTES = 512 * 1024;
const PREFIX_REGEX = /^[a-z]{1,2}$/;

function cleanDefinitionText(raw) {
  return String(raw || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DEF_LENGTH);
}

/**
 * Parses a simplified Webster's 1913 Project Gutenberg plain-text extract into
 * `{ [headword]: { pos?, defs: string[] } }`.
 */
function parseWebsters1913Text(rawText) {
  const entries = Object.create(null);
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');

  let currentWord = null;
  let currentPos = '';
  let currentDefs = [];

  const flush = () => {
    if (!currentWord || currentDefs.length === 0) return;
    const existing = entries[currentWord];
    const mergedDefs = existing ? [...existing.defs] : [];
    for (const def of currentDefs) {
      if (mergedDefs.length >= MAX_DEFS_PER_WORD) break;
      if (def && !mergedDefs.includes(def)) {
        mergedDefs.push(def);
      }
    }
    if (mergedDefs.length > 0) {
      const nextEntry = { defs: mergedDefs };
      const pos = existing?.pos || currentPos;
      if (pos) nextEntry.pos = pos;
      entries[currentWord] = nextEntry;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Uppercase headword line (e.g. "ALACK" or "BLITHE")
    if (/^[A-Z][A-Z'-]{1,39}$/.test(trimmed)) {
      flush();
      currentWord = trimmed.toLowerCase();
      currentPos = '';
      currentDefs = [];
      continue;
    }

    if (!currentWord) continue;

    // Match optional part-of-speech + "Defn: ..."
    const posMatch = trimmed.match(/^(?:(?:[A-Za-z]+,\s*)?(n|v|v\.\s*[ti]|adj|adv|prep|interj|conj|pron)\.)\s*(.*)$/i);
    if (posMatch) {
      if (!currentPos) currentPos = `${posMatch[1].toLowerCase().replace(/\s+/g, '')}.`;
      const rest = posMatch[2].replace(/^Defn:\s*/i, '').trim();
      if (rest && currentDefs.length < MAX_DEFS_PER_WORD) {
        currentDefs.push(cleanDefinitionText(rest));
      }
      continue;
    }

    const defnMatch = trimmed.match(/^Defn:\s*(.+)$/i);
    if (defnMatch && currentDefs.length < MAX_DEFS_PER_WORD) {
      currentDefs.push(cleanDefinitionText(defnMatch[1]));
    }
  }
  flush();
  return entries;
}

/**
 * Buckets normalized headwords into 2-letter prefix shards (`a`..`zz`), enforcing
 * max `3` definitions per word and max `240` chars per definition.
 */
function buildDictionaryShardsMap(rawEntries) {
  const shards = new Map();
  const sortedWords = Object.keys(rawEntries || {}).sort();

  for (const word of sortedWords) {
    const normalizedWord = word.trim().toLowerCase();
    const letters = normalizedWord.replace(/[^a-z]/g, '');
    const prefix = letters.slice(0, 2);
    if (!PREFIX_REGEX.test(prefix)) continue;

    const rawEntry = rawEntries[word];
    if (!rawEntry || !Array.isArray(rawEntry.defs)) continue;
    const defs = rawEntry.defs
      .map(cleanDefinitionText)
      .filter(Boolean)
      .slice(0, MAX_DEFS_PER_WORD);
    if (defs.length === 0) continue;

    if (!shards.has(prefix)) {
      shards.set(prefix, Object.create(null));
    }
    const bucket = shards.get(prefix);
    const out = { defs };
    if (typeof rawEntry.pos === 'string' && rawEntry.pos.trim()) {
      out.pos = rawEntry.pos.trim().slice(0, 24);
    }
    bucket[normalizedWord] = out;
  }

  return shards;
}

/**
 * Serializes and gzips every shard while enforcing the `512 KiB` uncompressed ceiling.
 */
function serializeDictionaryShards(shardsMap) {
  const artifacts = [];
  for (const [prefix, entries] of Array.from(shardsMap.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
    const json = JSON.stringify(entries);
    const uncompressedBytes = Buffer.byteLength(json, 'utf-8');
    if (uncompressedBytes > MAX_SHARD_UNCOMPRESSED_BYTES) {
      throw new Error(
        `Dictionary shard "${prefix}" exceeds ${MAX_SHARD_UNCOMPRESSED_BYTES} byte uncompressed limit (${uncompressedBytes} bytes).`
      );
    }
    const gzipped = zlib.gzipSync(Buffer.from(json, 'utf-8'), { level: 9 });
    artifacts.push({
      prefix,
      key: `dict/en/${prefix}.json.gz`,
      wordCount: Object.keys(entries).length,
      uncompressedBytes,
      gzipped,
    });
  }
  return artifacts;
}

function parseCliArgs(argv) {
  const args = { input: '', outDir: '', upload: false, dryRun: false };
  for (const token of argv) {
    if (token.startsWith('--input=')) args.input = token.slice('--input='.length);
    else if (token.startsWith('--out-dir=')) args.outDir = token.slice('--out-dir='.length);
    else if (token === '--upload') args.upload = true;
    else if (token === '--dry-run') args.dryRun = true;
  }
  return args;
}

async function uploadShardToR2(config, artifact) {
  const signed = signR2Request({
    config,
    method: 'PUT',
    key: artifact.key,
    payloadHash: EMPTY_PAYLOAD_SHA256,
    contentType: 'application/json',
  });
  if (!isAllowedR2EndpointUrl(signed.url)) {
    throw new Error(`Refusing non-allowlisted R2 upload endpoint for ${artifact.key}.`);
  }
  const res = await fetch(signed.url, {
    method: 'PUT',
    headers: {
      ...signed.headers,
      'Content-Encoding': 'gzip',
    },
    body: artifact.gzipped,
    redirect: 'manual',
  });
  if (!res.ok) {
    throw new Error(`Failed uploading ${artifact.key}: HTTP ${res.status}`);
  }
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.input) {
    console.error('Usage: node scripts/build-dictionary-shards.js --input=<file> [--out-dir=<dir>] [--upload] [--dry-run]');
    process.exit(1);
  }

  const inputPath = path.resolve(args.input);
  const raw = fs.readFileSync(inputPath, 'utf-8');
  const parsedEntries = inputPath.endsWith('.json')
    ? JSON.parse(raw)
    : parseWebsters1913Text(raw);

  const shardsMap = buildDictionaryShardsMap(parsedEntries);
  const artifacts = serializeDictionaryShards(shardsMap);
  const totalGzipBytes = artifacts.reduce((sum, a) => sum + a.gzipped.byteLength, 0);
  const totalWords = artifacts.reduce((sum, a) => sum + a.wordCount, 0);

  console.log(
    `Built ${artifacts.length} dictionary shard(s) covering ${totalWords} headwords (${(totalGzipBytes / 1024).toFixed(1)} KiB gzipped).`
  );

  if (args.outDir && !args.dryRun) {
    const outRoot = path.resolve(args.outDir);
    fs.mkdirSync(outRoot, { recursive: true });
    for (const artifact of artifacts) {
      fs.writeFileSync(path.join(outRoot, `${artifact.prefix}.json.gz`), artifact.gzipped);
    }
    console.log(`Wrote ${artifacts.length} shard file(s) to ${outRoot}.`);
  }

  if (args.upload && !args.dryRun) {
    const config = assertValidR2ConfigIfPresent(process.env);
    if (!config) {
      throw new Error('R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY are required for --upload.');
    }
    await runWithConcurrency(artifacts, 8, async (artifact) => {
      await uploadShardToR2(config, artifact);
    });
    console.log(`Uploaded ${artifacts.length} shard(s) to private R2 prefix dict/en/.`);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}

module.exports = {
  MAX_DEFS_PER_WORD,
  MAX_DEF_LENGTH,
  MAX_SHARD_UNCOMPRESSED_BYTES,
  parseWebsters1913Text,
  buildDictionaryShardsMap,
  serializeDictionaryShards,
};
