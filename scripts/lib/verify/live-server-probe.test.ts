// @vitest-environment node
import fs from 'fs';
import path from 'path';
import http from 'http';
import { EventEmitter } from 'events';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const probe = require('./live-server-probe.js');

describe('scripts/lib/verify/live-server-probe', () => {
  it('allocates a free loopback port and sends HTTP probes to 127.0.0.1', async () => {
    const server = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/plain', 'x-test-ok': '1' });
      res.end('ok');
    });

    const port = await probe.allocateFreeLoopbackPort();
    expect(port).toBeGreaterThan(0);

    await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
    try {
      const response = await probe.sendLoopbackHttpProbe(port, '/health', 3000, {
        accept: 'text/plain',
      });
      expect(response.status).toBe(200);
      expect(response.body).toBe('ok');
      expect(response.headers['x-test-ok']).toBe('1');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('returns promptly from stopChildProcessGracefully when child already exited', async () => {
    const fakeChild = Object.assign(new EventEmitter(), {
      exitCode: 0,
      signalCode: null,
      killed: false,
      kill: () => true,
    });
    await expect(probe.stopChildProcessGracefully(fakeChild)).resolves.toBeUndefined();
  });

  it('clears NEXT_PUBLIC_SITE_URL for loopback probing and avoids duplicate cross-site cover probes', () => {
    const src = fs.readFileSync(path.join(__dirname, 'live-server-probe.js'), 'utf-8');
    expect(src).toContain("NEXT_PUBLIC_SITE_URL: ''");
    const crossSiteMatches = src.match(/\/covers\/1342\.jpg \([^)]*Sec-Fetch-Site: cross-site[^)]*\)/g) || [];
    expect(crossSiteMatches).toHaveLength(1);
    expect(src).toContain('/__bookarium-404-markdown-probe');
    expect(src).toContain("Accept: 'text/markdown'");
    expect(src).toContain("hasVaryToken(homeMarkdownResponse, 'accept')");
    expect(src).toContain("getHeaderLower(homeResponse, 'cache-control').toLowerCase().includes('no-store')");
    expect(src).toContain('const PROBE_BATCH_SIZE = 6;');
    expect(src).toContain('Promise.all(');
    expect(src.indexOf('homeResponseSecond =')).toBeLessThan(src.indexOf('const PROBE_BATCH_SIZE'));
  });
});
