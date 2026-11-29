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
  resolveFeedRsyncRemoteSpec,
  runRsyncFileDownload,
} = require('./gutenberg-rsync');

function createMockChildProcess(exitCode = 0, stderrText = '') {
  const child = new EventEmitter() as EventEmitter & { stderr: PassThrough };
  child.stderr = new PassThrough();
  queueMicrotask(() => {
    if (stderrText) child.stderr.emit('data', Buffer.from(stderrText, 'utf8'));
    child.stderr.end();
    child.emit('close', exitCode);
  });
  return child;
}

describe('scripts/lib/gutenberg-rsync', () => {
  it('enforces allowed rsync hosts, ordering, sources, and error detection', () => {
    expect(RSYNC_HOSTS).toEqual({
      aleph: 'aleph.gutenberg.org',
      ibiblio: 'rsync.ibiblio.org',
    });
    expect(Array.from(RSYNC_HOST_OPTIONS)).toEqual(['auto', 'aleph', 'ibiblio']);
    expect(extractRsyncHost('aleph.gutenberg.org::gutenberg-epub/feeds/pg_catalog.csv.gz')).toBe(
      'aleph.gutenberg.org'
    );
    expect(resolveRsyncHostOrder('auto')).toEqual(['aleph.gutenberg.org', 'rsync.ibiblio.org']);
    expect(resolveRsyncHostOrder('ibiblio')).toEqual(['rsync.ibiblio.org', 'aleph.gutenberg.org']);
    expect(() => resolveRsyncHostOrder('evil.example.com')).toThrow(/Unsupported --rsync-host/);

    expect(buildRsyncSourcesForOrder(['aleph.gutenberg.org'], 'gutenberg-epub')).toEqual([
      'aleph.gutenberg.org::gutenberg-epub',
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
    expect(() => resolveTransferEngine('auto', 'linux', missingSpawnSync)).toThrow(
      /rsync \(or Windows WSL rsync\) is required/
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
      return createMockChildProcess(0, '');
    });

    const res = await runRsyncFileDownload({
      fileName: 'pg_catalog.csv.gz',
      destDir: '/tmp/bookarium-feed',
      host: 'aleph.gutenberg.org',
      useWsl: true,
      contimeoutSeconds: 15,
      timeoutSeconds: 60,
      spawnFn: okSpawn,
    });
    expect(res.exitCode).toBe(0);
    expect(res.host).toBe('aleph.gutenberg.org');
    expect(calls[0]).toEqual({
      cmd: 'wsl',
      args: [
        'rsync',
        '-tz',
        '--partial',
        '--contimeout=15',
        '--timeout=60',
        'aleph.gutenberg.org::gutenberg-epub/feeds/pg_catalog.csv.gz',
        '.',
      ],
      opts: {
        cwd: '/tmp/bookarium-feed',
        shell: false,
        stdio: ['ignore', 'ignore', 'pipe'],
      },
    });

    const failSpawn = vi.fn(() => createMockChildProcess(35, 'timeout waiting for daemon connection'));
    await expect(
      runRsyncFileDownload({
        fileName: 'rdf-files.tar.bz2',
        destDir: '/tmp/bookarium-feed',
        host: 'rsync.ibiblio.org',
        useWsl: false,
        spawnFn: failSpawn,
      })
    ).rejects.toThrow(/rsync exited with code 35/);
  });
});
