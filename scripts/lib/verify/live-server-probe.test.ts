// @vitest-environment node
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
});
