/**
 * @module scripts/lib/verify/live-server-probe
 * @scope Loopback HTTP security smoke probe exporting `allocateFreeLoopbackPort`, `sendLoopbackHttpProbe`, `stopChildProcessGracefully`, and `probeCompiledNextServer` for Pass 7 verification of compiled Next.js production builds.
 * @invariant Spawn Next.js strictly via `spawn(process.execPath, ..., { shell: false })` bound to `127.0.0.1`, validate responses through `validateLiveHttpSecurityResponse` from `../sast-validators`, tear down child processes deterministically in `finally`, and never use `exec` or `execSync`.
 * @rationale Isolating ephemeral loopback server probing keeps `verify-build.js` focused on pass orchestration while making probe primitives directly unit-testable.
 * @adr ADR-073, ADR-079, ADR-089, ADR-092
 */

const http = require('http');
const net = require('net');
const { spawn } = require('child_process');
const { validateLiveHttpSecurityResponse } = require('../sast-validators');

function allocateFreeLoopbackPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close((closeErr) => {
        if (closeErr) reject(closeErr);
        else resolve(port);
      });
    });
  });
}

function sendLoopbackHttpProbe(port, probePath, timeoutMs = 5000, headers = undefined) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: probePath,
        method: 'GET',
        timeout: timeoutMs,
        ...(headers ? { headers } : {}),
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          resolve({
            status: res.statusCode || 0,
            headers: res.headers || {},
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout probing 127.0.0.1:${port}${probePath}`));
    });
    req.on('error', reject);
    req.end();
  });
}

async function stopChildProcessGracefully(child) {
  if (!child || child.exitCode !== null) return;
  try {
    child.kill('SIGTERM');
  } catch {
    return;
  }
  await new Promise((resolve) => {
    const forceTimer = setTimeout(() => {
      if (child.exitCode === null) {
        try {
          child.kill('SIGKILL');
        } catch {}
      }
      resolve();
    }, 2500);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();
    child.once('exit', () => {
      clearTimeout(forceTimer);
      resolve();
    });
  });
}

/**
 * Boots the compiled Next.js server briefly on loopback `127.0.0.1` and executes runtime HTTP
 * security header, SSRF rejection, and open-redirect origin-lock smoke probes.
 */
async function probeCompiledNextServer(rootDirPath) {
  const nextBin = require.resolve('next/dist/bin/next', { paths: [rootDirPath] });
  const port = await allocateFreeLoopbackPort();
  const loopbackOrigin = ['http:', '', `127.0.0.1:${port}`].join('/');
  const localhostOrigin = ['http:', '', `localhost:${port}`].join('/');
  const serverLogs = [];

  const child = spawn(
    process.execPath,
    [nextBin, 'start', '-H', '127.0.0.1', '-p', String(port)],
    {
      cwd: rootDirPath,
      shell: false,
      env: { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  child.stdout?.on('data', (d) => serverLogs.push(d.toString('utf-8')));
  child.stderr?.on('data', (d) => serverLogs.push(d.toString('utf-8')));

  try {
    let homeResponse = null;
    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(
          `Compiled Next.js server exited prematurely with code ${child.exitCode}:\n${serverLogs.join('').slice(-600)}`
        );
      }
      try {
        homeResponse = await sendLoopbackHttpProbe(port, '/', 2000, {
          Accept: 'text/html',
        });
        if (homeResponse && homeResponse.status > 0) break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    if (!homeResponse) {
      throw new Error(
        `Timed out waiting for compiled Next.js server on 127.0.0.1:${port}:\n${serverLogs.join('').slice(-600)}`
      );
    }

    const homeResponseSecond = await sendLoopbackHttpProbe(port, '/', 5000, {
      Accept: 'text/html',
    });

    // Independent read-only probes executed in bounded parallel batches after sequential nonce rotation checks
    const probeDescriptors = [
      {
        spec: {
          path: '/api/books?unknown_param=1',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books?unknown_param=1'),
      },
      {
        spec: {
          path: '/api/profiles/card?unknown_param=1',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/profiles/card?unknown_param=1'),
      },
      {
        spec: {
          path: '/api/books/content?id=1342&type=cover (Sec-Fetch-Dest: document)',
          expectedStatus: 403,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/api/books/content?id=1342&type=cover', 5000, {
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
          }),
      },
      {
        spec: {
          path: '/api/books/content?id=1342&type=cover (Sec-Fetch-Site: cross-site)',
          expectedStatus: 403,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/api/books/content?id=1342&type=cover', 5000, {
            'Sec-Fetch-Dest': 'image',
            'Sec-Fetch-Mode': 'no-cors',
            'Sec-Fetch-Site': 'cross-site',
          }),
      },
      {
        spec: {
          path: '/api/books/content?id=1342 (Programmatic curl UA raw-text reject)',
          expectedStatus: 403,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/api/books/content?id=1342', 5000, {
            'User-Agent': 'curl/8.0.0',
          }),
      },
      {
        spec: {
          path: '/api/books/content?id=1342&type=invalid (Unsupported asset type)',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books/content?id=1342&type=invalid'),
      },
      {
        spec: {
          path: '/api/books/content?id=1342&type=card (Retired legacy card alias)',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books/content?id=1342&type=card'),
      },
      {
        spec: {
          path: '/api/books/content?id=1342&type=epub (R2 EPUB archive stream/fail-closed check)',
          expectedStatuses: [200, 404, 503],
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books/content?id=1342&type=epub'),
      },
      {
        spec: {
          path: '/covers/1342.jpg (Googlebot-Image crawler parity)',
          expectedStatuses: [200, 404],
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/covers/1342.jpg', 5000, {
            'User-Agent': 'Googlebot-Image/1.0 (+http://www.google.com/bot.html)',
          }),
      },
      {
        spec: {
          path: '/covers/1342.jpg (Edge Sec-Fetch-Site: cross-site hotlink reject)',
          expectedStatus: 403,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/covers/1342.jpg', 5000, {
            'Sec-Fetch-Dest': 'image',
            'Sec-Fetch-Mode': 'no-cors',
            'Sec-Fetch-Site': 'cross-site',
          }),
      },
      {
        spec: {
          path: '/og/books/1342.png (Spoofed x-bookarium-country scrub)',
          expectedStatus: 200,
          expectCrossOriginResourcePolicy: 'cross-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/og/books/1342.png', 5000, {
            'x-bookarium-country': 'ZZ',
          }),
      },
      {
        spec: {
          path: '/api/books/content?url=https://evil.example/secret.txt',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(
            port,
            '/api/books/content?url=https%3A%2F%2Fevil.example%2Fsecret.txt'
          ),
      },
      {
        spec: {
          path: '/auth/callback?next=https://evil.example/phish',
          allowedRedirectOrigins: [loopbackOrigin, localhostOrigin],
          forbiddenRedirectHosts: ['evil.example'],
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
        },
        request: () =>
          sendLoopbackHttpProbe(
            port,
            '/auth/callback?next=https%3A%2F%2Fevil.example%2Fphish'
          ),
      },
      {
        spec: {
          path: '/auth/callback?next=/%09/evil.example',
          allowedRedirectOrigins: [loopbackOrigin, localhostOrigin],
          forbiddenRedirectHosts: ['evil.example'],
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/auth/callback?next=%2F%09%2Fevil.example'),
      },
      {
        spec: {
          path: '/wp-admin/install.php (Edge Scanner Fast-404)',
          expectedStatus: 404,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/wp-admin/install.php'),
      },
      {
        spec: {
          path: '/covers/1342.jpg (Sec-Fetch-Dest: document)',
          expectedStatus: 403,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/covers/1342.jpg', 5000, {
            'Sec-Fetch-Dest': 'document',
            'Sec-Fetch-Mode': 'navigate',
            'Sec-Fetch-Site': 'none',
          }),
      },
      {
        spec: {
          path: '/og/site.png',
          expectedStatus: 200,
          expectCrossOriginResourcePolicy: 'cross-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/og/site.png'),
      },
      {
        spec: {
          path: '/privacy',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/privacy'),
      },
      {
        spec: {
          path: '/terms',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/terms'),
      },
      {
        spec: {
          path: '/copyright',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/copyright'),
      },
      {
        spec: {
          path: '/genres',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/genres'),
      },
      {
        spec: {
          path: '/genres/gothic',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/genres/gothic'),
      },
      {
        spec: {
          path: '/api/books/taxonomies',
          expectedStatuses: [200, 503],
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books/taxonomies'),
      },
      {
        spec: {
          path: '/api/books/taxonomies?kind=invalid',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/api/books/taxonomies?kind=invalid'),
      },
      {
        spec: {
          path: '/collections',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/collections'),
      },
      {
        spec: {
          path: '/authors',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/authors'),
      },
      {
        spec: {
          path: '/eras',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/eras'),
      },
      {
        spec: {
          path: '/popular',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          forbidCspNonce: true,
          allowPublicIsrScriptInline: true,
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/popular'),
      },
      {
        spec: {
          path: '/og/books/not-a-book.png',
          expectedStatus: 400,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/og/books/not-a-book.png'),
      },
      {
        spec: {
          path: '/og/books/1342.png?s=invalid-token',
          expectedStatus: 307,
          allowedRedirectOrigins: [loopbackOrigin, localhostOrigin],
          forbidStackTraces: true,
        },
        request: () => sendLoopbackHttpProbe(port, '/og/books/1342.png?s=invalid-token'),
      },
      {
        spec: {
          path: '/auth/callback?token_hash=sample_token&type=magiclink',
          expectedStatus: 307,
          expectNoStoreCache: true,
          allowedRedirectOrigins: [loopbackOrigin, localhostOrigin],
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(
            port,
            '/auth/callback?token_hash=sample_token&type=magiclink'
          ),
      },
      {
        spec: {
          path: '/auth/verify?token_hash=sample_token&type=magiclink',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          expectNoStoreCache: true,
          expectedReferrerPolicy: 'origin',
          expectCspNonce: true,
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(
            port,
            '/auth/verify?token_hash=sample_token&type=magiclink'
          ),
      },
      {
        spec: {
          path: '/ (Accept: text/markdown)',
          expectedStatus: 200,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/', 5000, { Accept: 'text/markdown' }),
      },
      {
        spec: {
          path: '/__bookarium-404-markdown-probe (Accept: text/markdown)',
          expectedStatus: 404,
          expectNoStoreCache: true,
          expectCrossOriginResourcePolicy: 'same-origin',
          forbidCspNonce: true,
          forbidStackTraces: true,
        },
        request: () =>
          sendLoopbackHttpProbe(port, '/__bookarium-404-markdown-probe', 5000, {
            Accept: 'text/markdown',
          }),
      },
    ];

    const PROBE_BATCH_SIZE = 6;
    const batchedProbeResults = [];
    for (let i = 0; i < probeDescriptors.length; i += PROBE_BATCH_SIZE) {
      const slice = probeDescriptors.slice(i, i + PROBE_BATCH_SIZE);
      const responses = await Promise.all(slice.map((entry) => entry.request()));
      for (let j = 0; j < slice.length; j += 1) {
        batchedProbeResults.push({ spec: slice[j].spec, response: responses[j] });
      }
    }

    const homeMarkdownResponse = batchedProbeResults.find(
      (entry) => entry.spec.path === '/ (Accept: text/markdown)'
    )?.response;
    const notFoundMarkdownResponse = batchedProbeResults.find(
      (entry) => entry.spec.path === '/__bookarium-404-markdown-probe (Accept: text/markdown)'
    )?.response;

    const probeCases = [
      {
        spec: {
          path: '/',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          expectCspNonce: true,
          forbidStackTraces: true,
        },
        response: homeResponse,
      },
      {
        spec: {
          path: '/ (fresh nonce rotation probe)',
          expectedStatus: 200,
          expectSecurityHeaders: true,
          expectCspNonce: true,
          forbidStackTraces: true,
        },
        response: homeResponseSecond,
      },
      ...batchedProbeResults,
    ];

    const violations = [];
    for (const item of probeCases) {
      violations.push(...validateLiveHttpSecurityResponse(item.spec, item.response));
    }

    const getHeaderLower = (resp, name) => {
      if (!resp || !resp.headers) return '';
      return String(resp.headers[name.toLowerCase()] || resp.headers[name] || '');
    };
    const hasVaryToken = (resp, token) =>
      getHeaderLower(resp, 'vary')
        .split(',')
        .map((entry) => entry.trim().toLowerCase())
        .includes(token.toLowerCase());

    if (!getHeaderLower(homeResponse, 'content-type').toLowerCase().includes('text/html')) {
      violations.push(
        `Live probe / (Accept: text/html): expected Content-Type to include text/html, got "${getHeaderLower(homeResponse, 'content-type')}".`
      );
    }
    // Next.js 16 app-page-runtime overwrites Vary via setHeader on SSR HTML, so assert `no-store`
    // on dynamic HTML responses while enforcing strict `Vary: Accept` on proxy-served Markdown.
    if (!getHeaderLower(homeResponse, 'cache-control').toLowerCase().includes('no-store')) {
      violations.push(
        `Live probe / (Accept: text/html): expected Cache-Control to include "no-store", got "${getHeaderLower(homeResponse, 'cache-control')}".`
      );
    }
    if (!getHeaderLower(homeMarkdownResponse, 'content-type').toLowerCase().startsWith('text/markdown')) {
      violations.push(
        `Live probe / (Accept: text/markdown): expected Content-Type starting with text/markdown, got "${getHeaderLower(homeMarkdownResponse, 'content-type')}".`
      );
    }
    if (!hasVaryToken(homeMarkdownResponse, 'accept')) {
      violations.push(
        `Live probe / (Accept: text/markdown): expected Vary header to include "Accept", got "${getHeaderLower(homeMarkdownResponse, 'vary')}".`
      );
    }
    if (!String(homeMarkdownResponse?.body || '').includes('# Bookarium')) {
      violations.push(
        'Live probe / (Accept: text/markdown): expected Markdown body to include "# Bookarium".'
      );
    }
    if (!getHeaderLower(notFoundMarkdownResponse, 'content-type').toLowerCase().startsWith('text/markdown')) {
      violations.push(
        `Live probe /__bookarium-404-markdown-probe (Accept: text/markdown): expected Content-Type starting with text/markdown, got "${getHeaderLower(notFoundMarkdownResponse, 'content-type')}".`
      );
    }
    if (!hasVaryToken(notFoundMarkdownResponse, 'accept')) {
      violations.push(
        `Live probe /__bookarium-404-markdown-probe (Accept: text/markdown): expected Vary header to include "Accept", got "${getHeaderLower(notFoundMarkdownResponse, 'vary')}".`
      );
    }
    if (!String(notFoundMarkdownResponse?.body || '').includes('/llms.txt')) {
      violations.push(
        'Live probe /__bookarium-404-markdown-probe (Accept: text/markdown): expected Markdown 404 body to link to "/llms.txt".'
      );
    }

    const extractNonce = (resp) => {
      const hdr =
        resp && resp.headers
          ? String(resp.headers['content-security-policy'] || resp.headers['Content-Security-Policy'] || '')
          : '';
      const m = hdr.match(/'nonce-([A-Za-z0-9+/=]{16,128})'/);
      return m ? m[1] : null;
    };
    const firstNonce = extractNonce(homeResponse);
    const secondNonce = extractNonce(homeResponseSecond);
    if (firstNonce && secondNonce && firstNonce === secondNonce) {
      violations.push(
        'Live probe /: consecutive HTML document requests reused an identical CSP nonce (nonces must rotate per request).'
      );
    }

    return violations;
  } finally {
    await stopChildProcessGracefully(child);
  }
}

module.exports = {
  allocateFreeLoopbackPort,
  sendLoopbackHttpProbe,
  stopChildProcessGracefully,
  probeCompiledNextServer,
};
