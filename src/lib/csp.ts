/**
 * @module src/lib/csp
 * @scope Per-request cryptographic CSP nonce generation, HTML document route gating, origin-safe JSON-LD escaping (`serializeJsonLd`), dynamic Supabase `connect-src` resolution (`resolveSupabaseConnectOrigin`), and strict Content-Security-Policy header assembly shared across `src/proxy.ts` and root/route layouts.
 * @invariant Generate 128-bit Base64 nonces strictly via Web Crypto CSPRNG (`generateCspNonce`), attach per-request `'nonce-<value>' 'strict-dynamic'` CSP only on HTML document routes while skipping `/api/*`, `/covers/*`, `/og/*`, `/auth/callback` redirect handlers, prefetches, and App Router RSC payloads (`shouldAttachDocumentCspNonce`), emit explicit `worker-src 'self' blob:` so `'strict-dynamic'` never blocks `public/sw.js` or `gutenberg.worker.ts`, emit `upgrade-insecure-requests` whenever `!isDev && isHttps`, never include `'unsafe-inline'` in `script-src` (authorizing `PUBLIC_PREPAINT_THEME_SCRIPT` strictly via its deterministic SHA-256 hash `PUBLIC_PREPAINT_THEME_SCRIPT_HASH`), gate `'unsafe-eval'` strictly behind `isDev`, and escape `<`, `>`, `&`, `\u2028`, `\u2029` inside `serializeJsonLd()` ahead of `<script type="application/ld+json">` injection.
 * @rationale Centralizing CSP construction and document-only nonce gating eliminates `'unsafe-inline'` script execution in production without mutating headers or fragmenting Edge CDN cache keys on stateless API, cover, and OpenGraph routes.
 * @adr ADR-022, ADR-073, ADR-080
 */

export const CSP_NONCE_HEADER = 'x-nonce';

export const PUBLIC_PREPAINT_THEME_SCRIPT =
  "(function(){try{var k='bookarium-theme-preference',t=null,m=document.cookie.match(/(?:^|;\\s*)bookarium-theme-preference=(dark|sepia|light)(?:;|$)/);if(m)t=m[1];if(!t){var s=localStorage.getItem(k);if(s){var p=JSON.parse(s);if(p&&p.state&&(p.state.theme==='dark'||p.state.theme==='sepia'||p.state.theme==='light'))t=p.state.theme}}var r=document.documentElement;if(t==='dark'||t==='sepia'){r.classList.remove('light','dark','sepia');r.classList.add(t)}}catch(e){}})();";

export const PUBLIC_PREPAINT_THEME_SCRIPT_HASH =
  "'sha256-TP6D8rKfKiZrxIq10D7FvXKP5Is7XJwHihRrQVOSh0E='";

const NONCE_BYTE_LENGTH = 16;

function encodeBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Generates a fresh 128-bit cryptographic Base64 nonce using Web Crypto CSPRNG.
 */
export function generateCspNonce(): string {
  const bytes = new Uint8Array(NONCE_BYTE_LENGTH);
  crypto.getRandomValues(bytes);
  return encodeBytesToBase64(bytes);
}

/**
 * Determines whether an incoming request is an HTML document navigation that needs
 * a per-request CSP nonce header forwarded to Next.js SSR.
 *
 * Skips stateless API/asset endpoints (`/api/*`, `/covers/*`, `/og/*`), router
 * prefetches, and RSC Flight payloads (`rsc: 1`) so Edge CDN cacheability and
 * `x-middleware-override-headers` stay minimal, while preserving nonce attachment
 * for Service Worker HTML precaches (`x-bookarium-sw-precache: 1`).
 */
export function shouldAttachDocumentCspNonce(pathname: string, requestHeaders: Headers): boolean {
  if (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname === '/covers' ||
    pathname.startsWith('/covers/') ||
    pathname === '/og' ||
    pathname.startsWith('/og/') ||
    pathname === '/auth/callback' ||
    pathname.startsWith('/auth/callback/')
  ) {
    return false;
  }

  const purpose = requestHeaders.get('purpose');
  const secPurpose = requestHeaders.get('sec-purpose');
  if (
    purpose === 'prefetch' ||
    Boolean(secPurpose && secPurpose.includes('prefetch')) ||
    requestHeaders.get('next-router-prefetch') !== null ||
    requestHeaders.get('x-middleware-prefetch') !== null ||
    requestHeaders.get('rsc') === '1'
  ) {
    return false;
  }

  return true;
}

/**
 * Derives the exact Supabase project origin for CSP `connect-src` when configured,
 * falling back to `https://*.supabase.co` only when unconfigured or using the build placeholder.
 */
export function resolveSupabaseConnectOrigin(
  rawUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL
): string {
  const cleaned = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (cleaned) {
    try {
      const parsed = new URL(cleaned);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname &&
        parsed.hostname !== 'placeholder.supabase.co'
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall back to wildcard origin when URL is malformed
    }
  }
  return 'https://*.supabase.co';
}

/**
 * Serializes JSON-LD payloads safely for inline `<script type="application/ld+json">` tags
 * by escaping `<`, `>`, `&`, and Unicode line/paragraph separators (`\u2028`, `\u2029`).
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface BuildCspOptions {
  isDev: boolean;
  nonce?: string | null;
  isHttps?: boolean;
}

/**
 * Builds the canonical Bookarium Content-Security-Policy header value.
 * Never includes `'unsafe-inline'` in `script-src`; gates `'unsafe-eval'` strictly to `isDev`.
 */
export function buildContentSecurityPolicy({ isDev, nonce, isHttps }: BuildCspOptions): string {
  const sanitizedNonce =
    typeof nonce === 'string' && /^[A-Za-z0-9+/=]{16,128}$/.test(nonce.trim())
      ? nonce.trim()
      : null;

  const scriptSrcParts = [
    "'self'",
    PUBLIC_PREPAINT_THEME_SCRIPT_HASH,
    ...(sanitizedNonce ? [`'nonce-${sanitizedNonce}'`, "'strict-dynamic'"] : []),
    ...(isDev ? ["'unsafe-eval'"] : []),
    'https://challenges.cloudflare.com',
  ];

  const connectSrcParts = [
    "'self'",
    resolveSupabaseConnectOrigin(),
    ...(isDev
      ? [
          'ws:',
          'wss:',
          'http://localhost:*',
          'http://127.0.0.1:*',
          'ws://localhost:*',
          'ws://127.0.0.1:*',
        ]
      : []),
  ];

  return [
    "default-src 'self'",
    `script-src ${scriptSrcParts.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    "worker-src 'self' blob:",
    `connect-src ${connectSrcParts.join(' ')}`,
    "frame-src 'self' https://challenges.cloudflare.com",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    ...(!isDev && isHttps ? ['upgrade-insecure-requests'] : []),
  ].join('; ') + ';';
}
