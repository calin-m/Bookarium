// @vitest-environment node
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { createRequire } from 'module';
import { describe, it, expect, vi } from 'vitest';

const require = createRequire(import.meta.url);
const {
  RSYNC_HOSTS,
  RSYNC_HOST_OPTIONS,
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
} = require('./gutenberg-rsync');

function createMockChildProcess(exitCode = 0, stderrText = '', stdoutChunks: string[] = []) {
  const child = new EventEmitter() as EventEmitter & {
    stdout: PassThrough;
    stderr: PassThrough;
    kill: ReturnType<typeof vi.fn>;
  };
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = vi.fn();
  queueMicrotask(() => {
    for (const chunk of stdoutChunks) {
      child.stdout.emit('data', Buffer.from(chunk, 'utf8'));
    }
    if (stderrText) child.stderr.emit('data', Buffer.from(stderrText, 'utf8'));
    child.stdout.end();
    child.stderr.end();
    child.emit('close', exitCode);
  });
  return child;
}

describe('scripts/lib/gutenberg-rsync', () => {
  it('enforces allowed rsync hosts, ftp.ibiblio.org-first auto ordering, sources, and error detection', () => {
    expect(RSYNC_HOSTS).toEqual({
      aleph: 'aleph.gutenberg.org',
      ibiblio: 'ftp.ibiblio.org',
    });
    expect(Array.from(RSYNC_HOST_OPTIONS)).toEqual(['auto', 'aleph', 'ibiblio']);
    expect(extractRsyncHost('ftp.ibiblio.org::gutenberg-epub/feeds/pg_catalog.csv.gz')).toBe(
      'ftp.ibiblio.org'
    );
    expect(resolveRsyncHostOrder('auto')).toEqual(['ftp.ibiblio.org', 'aleph.gutenberg.org']);
    expect(resolveRsyncHostOrder('aleph')).toEqual(['aleph.gutenberg.org', 'ftp.ibiblio.org']);
    expect(resolveRsyncHostOrder('ibiblio')).toEqual(['ftp.ibiblio.org', 'aleph.gutenberg.org']);
    expect(() => resolveRsyncHostOrder('evil.example.com')).toThrow(/Unsupported --rsync-host/);

    expect(buildRsyncSourcesForOrder(['ftp.ibiblio.org'], 'gutenberg-epub')).toEqual([
      'ftp.ibiblio.org::gutenberg-epub',
    ]);
    expect(isRsyncTransportError('rsync error: timeout waiting for daemon connection (code 35)')).toBe(
      true
    );
    expect(isRsyncTransportError('file has vanished: 12345')).toBe(false);
  });

  it('resolves native rsync vs Windows WSL rsync and rejects deprecated HTTPS asset mode', () => {
    expect(() => resolveTransferEngine('https', 'linux')).toThrow(/Bulk HTTPS asset sync has been retired/);
    expect(resolveTransferEngine('wsl-rsync', 'win32')).toBe('wsl-rsync');

    const winWslSpawnSync = vi.fn((cmd: string) => ({
      status: cmd === 'wsl' ? 0 : 1,
    }));
    expect(resolveTransferEngine('auto', 'win32', winWslSpawnSync)).toBe('wsl-rsync');
    expect(resolveTransferEngine('rsync', 'win32', winWslSpawnSync)).toBe('wsl-rsync');

    const linuxNativeSpawnSync = vi.fn((cmd: string) => ({
      status: cmd === 'rsync' ? 0 : 1,
    }));
    expect(resolveTransferEngine('auto', 'linux', linuxNativeSpawnSync)).toBe('rsync');

    const missingSpawnSync = vi.fn(() => ({ status: 1 }));
    expect(() => resolveTransferEngine('rsync', 'linux', missingSpawnSync)).toThrow(
      /Native rsync binary not found on PATH.*Bookarium PG rsync pipelines/
    );
    expect(() => resolveTransferEngine('auto', 'linux', missingSpawnSync)).toThrow(
      /rsync \(or Windows WSL rsync\) is required for Bookarium PG rsync transfers/
    );
  });

  it('validates allowed feed files and runs shell-free single-file rsync downloads', async () => {
    expect(isAllowedRsyncFeedFile('rdf-files.tar.bz2')).toBe(true);
    expect(isAllowedRsyncFeedFile('pg_catalog.csv.gz')).toBe(true);
    expect(isAllowedRsyncFeedFile('../etc/passwd')).toBe(false);
    expect(isAllowedRsyncFeedFile('index.html')).toBe(false);

    expect(resolveFeedRsyncRemoteSpec('aleph.gutenberg.org', 'pg_catalog.csv.gz')).toBe(
      'aleph.gutenberg.org::gutenberg-epub/feeds/pg_catalog.csv.gz'
    );
    expect(() => resolveFeedRsyncRemoteSpec('www.gutenberg.org', 'pg_catalog.csv.gz')).toThrow(
      /Unsupported rsync host/
    );
    expect(() => resolveFeedRsyncRemoteSpec('aleph.gutenberg.org', 'other.tar.gz')).toThrow(
      /Unsupported catalog feed file/
    );

    const calls: Array<{ cmd: string; args: string[]; opts: Record<string, unknown> }> = [];
    const okSpawn = vi.fn((cmd: string, args: string[], opts: Record<string, unknown>) => {
      calls.push({ cmd, args, opts });
      return createMockChildProcess(0, '', [
        'pg_catalog.csv.gz\n\r      2,031,616  36%  612.72kB/s    0:00:05\r      5,602,458 100%    1.16MB/s    0:00:04 (xfr#1, to-chk=0/1)\n',
      ]);
    });

    const progressUpdates: Array<{
      transferredBytes: number;
      totalBytes: number;
      percent: number;
      speedMBps: number;
      eta: string;
    }> = [];
    const res = await runRsyncFileDownload({
      fileName: 'pg_catalog.csv.gz',
      destDir: '/tmp/bookarium-feed',
      host: 'ftp.ibiblio.org',
      useWsl: true,
      contimeoutSeconds: 15,
      timeoutSeconds: 60,
      expectedBytes: 5602458,
      onProgress: (p: {
        transferredBytes: number;
        totalBytes: number;
        percent: number;
        speedMBps: number;
        eta: string;
      }) => progressUpdates.push(p),
      spawnFn: okSpawn,
    });
    expect(res.exitCode).toBe(0);
    expect(res.host).toBe('ftp.ibiblio.org');
    expect(calls[0]).toEqual({
      cmd: 'wsl',
      args: [
        '--',
        'rsync',
        '-tz',
        '--no-links',
        '--no-devices',
        '--no-specials',
        '--partial',
        '--no-motd',
        '--progress',
        '--contimeout=15',
        '--timeout=60',
        '--',
        'ftp.ibiblio.org::gutenberg-epub/feeds/pg_catalog.csv.gz',
        '.',
      ],
      opts: {
        cwd: '/tmp/bookarium-feed',
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    });
    expect(progressUpdates).toHaveLength(2);
    expect(progressUpdates[0]).toMatchObject({
      transferredBytes: 2031616,
      totalBytes: 5602458,
      percent: 36,
      eta: '0:00:05',
    });
    expect(progressUpdates[1]).toMatchObject({
      transferredBytes: 5602458,
      percent: 100,
      eta: '0:00:04',
    });

    const failSpawn = vi.fn(() => createMockChildProcess(35, 'timeout waiting for daemon connection'));
    await expect(
      runRsyncFileDownload({
        fileName: 'rdf-files.tar.bz2',
        destDir: '/tmp/bookarium-feed',
        host: 'aleph.gutenberg.org',
        useWsl: false,
        spawnFn: failSpawn,
      })
    ).rejects.toThrow(/rsync exited with code 35/);
  });

  it('probes --list-only freshness metadata, ranks newer mtime first, parses --progress speed tokens, and aborts sustained <64 KB/s transfers', async () => {
    expect(
      parseRsyncListEntry('-rw-rw-r--    126,928,584 2026/11/15 17:40:13 rdf-files.tar.bz2')
    ).toEqual({
      fileName: 'rdf-files.tar.bz2',
      sizeBytes: 126928584,
      mtimeMs: Date.UTC(2026, 10, 15, 17, 40, 13),
      mtimeLabel: '2026/11/15 17:40:13',
    });
    expect(parseRsyncListEntry('drwxrwsr-x             17 2026/11/15 17:45:29 .')).toBeNull();
    expect(parseRsyncSpeedToBytesPerSec('178.60kB/s')).toBeCloseTo(178.6 * 1024, 2);
    expect(parseRsyncSpeedToBytesPerSec('1.16MB/s')).toBeCloseTo(1.16 * 1024 * 1024, 2);
    expect(
      parseRsyncProgressLine('        5,602,458 100%    1.16MB/s    0:00:04 (xfr#1, to-chk=0/1)')
    ).toMatchObject({
      transferredBytes: 5602458,
      percent: 100,
      eta: '0:00:04',
      isComplete: true,
    });

    const listCalls: string[][] = [];
    const probeOk = await probeRsyncFeedMetadata({
      fileName: 'pg_catalog.csv.gz',
      host: 'ftp.ibiblio.org',
      useWsl: false,
      spawnFn: vi.fn((_cmd: string, args: string[]) => {
        listCalls.push(args);
        return createMockChildProcess(0, '', [
          'Welcome banner\n-rw-rw-r--      5,602,458 2026/11/09 00:43:51 pg_catalog.csv.gz\n',
        ]);
      }),
    });
    expect(listCalls[0]).toEqual([
      '--contimeout=20',
      '--timeout=90',
      '--list-only',
      '--no-motd',
      '--',
      'ftp.ibiblio.org::gutenberg-epub/feeds/pg_catalog.csv.gz',
    ]);
    expect(probeOk).toMatchObject({
      ok: true,
      host: 'ftp.ibiblio.org',
      sizeBytes: 5602458,
      mtimeLabel: '2026/11/09 00:43:51',
    });

    expect(
      rankFeedHostsByFreshness(['ftp.ibiblio.org', 'aleph.gutenberg.org'], [
        { host: 'ftp.ibiblio.org', ok: true, mtimeMs: 1000 },
        { host: 'aleph.gutenberg.org', ok: true, mtimeMs: 2000 },
      ])
    ).toEqual(['aleph.gutenberg.org', 'ftp.ibiblio.org']);
    expect(
      rankFeedHostsByFreshness(['ftp.ibiblio.org', 'aleph.gutenberg.org'], [
        { host: 'ftp.ibiblio.org', ok: true, mtimeMs: 2000 },
        { host: 'aleph.gutenberg.org', ok: true, mtimeMs: 2000 },
      ])
    ).toEqual(['ftp.ibiblio.org', 'aleph.gutenberg.org']);

    let nowClock = 0;
    const throttleSpawn = vi.fn(() => {
      const child = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        kill: ReturnType<typeof vi.fn>;
      };
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn(() => {
        child.emit('close', null);
      });
      queueMicrotask(() => {
        nowClock = 46_000;
        child.stdout.emit('data', Buffer.from('         49,140   0%    9.46kB/s    0:09:46  \r'));
      });
      return child;
    });

    await expect(
      runRsyncFileDownload({
        fileName: 'pg_catalog.csv.gz',
        destDir: '/tmp/bookarium-feed',
        host: 'aleph.gutenberg.org',
        allowThrottleAbort: true,
        throttleWarmupMs: 45_000,
        minBytesPerSec: 64 * 1024,
        nowFn: () => nowClock,
        spawnFn: throttleSpawn,
      })
    ).rejects.toThrow(/throttled at .* KB\/s/);

    // Enforces --max-size=<int> cleanly and rejects leading-dash operands / invalid maxSizeBytes
    expect(() => assertSafeRsyncOperand('--chmod=ugo=rwX', 'operand')).toThrow(
      /option-injection guard/i
    );
    await expect(
      runRsyncFileDownload({
        fileName: 'pg_catalog.csv.gz',
        destDir: '/tmp/bookarium-feed',
        host: 'ftp.ibiblio.org',
        maxSizeBytes: -5,
        spawnFn: vi.fn(),
      })
    ).rejects.toThrow(/Invalid maxSizeBytes/i);

    const boundedCalls: Array<string[]> = [];
    await runRsyncFileDownload({
      fileName: 'pg_catalog.csv.gz',
      destDir: '/tmp/bookarium-feed',
      host: 'ftp.ibiblio.org',
      maxSizeBytes: 2097152,
      spawnFn: (_cmd: string, args: string[]) => {
        boundedCalls.push(args);
        return createMockChildProcess(0);
      },
    });
    expect(boundedCalls[0]).toContain('--max-size=2097152');
    expect(boundedCalls[0]).toContain('--');
  });

  it('emits periodic heartbeat progress updates during silent rsync transfers and clears timer on close', async () => {
    vi.useFakeTimers();
    try {
      const heartbeats: Array<{ isHeartbeat?: boolean; transferredBytes: number }> = [];
      const child = new EventEmitter() as EventEmitter & {
        stdout: PassThrough;
        stderr: PassThrough;
        kill: ReturnType<typeof vi.fn>;
      };
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.kill = vi.fn();

      const promise = runRsyncFileDownload({
        fileName: 'rdf-files.tar.bz2',
        destDir: process.cwd(),
        host: 'aleph.gutenberg.org',
        expectedBytes: 1000,
        heartbeatIntervalMs: 30_000,
        onProgress: (ev: { isHeartbeat?: boolean; transferredBytes: number }) => heartbeats.push(ev),
        spawnFn: () => child,
      });

      await vi.advanceTimersByTimeAsync(30_000);
      expect(heartbeats.length).toBeGreaterThanOrEqual(1);
      expect(heartbeats[0].isHeartbeat).toBe(true);

      const countBeforeClose = heartbeats.length;
      child.emit('close', 0);
      await promise;

      await vi.advanceTimersByTimeAsync(60_000);
      expect(heartbeats.length).toBe(countBeforeClose);
    } finally {
      vi.useRealTimers();
    }
  });
});
