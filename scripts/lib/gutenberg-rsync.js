/**
 * Shared Project Gutenberg multi-host `rsync` / WSL-`rsync` engine helpers.
 *
 * @module scripts/lib/gutenberg-rsync
 * @scope Shared zero-dependency Project Gutenberg `rsync` host ordering (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), `--list-only` feed freshness probing, `--progress` telemetry parsing, transport-error detection, and throttled single-archive feed downloads across `sync-r2-assets.js` and `sync-gutenberg-catalog.js`.
 * @invariant Strictly permit only official Project Gutenberg `rsync` hosts (`ftp.ibiblio.org` <-> `aleph.gutenberg.org`), prioritize fast/current `ftp.ibiblio.org` -> `aleph.gutenberg.org` under `--rsync-host=auto` (ranking strictly newer server `mtime` first via `--list-only --no-motd` `probeRsyncFeedMetadata` + `rankFeedHostsByFreshness` across both catalog feeds and R2 asset transfers), validate operands via `assertSafeRsyncOperand` and emit `--` end-of-options guards before remote/local operands (and `['--', 'rsync', ...]` under `useWsl`), support optional integer `--max-size=` transfer bounds in `runRsyncFileDownload`, reject legacy `--source=https` requests, invoke `rsync` / `wsl` strictly with `{ shell: false }`, share `--progress` output parsing (`parseRsyncProgressLine`) across catalog and R2 pipelines, and enforce `{ '--no-motd', '--progress' }` + sustained `< 64 KB/s` throttle abort + exit `0` verification on single-file feed transfers.
 * @rationale Centralizes Project Gutenberg Robot Access & Mirroring Policy `rsync` failover logic without third-party dependencies, hardens child-process argv boundaries against leading-dash option injection (`CWE-88`), retires HTTPS feed scraping and timed-out `rsync.ibiblio.org` in favor of live official `ftp.ibiblio.org` primary -> `aleph.gutenberg.org` failover, aligns Step 1 catalog feeds and Step 2 R2 delta sync onto the freshest mirror via `--list-only`, and mirrors live speed/ETA progress into `scripts/lib/cli-progress.js`.
 * @adr ADR-080, ADR-083, ADR-084, ADR-089
 */

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const RSYNC_HOSTS = Object.freeze({
  aleph: 'aleph.gutenberg.org',
  ibiblio: 'ftp.ibiblio.org',
});

const RSYNC_HOST_OPTIONS = new Set(['auto', 'aleph', 'ibiblio']);
const DEFAULT_RSYNC_CONTIMEOUT_SECONDS = 20;
const DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS = 90;
const DEFAULT_FEED_THROTTLE_WARMUP_MS = 45_000;
const DEFAULT_MIN_FEED_BYTES_PER_SEC = 64 * 1024;
const DEFAULT_FEED_HEARTBEAT_INTERVAL_MS = 30_000;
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
  if (normalized === 'aleph') {
    return [RSYNC_HOSTS.aleph, RSYNC_HOSTS.ibiblio];
  }
  return [RSYNC_HOSTS.ibiblio, RSYNC_HOSTS.aleph];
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
      'Native rsync binary not found on PATH. Install rsync before running Bookarium PG rsync pipelines (bulk HTTPS mirror scraping is retired).'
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
    'rsync (or Windows WSL rsync) is required for Bookarium PG rsync transfers; bulk HTTPS mirror scraping is disabled per Project Gutenberg Robot Access Policy.'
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

function assertSafeRsyncOperand(operand, label = 'rsync operand') {
  const value = String(operand || '').trim();
  if (!value || value.startsWith('-') || /[\r\n\0]/.test(value)) {
    throw new Error(`Unsafe ${label} rejected (option-injection guard).`);
  }
  return value;
}

function resolveFeedRsyncRemoteSpec(host, fileName, moduleName = 'gutenberg-epub') {
  const cleanHost = assertSafeRsyncOperand(String(host || '').trim().toLowerCase(), 'rsync host');
  const cleanFile = assertSafeRsyncOperand(String(fileName || '').trim(), 'rsync feed file');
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

function parseRsyncListEntry(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || !trimmed.startsWith('-')) return null;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 5) return null;
  const [, rawSize, rawDate, rawTime, ...nameParts] = tokens;
  const cleanSizeDigits = rawSize.replaceAll(',', '');
  if (!/^[\d,]+$/.test(rawSize) || !/^\d+$/.test(cleanSizeDigits)) return null;
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(rawDate) || !/^\d{2}:\d{2}:\d{2}$/.test(rawTime)) {
    return null;
  }
  const sizeBytes = Number.parseInt(cleanSizeDigits, 10);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) return null;

  const [year, month, day] = rawDate.split('/').map((n) => Number.parseInt(n, 10));
  const [hour, minute, second] = rawTime.split(':').map((n) => Number.parseInt(n, 10));
  const mtimeMs = Date.UTC(year, month - 1, day, hour, minute, second);
  if (!Number.isFinite(mtimeMs)) return null;

  return {
    fileName: nameParts.join(' '),
    sizeBytes,
    mtimeMs,
    mtimeLabel: `${rawDate} ${rawTime}`,
  };
}

