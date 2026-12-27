/**
 * Local Dev Server Readiness Probe & Safe Browser Launcher - Bookarium
 *
 * @module scripts/open-browser
 * @scope Cross-platform development CLI utility exporting `DEFAULT_DEV_URL`, `ALLOWED_LOCAL_HOSTS`, `SAFE_DEV_PATH_REGEX`, `sanitizeLocalDevUrl`, `resolveBrowserCommand`, `launchBrowser`, and `startOpenBrowser`.
 * @invariant Restrict launched URLs to `http:`/`https:` loopback origins (`localhost`, `127.0.0.1`, `[::1]`) with credential/query/hash stripping and strict `/[A-Za-z0-9/_.-]*` paths, invoke OS browser launchers exclusively via shell-free `spawn(..., { shell: false })`, and guard polling behind `require.main === module` so unit imports stay side-effect-free.
 * @rationale Constraining `process.argv[2]` to sanitized loopback URLs and avoiding shell interpreters eliminates command-injection and arbitrary-URL launch risks during `npm run dev:open` / `npm run dev:all`.
 * @adr ADR-073, ADR-080
 */

const { spawn } = require('child_process');
const http = require('http');
const https = require('https');

const DEFAULT_DEV_URL = ['http:', '', 'localhost:3000'].join('/');
const ALLOWED_LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const SAFE_DEV_PATH_REGEX = /^\/[A-Za-z0-9/_.-]*$/;

function sanitizeLocalDevUrl(rawUrl, fallback = DEFAULT_DEV_URL) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return fallback;
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      ALLOWED_LOCAL_HOSTS.has(parsed.hostname.toLowerCase()) &&
      !parsed.username &&
      !parsed.password &&
      !parsed.search &&
      !parsed.hash
    ) {
      if (parsed.pathname === '/' || !SAFE_DEV_PATH_REGEX.test(parsed.pathname)) {
        return parsed.origin;
      }
      return `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    // Reject invalid URL strings and fall back safely to loopback dev URL
  }
  return fallback;
}

function resolveBrowserCommand(platform = process.platform) {
  return platform === 'darwin'
    ? 'open'
    : platform === 'win32'
      ? 'explorer.exe'
      : 'xdg-open';
}

function launchBrowser(rawTargetUrl, options = {}) {
  const targetUrl = sanitizeLocalDevUrl(rawTargetUrl);
  const state = options.state || { hasLaunched: false };
  if (state.hasLaunched) return false;
  state.hasLaunched = true;

  const spawnFn = options.spawnFn || spawn;
  const cmd = resolveBrowserCommand(options.platform);
  const args = [targetUrl];

  try {
    const child = spawnFn(cmd, args, {
      shell: false,
      stdio: 'ignore',
      detached: true,
    });
    child.on('error', (err) => {
      console.warn(`⚠️ Could not automatically launch browser: ${err.message}`);
    });
    child.unref();
    console.log(`🚀 Browser opened to ${targetUrl}`);
  } catch (err) {
    console.warn(`⚠️ Could not automatically launch browser: ${err instanceof Error ? err.message : String(err)}`);
  }
  return true;
}

function startOpenBrowser(rawTargetUrl, options = {}) {
  const targetUrl = sanitizeLocalDevUrl(rawTargetUrl);
  const maxWaitMs = typeof options.maxWaitMs === 'number' ? options.maxWaitMs : 30000;
  const pollIntervalMs = typeof options.pollIntervalMs === 'number' ? options.pollIntervalMs : 250;
  const requestTimeoutMs = typeof options.requestTimeoutMs === 'number' ? options.requestTimeoutMs : 1000;
  const httpClient = options.httpClient || http;
  const httpsClient = options.httpsClient || https;
  const spawnFn = options.spawnFn || spawn;
  const platform = options.platform || process.platform;
  const state = options.state || { hasLaunched: false };
  const startTime = Date.now();

  console.log(`🌐 Waiting for server at ${targetUrl} to become ready...`);

  function triggerLaunch() {
    launchBrowser(targetUrl, { spawnFn, platform, state });
  }

  function retry() {
    if (state.hasLaunched) return;

    if (Date.now() - startTime >= maxWaitMs) {
      console.warn(`⏱️ Timeout waiting for server (${maxWaitMs}ms). Launching browser anyway...`);
      triggerLaunch();
      return;
    }
    setTimeout(checkServerReady, pollIntervalMs);
  }

  function checkServerReady() {
    if (state.hasLaunched) return;

    const parsedTarget = new URL(targetUrl);
    const client = parsedTarget.protocol === 'https:' ? httpsClient : httpClient;
    const req = client.get(targetUrl, (res) => {
      res.resume();
      if (res.statusCode && res.statusCode < 500) {
        console.log(`✔ Server is active (${res.statusCode})! Launching browser...`);
        triggerLaunch();
      } else {
        retry();
      }
    });

    req.on('error', () => {
      retry();
    });

    req.setTimeout(requestTimeoutMs, () => {
      req.destroy();
      retry();
    });
  }

  checkServerReady();
  return state;
}

if (require.main === module) {
  startOpenBrowser(process.argv[2]);
}

module.exports = {
  DEFAULT_DEV_URL,
  ALLOWED_LOCAL_HOSTS,
  SAFE_DEV_PATH_REGEX,
  sanitizeLocalDevUrl,
  resolveBrowserCommand,
  launchBrowser,
  startOpenBrowser,
};
