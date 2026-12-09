import { beforeAll, afterEach, afterAll, vi } from 'vitest';
import { server } from '../mocks/server';
import { handleUnhandledMswFrame } from '../mocks/handlers';

// Start fail-closed MSW v3 server for pure-Node suites (zero JSDOM, React, or Framer Motion overhead)
beforeAll(() => {
  server.listen({ onUnhandledFrame: handleUnhandledMswFrame });
});

afterEach(() => {
  server.resetHandlers();
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

afterAll(() => {
  server.close();
});
