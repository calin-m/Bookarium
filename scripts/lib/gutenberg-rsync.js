/**
 * Shared Project Gutenberg multi-host `rsync` / WSL-`rsync` engine helpers.
 *
 * @module scripts/lib/gutenberg-rsync
 * @scope Shared zero-dependency Project Gutenberg `rsync` host ordering, transfer-engine discovery, transport-error detection, and single-archive feed downloads across `sync-r2-assets.js` and `sync-gutenberg-catalog.js`.
 * @invariant Strictly permit only official Project Gutenberg `rsync` hosts (`aleph.gutenberg.org` ↔ `rsync.ibiblio.org`), reject legacy `--source=https` mirror requests in `resolveTransferEngine`, invoke `rsync` / `wsl` strictly with `{ shell: false }`, and require exit `0` + relative `.` destination on `runRsyncFileDownload` feed transfers.
 * @rationale Centralizes Project Gutenberg Robot Access & Mirroring Policy `rsync` failover logic without third-party dependencies, avoiding Windows drive-letter path bugs under WSL and giving catalog feed ingestion a resilient port-873 fallback when HTTPS stalls or is throttled.
 * @adr ADR-083, ADR-084
 */

const { spawn, spawnSync } = require('child_process');

const RSYNC_HOSTS = Object.freeze({
  aleph: 'aleph.gutenberg.org',
  ibiblio: 'rsync.ibiblio.org',
});

const RSYNC_HOST_OPTIONS = new Set(['auto', 'aleph', 'ibiblio']);
const DEFAULT_RSYNC_CONTIMEOUT_SECONDS = 20;
const DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS = 90;
const ALLOWED_RSYNC_FEED_FILES = new Set(['rdf-files.tar.bz2', 'pg_catalog.csv.gz']);
const ALLOWED_RSYNC_HOST_SET = new Set(Object.values(RSYNC_HOSTS));

function extractRsyncHost(remoteSource = '') {
  const str = String(remoteSource || '');
  const idx = str.indexOf('::');
  return idx > 0 ? str.slice(0, idx) : str || null;
}

function resolveRsyncHostOrder(rsyncHost = 'auto') {
  const normalized = String(rsyncHost || 'auto').trim().toLowerCase();
  if (!RSYNC_HOST_OPTIONS.has(normalized)) {
    throw new Error(`Unsupported --rsync-host "${rsyncHost}". Expected auto, aleph, or ibiblio.`);
  }
  if (normalized === 'ibiblio') {
    return [RSYNC_HOSTS.ibiblio, RSYNC_HOSTS.aleph];
  }
  return [RSYNC_HOSTS.aleph, RSYNC_HOSTS.ibiblio];
}

function buildRsyncSourcesForOrder(hostOrder, moduleName = 'gutenberg-epub') {
  const hosts =
    Array.isArray(hostOrder) && hostOrder.length > 0 ? hostOrder : resolveRsyncHostOrder('auto');
  return hosts.map((host) => `${host}::${moduleName}`);
}

function resolveTransferEngine(requestedSource = 'auto', platform = process.platform, spawnSyncFn = spawnSync) {
  if (requestedSource === 'https') {
    throw new Error(
      'Bulk HTTPS asset sync has been retired per Project Gutenberg Robot Access Policy. Use native rsync or Windows WSL rsync (--source=auto|rsync|wsl-rsync).'
    );
  }
  if (requestedSource === 'wsl-rsync') return 'wsl-rsync';

  const hasNativeRsync = (() => {
    try {
      const check = spawnSyncFn('rsync', ['--version'], {
        encoding: 'utf8',
        shell: false,
        stdio: 'ignore',
      });
      return check && check.status === 0;
    } catch {
      return false;
    }
  })();

  if (requestedSource === 'rsync') {
    if (hasNativeRsync) return 'rsync';
    if (platform === 'win32') return 'wsl-rsync';
    throw new Error(
      'Native rsync binary not found on PATH. Install rsync before running r2:sync (bulk HTTPS mirror scraping is retired).'
    );
  }

  if (hasNativeRsync) return 'rsync';
  if (platform === 'win32') {
    const hasWslRsync = (() => {
      try {
        const check = spawnSyncFn('wsl', ['rsync', '--version'], {
          encoding: 'utf8',
          shell: false,
          stdio: 'ignore',
        });
        return check && check.status === 0;
      } catch {
        return false;
      }
    })();
    if (hasWslRsync) return 'wsl-rsync';
  }
  throw new Error(
    'rsync (or Windows WSL rsync) is required for Bookarium R2 asset sync; bulk HTTPS mirror scraping is disabled per Project Gutenberg Robot Access Policy.'
  );
}