function parseRsyncSpeedToBytesPerSec(rateToken) {
  const clean = String(rateToken || '').trim();
  if (!clean.toLowerCase().endsWith('b/s')) return 0;
  const unitChar = clean.slice(-4, -3).toLowerCase();
  let multiplier = 1;
  let numEndIdx = clean.length - 3;
  if (unitChar === 'k' || unitChar === 'm' || unitChar === 'g' || unitChar === 't') {
    numEndIdx = clean.length - 4;
    if (unitChar === 'k') multiplier = 1024;
    else if (unitChar === 'm') multiplier = 1024 * 1024;
    else if (unitChar === 'g') multiplier = 1024 * 1024 * 1024;
    else if (unitChar === 't') multiplier = 1024 * 1024 * 1024 * 1024;
  }
  const value = Number.parseFloat(clean.slice(0, numEndIdx));
  if (!Number.isFinite(value) || value < 0) return 0;
  return value * multiplier;
}

function parseRsyncProgressLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return null;
  const tokens = trimmed.split(/\s+/);
  if (tokens.length < 4) return null;
  const [rawBytes, rawPct, rawSpeed, rawEta, ...rest] = tokens;
  const cleanBytesDigits = rawBytes.replaceAll(',', '');
  if (!/^[\d,]+$/.test(rawBytes) || !/^\d+$/.test(cleanBytesDigits) || !/^\d{1,3}%$/.test(rawPct)) {
    return null;
  }
  if (!rawSpeed.toLowerCase().endsWith('b/s') || !/^\d+:\d{2}:\d{2}$/.test(rawEta)) {
    return null;
  }
  const transferredBytes = Number.parseInt(cleanBytesDigits, 10);
  const percent = Number.parseInt(rawPct.slice(0, -1), 10);
  if (!Number.isSafeInteger(transferredBytes) || !Number.isInteger(percent)) return null;
  const speedBytesPerSec = parseRsyncSpeedToBytesPerSec(rawSpeed);
  const trailing = rest.join(' ');
  const isComplete = trailing.includes('to-chk=0/');
  return {
    transferredBytes,
    percent: Math.min(100, Math.max(0, percent)),
    speedBytesPerSec,
    speedLabel: rawSpeed,
    eta: rawEta,
    isComplete,
  };
}

function probeRsyncFeedMetadata({
  fileName,
  host = RSYNC_HOSTS.ibiblio,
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
      `--contimeout=${cleanContimeout}`,
      `--timeout=${cleanTimeout}`,
      '--list-only',
      '--no-motd',
      '--',
      remoteSpec,
    ];
    const cmd = useWsl ? 'wsl' : 'rsync';
    const args = useWsl ? ['--', 'rsync', ...rsyncArgs] : rsyncArgs;

    let stdout = '';
    let stderr = '';
    const child = spawnFn(cmd, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        if (stdout.length < 8192) stdout += chunk.toString('utf8');
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4096) stderr += chunk.toString('utf8');
      });
    }
    child.on('error', (err) => {
      resolve({
        ok: false,
        host,
        remoteSpec,
        fileName,
        sizeBytes: null,
        mtimeMs: 0,
        mtimeLabel: null,
        errorMessage: err.message,
      });
    });
    child.on('close', (code) => {
      let matchedEntry = null;
      for (const line of stdout.split(/[\r\n]+/)) {
        const entry = parseRsyncListEntry(line);
        if (entry && entry.fileName === fileName) {
          matchedEntry = entry;
          break;
        }
      }
      if (code === 0 && matchedEntry && !isRsyncTransportError(stderr)) {
        resolve({
          ok: true,
          host,
          remoteSpec,
          fileName,
          sizeBytes: matchedEntry.sizeBytes,
          mtimeMs: matchedEntry.mtimeMs,
          mtimeLabel: matchedEntry.mtimeLabel,
          errorMessage: null,
        });
      } else {
        resolve({
          ok: false,
          host,
          remoteSpec,
          fileName,
          sizeBytes: null,
          mtimeMs: 0,
          mtimeLabel: null,
          errorMessage: stderr.trim() || `${cmd} --list-only exited with code ${code}`,
        });
      }
    });
  });
}