function isRsyncTransportError(stderr = '') {
  return /(?:timed out|timeout waiting|connection refused|connection reset|connection unexpectedly closed|broken pipe|max connections|error in rsync protocol data stream|unexpected end of file|socket error|io timeout|name or service not known)/i.test(
    String(stderr || '')
  );
}

function isAllowedRsyncFeedFile(fileName) {
  return ALLOWED_RSYNC_FEED_FILES.has(String(fileName || '').trim());
}

function resolveFeedRsyncRemoteSpec(host, fileName, moduleName = 'gutenberg-epub') {
  const cleanHost = String(host || '').trim().toLowerCase();
  const cleanFile = String(fileName || '').trim();
  if (!ALLOWED_RSYNC_HOST_SET.has(cleanHost)) {
    throw new Error(`Unsupported rsync host "${host}" for catalog feed download.`);
  }
  if (!isAllowedRsyncFeedFile(cleanFile)) {
    throw new Error(`Unsupported catalog feed file "${fileName}" for rsync download.`);
  }
  if (moduleName !== 'gutenberg-epub') {
    throw new Error(`Unsupported rsync module "${moduleName}" for catalog feed download.`);
  }
  return `${cleanHost}::${moduleName}/feeds/${cleanFile}`;
}

function runRsyncFileDownload({
  fileName,
  destDir,
  host = RSYNC_HOSTS.aleph,
  useWsl = false,
  contimeoutSeconds = DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  timeoutSeconds = DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  spawnFn = spawn,
}) {
  return new Promise((resolve, reject) => {
    let remoteSpec;
    try {
      remoteSpec = resolveFeedRsyncRemoteSpec(host, fileName);
    } catch (err) {
      reject(err);
      return;
    }

    const cleanContimeout =
      Number.isInteger(contimeoutSeconds) && contimeoutSeconds > 0
        ? contimeoutSeconds
        : DEFAULT_RSYNC_CONTIMEOUT_SECONDS;
    const cleanTimeout =
      Number.isInteger(timeoutSeconds) && timeoutSeconds > 0
        ? timeoutSeconds
        : DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS;

    const rsyncArgs = [
      '-tz',
      '--partial',
      `--contimeout=${cleanContimeout}`,
      `--timeout=${cleanTimeout}`,
      remoteSpec,
      '.',
    ];
    const cmd = useWsl ? 'wsl' : 'rsync';
    const args = useWsl ? ['rsync', ...rsyncArgs] : rsyncArgs;

    let stderr = '';
    const child = spawnFn(cmd, args, {
      cwd: destDir,
      shell: false,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4096) stderr += chunk.toString('utf8');
      });
    }
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0 && !isRsyncTransportError(stderr)) {
        resolve({ exitCode: code, stderr, remoteSpec, host });
      } else {
        reject(new Error(`${cmd} exited with code ${code}: ${stderr.trim() || 'transfer error'}`));
      }
    });
  });
}

module.exports = {
  RSYNC_HOSTS,
  RSYNC_HOST_OPTIONS,
  DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  ALLOWED_RSYNC_FEED_FILES,
  extractRsyncHost,
  resolveRsyncHostOrder,
  buildRsyncSourcesForOrder,
  resolveTransferEngine,
  isRsyncTransportError,
  isAllowedRsyncFeedFile,
  resolveFeedRsyncRemoteSpec,
  runRsyncFileDownload,
};