function rankFeedHostsByFreshness(hostOrder, probeResults = []) {
  const hosts =
    Array.isArray(hostOrder) && hostOrder.length > 0 ? hostOrder : resolveRsyncHostOrder('auto');
  const probes = Array.isArray(probeResults) ? probeResults : [];
  const probeByHost = new Map(probes.filter(Boolean).map((p) => [p.host, p]));
  const baseIndex = new Map(hosts.map((h, i) => [h, i]));

  return [...hosts].sort((a, b) => {
    const pa = probeByHost.get(a);
    const pb = probeByHost.get(b);
    const aOk = Boolean(pa && pa.ok);
    const bOk = Boolean(pb && pb.ok);
    if (aOk !== bOk) return aOk ? -1 : 1;
    const aTime = aOk && typeof pa.mtimeMs === 'number' ? pa.mtimeMs : 0;
    const bTime = bOk && typeof pb.mtimeMs === 'number' ? pb.mtimeMs : 0;
    if (aTime !== bTime) return bTime - aTime;
    return (baseIndex.get(a) ?? 0) - (baseIndex.get(b) ?? 0);
  });
}

function runRsyncFileDownload({
  fileName,
  destDir,
  host = RSYNC_HOSTS.ibiblio,
  useWsl = false,
  contimeoutSeconds = DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  timeoutSeconds = DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  maxSizeBytes = null,
  expectedBytes = 0,
  allowThrottleAbort = false,
  throttleWarmupMs = DEFAULT_FEED_THROTTLE_WARMUP_MS,
  minBytesPerSec = DEFAULT_MIN_FEED_BYTES_PER_SEC,
  heartbeatIntervalMs = DEFAULT_FEED_HEARTBEAT_INTERVAL_MS,
  onProgress = null,
  nowFn = Date.now,
  spawnFn = spawn,
}) {
  return new Promise((resolve, reject) => {
    let remoteSpec;
    try {
      remoteSpec = resolveFeedRsyncRemoteSpec(host, fileName);
      if (
        maxSizeBytes !== null &&
        maxSizeBytes !== undefined &&
        (!Number.isSafeInteger(maxSizeBytes) || maxSizeBytes <= 0)
      ) {
        throw new Error(`Invalid maxSizeBytes "${maxSizeBytes}" for rsync transfer.`);
      }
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
      '--no-links',
      '--no-devices',
      '--no-specials',
      '--partial',
      '--no-motd',
      '--progress',
      ...(Number.isSafeInteger(maxSizeBytes) && maxSizeBytes > 0
        ? [`--max-size=${maxSizeBytes}`]
        : []),
      `--contimeout=${cleanContimeout}`,
      `--timeout=${cleanTimeout}`,
      '--',
      remoteSpec,
      '.',
    ];
    const cmd = useWsl ? 'wsl' : 'rsync';
    const args = useWsl ? ['--', 'rsync', ...rsyncArgs] : rsyncArgs;

    let stderr = '';
    let stdoutTail = '';
    const startedAtMs = nowFn();
    let settled = false;
    let throttleError = null;
    let lastTransferredBytes = 0;
    let heartbeatTimer = null;

    const clearHeartbeat = () => {
      if (heartbeatTimer !== null) {
        clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const child = spawnFn(cmd, args, {
      cwd: destDir,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const rejectOnce = (err) => {
      if (settled) return;
      settled = true;
      clearHeartbeat();
      reject(err);
    };

    const resolveOnce = (val) => {
      if (settled) return;
      settled = true;
      clearHeartbeat();
      resolve(val);
    };

    if (
      typeof onProgress === 'function' &&
      Number.isFinite(heartbeatIntervalMs) &&
      heartbeatIntervalMs > 0
    ) {
      heartbeatTimer = setInterval(() => {
        if (settled) return;
        const elapsedMs = Math.max(0, nowFn() - startedAtMs);
        const elapsedSec = Math.max(0.1, elapsedMs / 1000);
        let observedBytes = lastTransferredBytes;
        try {
          const targetPath = path.join(destDir, fileName);
          if (fs.existsSync(targetPath)) {
            observedBytes = Math.max(observedBytes, fs.statSync(targetPath).size);
          }
        } catch {
          // Ignore transient partial-file stat errors while rsync renames
        }
        const totalBytes =
          Number.isSafeInteger(expectedBytes) && expectedBytes > 0 ? expectedBytes : 0;
        const percent =
          totalBytes > 0 ? Math.min(99, Math.round((observedBytes / totalBytes) * 100)) : 0;
        const avgSpeedBps = observedBytes / elapsedSec;
        onProgress({
          transferredBytes: observedBytes,
          totalBytes,
          percent,
          speedBytesPerSec: avgSpeedBps,
          speedMBps: avgSpeedBps / (1024 * 1024),
          eta: '',
          elapsedSec,
          host,
          isComplete: false,
          isHeartbeat: true,
        });
      }, heartbeatIntervalMs);
      if (typeof heartbeatTimer.unref === 'function') {
        heartbeatTimer.unref();
      }
    }

    const handleProgressChunk = (chunkText) => {
      const combined = stdoutTail + chunkText;
      const parts = combined.split(/[\r\n]+/);
      stdoutTail = combined.endsWith('\r') || combined.endsWith('\n') ? '' : parts.pop() || '';
      for (const part of parts) {
        const parsed = parseRsyncProgressLine(part);
        if (!parsed) continue;
        lastTransferredBytes = Math.max(lastTransferredBytes, parsed.transferredBytes);
        const elapsedMs = Math.max(0, nowFn() - startedAtMs);
        const elapsedSec = Math.max(0.1, elapsedMs / 1000);
        const avgSpeedBps = lastTransferredBytes / elapsedSec;
        const speedBytesPerSec =
          parsed.speedBytesPerSec > 0 ? parsed.speedBytesPerSec : avgSpeedBps;

        if (typeof onProgress === 'function') {
          onProgress({
            transferredBytes: parsed.transferredBytes,
            totalBytes:
              Number.isSafeInteger(expectedBytes) && expectedBytes > 0 ? expectedBytes : 0,
            percent: parsed.percent,
            speedBytesPerSec,
            speedMBps: speedBytesPerSec / (1024 * 1024),
            eta: parsed.eta,
            elapsedSec,
            host,
            isComplete: parsed.isComplete,
          });
        }

        if (
          allowThrottleAbort &&
          !parsed.isComplete &&
          elapsedMs >= throttleWarmupMs &&
          speedBytesPerSec < minBytesPerSec &&
          avgSpeedBps < minBytesPerSec
        ) {
          const effectiveBps = Math.max(speedBytesPerSec, avgSpeedBps);
          const kbps = (effectiveBps / 1024).toFixed(1);
          const minKbps = Math.round(minBytesPerSec / 1024);
          throttleError = new Error(
            `rsync mirror ${host} throttled at ${kbps} KB/s (< ${minKbps} KB/s floor); switching mirror`
          );
          if (typeof child.kill === 'function') {
            child.kill('SIGTERM');
          }
          rejectOnce(throttleError);
          break;
        }
      }
    };

    if (child.stdout) {
      child.stdout.on('data', (chunk) => {
        if (settled) return;
        handleProgressChunk(chunk.toString('utf8'));
      });
    }
    if (child.stderr) {
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 4096) stderr += chunk.toString('utf8');
      });
    }
    child.on('error', (err) => rejectOnce(throttleError || err));
    child.on('close', (code) => {
      if (!settled && stdoutTail.trim()) {
        handleProgressChunk('\n');
      }
      if (throttleError) {
        rejectOnce(throttleError);
      } else if (code === 0 && !isRsyncTransportError(stderr)) {
        resolveOnce({ exitCode: code, stderr, remoteSpec, host, lastTransferredBytes });
      } else {
        rejectOnce(new Error(`${cmd} exited with code ${code}: ${stderr.trim() || 'transfer error'}`));
      }
    });
  });
}

module.exports = {
  RSYNC_HOSTS,
  RSYNC_HOST_OPTIONS,
  DEFAULT_RSYNC_CONTIMEOUT_SECONDS,
  DEFAULT_RSYNC_TRANSFER_TIMEOUT_SECONDS,
  DEFAULT_FEED_THROTTLE_WARMUP_MS,
  DEFAULT_MIN_FEED_BYTES_PER_SEC,
  DEFAULT_FEED_HEARTBEAT_INTERVAL_MS,
  ALLOWED_RSYNC_FEED_FILES,
  extractRsyncHost,
  resolveRsyncHostOrder,
  buildRsyncSourcesForOrder,
  resolveTransferEngine,
  isRsyncTransportError,
  isAllowedRsyncFeedFile,
  assertSafeRsyncOperand,
  resolveFeedRsyncRemoteSpec,
  parseRsyncListEntry,
  parseRsyncSpeedToBytesPerSec,
  parseRsyncProgressLine,
  probeRsyncFeedMetadata,
  rankFeedHostsByFreshness,
  runRsyncFileDownload,
};
