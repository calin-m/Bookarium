/**
 * @module src/lib/api-utils
 * @scope Shared HTTP security utilities enforcing API query allowlists, Fetch Metadata & programmatic scraper isolation (`guardContentAssetRequest`, `guardScraperBotRequest`, shared `DISALLOWED_SCRAPER_BOT_USER_AGENTS`), `nosniff`/`CORP` response headers, unified HTTPS proxy detection (`resolveForwardedProtoIsHttps`, `isHttpsRequest`), trusted same-origin CSRF checks (`resolveTrustedRequestOrigin`, `isSameOriginBrowserRequest`), and `TRUSTED_PROXY_HOPS`-aware client IP + IPv6 `/64` rate-limit key normalization.
 * @invariant Reject unexpected query keys (`hasUnexpectedQueryParams`, restricting dev diagnostic params to `NODE_ENV !== 'production'`), block browser deeplinks (`document|iframe|frame|embed|object|fencedframe`, `mode: navigate`), `cross-site` subresource hotlinks, and `DISALLOWED_SCRAPER_BOT_USER_AGENTS` across `/api/books/content`, `/covers/*`, and proxy-excluded API/OG routes (`isBlockedContentAssetRequest`, `guardScraperBotRequest`, returning `403` `private, no-store, max-age=0` or `no-store` while failing open on headerless crawlers/Node probes) plus disallowed raw-text destinations (`isDisallowedRawTextBotUserAgent`), trust non-Vercel `cf-connecting-ip` / `x-real-ip` proxy headers only behind explicit opt-in flags (`TRUST_CLOUDFLARE_HEADERS` / `TRUST_X_REAL_IP`), support bounded `TRUSTED_PROXY_HOPS` (`1..10`, default `1`) for rightmost non-Vercel `x-forwarded-for` / `x-forwarded-host` / `x-forwarded-proto` selection across both `resolveTrustedRequestOrigin` and `parseContentAssetTarget` (including canonical `NEXT_PUBLIC_SITE_URL` host matching and rejecting client-spoofed leftmost forwarded headers), require exact same-origin `Origin` or `Sec-Fetch-Site: same-origin` (blocking both `cross-site` and `same-site` in `isSameOriginBrowserRequest`), prevent distinct malformed non-empty IP tokens from collapsing into `'unknown'` in `getRateLimitClientKey`, normalize IPv6 addresses to `/64` prefixes, and emit `Cache-Control: no-store, max-age=0` + `Cross-Origin-Resource-Policy` (`same-origin` default) on all error and rate-limit responses.
 * @rationale Centralizing Fetch Metadata, proxy HTTPS detection (`resolveForwardedProtoIsHttps` shared with Supabase SSR & callback routes), bot blocklists (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` shared with `robots.ts`), and `no-store` error headers prevents security-header drift, cache poisoning, and subnet-rotation rate-limit bypasses across API routes.
 * @adr ADR-016, ADR-022, ADR-080, ADR-082, ADR-086
 */

import { NextResponse } from 'next/server';

export const MAX_BOOK_ID = 10_000_000;

/**
 * Parses and bounds-checks a positive Project Gutenberg book ID string (`1..maxId`).
 */
export function parsePositiveBookId(
  rawId: string | null | undefined,
  maxId: number = MAX_BOOK_ID,
  options?: { allowWhitespace?: boolean }
): number | null {
  const allowWhitespace = options?.allowWhitespace ?? true;
  const candidate =
    typeof rawId === 'string' ? (allowWhitespace ? rawId.trim() : rawId) : '';
  if (!/^\d{1,8}$/.test(candidate)) {
    return null;
  }
  const parsed = Number.parseInt(candidate, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > maxId) {
    return null;
  }
  return parsed;
}

/**
 * Parses a strict `<bookId>.jpg` or `<bookId>.png` route asset filename segment into a bounded ID
 * without permitting leading, trailing, or inner whitespace.
 */
export function parseBookAssetFileId(
  fileParam: string | null | undefined,
  extension: 'jpg' | 'png'
): number | null {
  if (typeof fileParam !== 'string') {
    return null;
  }
  const match =
    extension === 'jpg'
      ? /^(\d{1,8})\.jpg$/i.exec(fileParam)
      : /^(\d{1,8})\.png$/i.exec(fileParam);
  if (!match) {
    return null;
  }
  return parsePositiveBookId(match[1], MAX_BOOK_ID, { allowWhitespace: false });
}

export interface RateLimitInfo {
  resetMs: number;
  limit: number;
  remaining: number;
}

export type ApiCorpPolicy = 'same-origin' | 'cross-origin';

/**
 * Emits hardened response headers protecting Bookarium API payloads from MIME sniffing
 * and cross-origin hotlinking while explicitly permitting `cross-origin` embeds for
 * social OpenGraph reading cards (`/og/books/[file]`).
 */
export function buildApiSecurityHeaders(
  corpPolicy: ApiCorpPolicy = 'same-origin'
): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': corpPolicy,
  };
}

/**
 * Checks whether incoming URL query parameters include any keys outside the canonical allowlist.
 * Dev-only diagnostic keys (e.g., `?country=XX`) remain permitted in `development` and `test`
 * environments, and are rejected when `NODE_ENV === 'production'`.
 */
export function hasUnexpectedQueryParams(
  searchParams: URLSearchParams,
  allowedKeys: ReadonlySet<string>,
  devOnlyKeys?: ReadonlySet<string>
): boolean {
  const allowDevKeys = process.env.NODE_ENV !== 'production';
  for (const key of searchParams.keys()) {
    if (allowedKeys.has(key)) {
      continue;
    }
    if (allowDevKeys && devOnlyKeys?.has(key)) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * Builds an uncacheable (`Cache-Control: no-store`) JSON error response with baseline
 * resource-isolation and MIME-sniffing protection headers.
 */
export function createNoStoreErrorResponse(
  message: string,
  status: number,
  extraBody?: Record<string, unknown>,
  corpPolicy: ApiCorpPolicy = 'same-origin'
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      ...extraBody,
    },
    {
      status,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
        ...buildApiSecurityHeaders(corpPolicy),
      },
    }
  );
}

/**
 * Parses `TRUSTED_PROXY_HOPS` as a bounded positive integer in `[1, 10]` (default `1`).
 */
export function resolveTrustedProxyHops(env: Record<string, string | undefined> = process.env): number {
  const raw = (env.TRUSTED_PROXY_HOPS || '').trim();
  if (!/^\d+$/.test(raw)) return 1;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, 10);
}

/**
 * Extracts the client IP address from proxy headers with anti-spoofing precedence:
 * 1. Vercel platform-set header ('x-vercel-forwarded-for') strictly when running on Vercel (`VERCEL=1`, rightmost comma token)
 * 2. Opt-in Cloudflare header ('cf-connecting-ip') when not running on Vercel and TRUST_CLOUDFLARE_HEADERS=true
 * 3. Opt-in reverse-proxy real IP ('x-real-ip') when not running on Vercel and TRUST_X_REAL_IP=true
 * 4. The Nth-from-right (`TRUSTED_PROXY_HOPS`, default `1`) IP from 'x-forwarded-for'
 * 5. Safe fallback to '127.0.0.1'
 */
export function getClientIp(request: Request | { headers: Headers }): string {
  if (process.env.VERCEL === '1') {
    const vercelIp = request.headers.get('x-vercel-forwarded-for');
    if (vercelIp && vercelIp.trim()) {
      const parts = vercelIp.split(',').map((p) => p.trim()).filter(Boolean);
      if (parts.length > 0) {
        return parts[parts.length - 1];
      }
    }
  }

  if (process.env.VERCEL !== '1' && process.env.TRUST_CLOUDFLARE_HEADERS === 'true') {
    const cfIp = request.headers.get('cf-connecting-ip');
    if (cfIp && cfIp.trim()) {
      return cfIp.trim();
    }
  }

  if (process.env.VERCEL !== '1' && process.env.TRUST_X_REAL_IP === 'true') {
    const realIp = request.headers.get('x-real-ip');
    if (realIp && realIp.trim()) {
      return realIp.trim();
    }
  }

  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const parts = forwardedFor.split(',').map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      const hops = process.env.VERCEL === '1' ? 1 : resolveTrustedProxyHops();
      return parts[Math.max(0, parts.length - hops)];
    }
  }

  return '127.0.0.1';
}

function parseIpv4Octets(value: string): number[] | null {
  const parts = value.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) return null;
    octets.push(num);
  }
  return octets;
}

function expandIpv6Groups(rawIpv6: string): string[] | null {
  const doubleColonParts = rawIpv6.split('::');
  if (doubleColonParts.length > 2) return null;

  const parseSide = (side: string): string[] | null => {
    if (!side) return [];
    const tokens = side.split(':');
    const out: string[] = [];
    for (let idx = 0; idx < tokens.length; idx++) {
      const token = tokens[idx];
      if (!token) return null;
      if (token.includes('.')) {
        if (idx !== tokens.length - 1 || doubleColonParts.length === 2 && side === doubleColonParts[0]) {
          return null;
        }
        const octets = parseIpv4Octets(token);
        if (!octets) return null;
        out.push(
          ((octets[0] << 8) | octets[1]).toString(16).padStart(4, '0'),
          ((octets[2] << 8) | octets[3]).toString(16).padStart(4, '0')
        );
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(token)) return null;
        out.push(token.toLowerCase().padStart(4, '0'));
      }
    }
    return out;
  };

  if (doubleColonParts.length === 1) {
    const groups = parseSide(doubleColonParts[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const head = parseSide(doubleColonParts[0]);
  const tail = parseSide(doubleColonParts[1]);
  if (!head || !tail) return null;
  const missing = 8 - (head.length + tail.length);
  if (missing < 1) return null;
  return [...head, ...Array<string>(missing).fill('0000'), ...tail];
}

/**
 * Normalizes a client IP string for rate-limit bucketing by stripping port/bracket/zone metadata,
 * unwrapping IPv4-mapped IPv6 (`::ffff:x.x.x.x`), and masking IPv6 addresses to their canonical
 * `/64` network prefix so rotating interface IDs inside a single host allocation cannot bypass quotas.
 */
export function normalizeRateLimitIp(ip: string): string {
  const raw = String(ip || '').trim();
  if (!raw) return '127.0.0.1';

  let cleaned = raw;

  // Unwrap bracketed IPv6 (`[fe80::1%eth0]:8080`) BEFORE stripping `%zone` so trailing `:port`
  // or zone suffixes inside brackets cannot leave stray `]` characters.
  if (cleaned.startsWith('[')) {
    const closeIdx = cleaned.indexOf(']');
    if (closeIdx > 1) {
      cleaned = cleaned.slice(1, closeIdx);
    }
  }

  const zoneIdx = cleaned.indexOf('%');
  if (zoneIdx !== -1) {
    cleaned = cleaned.slice(0, zoneIdx);
  }

  const firstColon = cleaned.indexOf(':');
  const lastColon = cleaned.lastIndexOf(':');
  if (firstColon !== -1 && firstColon === lastColon) {
    const candidateHost = cleaned.slice(0, firstColon);
    const candidateOctets = parseIpv4Octets(candidateHost);
    if (candidateOctets) {
      return candidateOctets.join('.');
    }
  }

  const ipv4Octets = parseIpv4Octets(cleaned);
  if (ipv4Octets) {
    return ipv4Octets.join('.');
  }

  if (cleaned.includes(':')) {
    const groups = expandIpv6Groups(cleaned);
    if (groups) {
      if (
        groups[0] === '0000' &&
        groups[1] === '0000' &&
        groups[2] === '0000' &&
        groups[3] === '0000' &&
        groups[4] === '0000' &&
        groups[5] === 'ffff'
      ) {
        const g6 = parseInt(groups[6], 16);
        const g7 = parseInt(groups[7], 16);
        return `${(g6 >> 8) & 0xff}.${g6 & 0xff}.${(g7 >> 8) & 0xff}.${g7 & 0xff}`;
      }
      return `${groups.slice(0, 4).join(':')}::/64`;
    }
  }

  return 'unknown';
}

/**
 * Resolves the canonical rate-limiter partition key (`IPv4`, `/64`-masked `IPv6`, or
 * bounded `raw:<token>` for distinct unparseable non-empty headers) for an HTTP request.
 */
export function getRateLimitClientKey(request: Request | { headers: Headers }): string {
  const rawIp = getClientIp(request);
  const trimmed = String(rawIp || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') {
    return 'unknown';
  }
  const normalized = normalizeRateLimitIp(trimmed);
  if (normalized === 'unknown') {
    return `raw:${trimmed.slice(0, 64).toLowerCase()}`;
  }
  return normalized;
}

export function resolveForwardedProtoIsHttps(
  forwardedProto: string | null | undefined
): boolean | null {
  if (!forwardedProto) return null;
  const hops = forwardedProto
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (hops.includes('https')) return true;
  if (hops.includes('http')) return false;
  return null;
}

/**
 * Determines whether the incoming request arrived over HTTPS (either via `x-forwarded-proto`
 * proxy headers or directly via `request.url`) so cookie writers set `Secure` on HTTPS
 * deployments while preserving plain HTTP `localhost` / `127.0.0.1` testing.
 * Treats any `'https'` hop in a multi-hop `x-forwarded-proto` list as HTTPS so client-prepended
 * `'http, https'` values cannot downgrade cookies while preserving `'https, http'` TLS termination.
 */
export function isHttpsRequest(
  request: Request | { url?: string; headers: Pick<Headers, 'get'> }
): boolean {
  if (typeof request.url === 'string' && request.url.trim().length > 0) {
    try {
      if (new URL(request.url, 'http://localhost').protocol === 'https:') {
        return true;
      }
    } catch {
      // Ignore malformed request URL and fall through to proxy protocol headers
    }
  }

  const protoIsHttps = resolveForwardedProtoIsHttps(request.headers.get('x-forwarded-proto'));
  if (protoIsHttps !== null) {
    return protoIsHttps;
  }

  return false;
}

/**
 * Escapes PostgreSQL `ILIKE` / `LIKE` and PostgREST wildcard metacharacters (`\`, `%`, `_`, `*`)
 * so exact case-insensitive handle lookups cannot match arbitrary wildcard characters.
 */
export function escapePostgrestIlikePattern(value: string): string {
  return value.replace(/[\\%_*]/g, (ch) => `\\${ch}`);
}

const SCANNER_PROBE_SEGMENT_REGEX =
  /(?:^|\/)(?:wp-admin|wp-login|wp-content|wp-includes|wp-json|xmlrpc\.php|phpmyadmin|pma|cgi-bin|\.env(?:\.[^/]+)?|\.git(?:\/|$)|\.svn(?:\/|$)|\.hg(?:\/|$)|\.aws(?:\/|$)|\.vscode(?:\/|$)|\.ds_store|server-status|actuator(?:\/|$)|vendor\/phpunit)/i;
const SCANNER_PROBE_EXTENSION_REGEX = /\.(?:php[0-9]?|phtml|asp|aspx|jsp|cgi|sql|bak)$/i;
const SCANNER_PROBE_ROOT_FILE_REGEX =
  /^\/(?:ads\.txt|app-ads\.txt|humans\.txt|browserconfig\.xml|site\.webmanifest|sitemap_index\.xml)$/i;

/**
 * Detects automated CMS/webshell/secret-file probe paths (`*.php`, `/wp-*`, `/.env`, `/.git`, etc.)
 * and common missing root metadata probes (`/ads.txt`, `/browserconfig.xml`, etc.) that cannot exist
 * in Bookarium so Edge middleware can fast-reject them with a cacheable `404` ahead of Supabase
 * session hydration and dynamic SSR `RootLayout` rendering.
 */
export function isScannerProbePathname(pathname: string): boolean {
  if (!pathname) return false;
  return (
    SCANNER_PROBE_SEGMENT_REGEX.test(pathname) ||
    SCANNER_PROBE_EXTENSION_REGEX.test(pathname) ||
    SCANNER_PROBE_ROOT_FILE_REGEX.test(pathname)
  );
}

const BLOCKED_CONTENT_FETCH_DESTS = new Set([
  'document',
  'iframe',
  'frame',
  'embed',
  'object',
  'fencedframe',
]);

const RAW_TEXT_DISALLOWED_FETCH_DESTS = new Set([
  'image',
  'script',
  'style',
  'audio',
  'video',
  'font',
]);

export const DISALLOWED_SCRAPER_BOT_USER_AGENTS = [
  'GPTBot',
  'CCBot',
  'ClaudeBot',
  'anthropic-ai',
  'Bytespider',
  'Meta-ExternalAgent',
  'AhrefsBot',
  'SemrushBot',
  'MJ12bot',
  'DotBot',
  'BLEXBot',
  'DataForSeoBot',
  'Amazonbot',
  'PetalBot',
  'ImagesiftBot',
  'Diffbot',
  'Omgilibot',
  'cohere-ai',
  'Google-Extended',
  'Barkrowler',
  'SeznamBot',
  'YandexBot',
  'Baiduspider',
  'Sogou',
  'meta-webindexer',
] as const;

const DISALLOWED_SCRAPER_BOT_UA_TOKENS = DISALLOWED_SCRAPER_BOT_USER_AGENTS.map((ua) =>
  ua.toLowerCase()
);

const DISALLOWED_RAW_TEXT_UA_TOKENS = [
  'curl/',
  'wget/',
  'python-requests/',
  'python-urllib/',
  'aiohttp/',
  'httpx/',
  'scrapy/',
  'go-http-client/',
  'libwww-perl',
  'axios/',
  'node-fetch',
  'postmanruntime/',
  'insomnia/',
  ...DISALLOWED_SCRAPER_BOT_UA_TOKENS,
];

/**
 * Detects bulk AI model-training and aggressive SEO link-scraping crawlers
 * listed in `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`Disallow: /` in `robots.ts`),
 * leaving browsers, search engines, social unfurlers, and AI search bots unblocked.
 */
export function isDisallowedScraperBotUserAgent(
  userAgent: string | null | undefined
): boolean {
  const normalized = String(userAgent || '').trim().toLowerCase();
  if (!normalized) return false;
  return DISALLOWED_SCRAPER_BOT_UA_TOKENS.some((token) => normalized.includes(token));
}

interface ContentAssetRequestShape {
  url?: string;
  nextUrl?: { pathname?: string; host?: string; searchParams?: Pick<URLSearchParams, 'get'> };
  headers: Pick<Headers, 'get'>;
}

function parseContentAssetTarget(request: ContentAssetRequestShape): {
  pathname: string;
  contentType: string;
  hosts: Set<string>;
  malformed: boolean;
} {
  let pathname = '';
  let contentType = '';
  const hosts = new Set<string>();

  if (typeof request.nextUrl?.searchParams?.get === 'function') {
    contentType = (request.nextUrl.searchParams.get('type') || '').trim().toLowerCase();
    pathname = String(request.nextUrl.pathname || '').trim().toLowerCase();
    if (request.nextUrl.host) {
      hosts.add(request.nextUrl.host.trim().toLowerCase());
    }
  }

  if (typeof request.url === 'string' && request.url.trim().length > 0) {
    try {
      const parsedUrl = new URL(request.url, 'http://localhost');
      if (!pathname) {
        pathname = parsedUrl.pathname.toLowerCase();
      }
      if (!contentType) {
        contentType = (parsedUrl.searchParams.get('type') || '').trim().toLowerCase();
      }
      if (parsedUrl.host) {
        hosts.add(parsedUrl.host.toLowerCase());
      }
    } catch {
      return { pathname: '', contentType: '', hosts, malformed: true };
    }
  }

  const hostHeader = request.headers.get('host');
  if (hostHeader && hostHeader.trim()) {
    hosts.add(hostHeader.trim().toLowerCase());
  }
  const canonicalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (canonicalSiteUrl) {
    try {
      const canonicalHost = new URL(canonicalSiteUrl).host.toLowerCase();
      if (canonicalHost) hosts.add(canonicalHost);
    } catch {
      // Ignore invalid NEXT_PUBLIC_SITE_URL
    }
  }
  const isVercel = process.env.VERCEL === '1';
  const trustCloudflare = !isVercel && process.env.TRUST_CLOUDFLARE_HEADERS === 'true';
  const hasExplicitProxyHops =
    !isVercel && /^[1-9]\d*$/.test((process.env.TRUSTED_PROXY_HOPS || '').trim());
  if (isVercel || trustCloudflare || hasExplicitProxyHops) {
    const forwardedHost = request.headers.get('x-forwarded-host');
    if (forwardedHost && forwardedHost.trim()) {
      const parts = forwardedHost
        .split(',')
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean);
      if (parts.length > 0) {
        const hops = isVercel ? 1 : resolveTrustedProxyHops();
        const picked = parts[Math.max(0, parts.length - hops)];
        if (picked) hosts.add(picked);
      }
    }
  }

  return { pathname, contentType, hosts, malformed: false };
}

/**
 * Returns `true` for raw book payload `/api/books/content` requests (`''`, `'text'`, `'epub'`,
 * `'html_zip'`), never matching `type=cover`, `/covers/[file]`, or `/og/books/[file]`.
 */
export function isRawTextContentAssetRequest(request: ContentAssetRequestShape): boolean {
  const { pathname, contentType, malformed } = parseContentAssetTarget(request);
  if (malformed) return false;
  return (
    pathname.endsWith('/api/books/content') &&
    (contentType === '' ||
      contentType === 'text' ||
      contentType === 'epub' ||
      contentType === 'html_zip')
  );
}

/**
 * Detects explicit non-browser CLI HTTP libraries and bulk AI-training / SEO-scraping User-Agents
 * attempting to harvest raw book texts from `/api/books/content` (`Disallow: /api/*`), while
 * leaving browsers, Node probes, search engines, social unfurlers, and AI search bots unblocked.
 */
export function isDisallowedRawTextBotUserAgent(userAgent: string | null | undefined): boolean {
  const normalized = String(userAgent || '').trim().toLowerCase();
  if (!normalized) return false;
  return DISALLOWED_RAW_TEXT_UA_TOKENS.some((token) => normalized.includes(token));
}

/**
 * Checks whether an incoming `/api/books/content` request carries first-party browser context
 * (`Sec-Fetch-*` or same-origin `Origin`/`Referer`) so contextless probes can receive a tighter
 * rate-limit bucket without breaking Safari `< 16.4` or privacy proxies.
 */
export function hasVerifiedSameOriginRequestContext(request: ContentAssetRequestShape): boolean {
  const dest = (request.headers.get('sec-fetch-dest') || '').trim().toLowerCase();
  const mode = (request.headers.get('sec-fetch-mode') || '').trim().toLowerCase();
  const site = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();

  if (site === 'same-origin' || site === 'same-site') {
    return true;
  }
  if (dest === 'empty' && mode !== 'navigate' && site !== 'cross-site') {
    return true;
  }

  const { hosts } = parseContentAssetTarget(request);
  const originHeader = (request.headers.get('origin') || '').trim();
  if (originHeader && originHeader !== 'null') {
    try {
      if (hosts.has(new URL(originHeader).host.toLowerCase())) {
        return true;
      }
    } catch {
      // ignore malformed origin header
    }
  }

  const refererHeader = (request.headers.get('referer') || '').trim();
  if (refererHeader) {
    try {
      if (hosts.has(new URL(refererHeader).host.toLowerCase())) {
        return true;
      }
    } catch {
      // ignore malformed referer header
    }
  }

  return false;
}

/**
 * Evaluates W3C Fetch Metadata headers (`Sec-Fetch-Dest`, `Sec-Fetch-Mode`, `Sec-Fetch-Site`)
 * and raw-text programmatic scraper rules on `/api/books/content` and `/covers/[file]` requests
 * to reject browser deeplinks, cross-site hotlinks, and raw-text scraper bots while leaving
 * first-party `<img>`/`fetch()` calls, `/covers/*`, `type=cover`, legacy browsers,
 * empty Node probes, and legitimate crawlers intact.
 */
export function isBlockedContentAssetRequest(request: ContentAssetRequestShape): boolean {
  const { pathname, contentType, malformed } = parseContentAssetTarget(request);
  if (malformed) {
    return false;
  }

  const userAgent = request.headers.get('user-agent');
  if (isDisallowedScraperBotUserAgent(userAgent)) {
    return true;
  }

  const isRawText =
    pathname.endsWith('/api/books/content') &&
    (contentType === '' ||
      contentType === 'text' ||
      contentType === 'epub' ||
      contentType === 'html_zip');

  if (isRawText && isDisallowedRawTextBotUserAgent(userAgent)) {
    return true;
  }

  const dest = (request.headers.get('sec-fetch-dest') || '').trim().toLowerCase();
  const mode = (request.headers.get('sec-fetch-mode') || '').trim().toLowerCase();
  const site = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();

  // Fail open when Fetch Metadata headers are absent (OpenGraph/SEO crawlers, older clients, Node probes).
  if (!dest && !mode && !site) {
    return false;
  }

  if (isRawText && RAW_TEXT_DISALLOWED_FETCH_DESTS.has(dest)) {
    return true;
  }

  return (
    BLOCKED_CONTENT_FETCH_DESTS.has(dest) ||
    mode === 'navigate' ||
    site === 'cross-site'
  );
}

/**
 * Returns a non-cacheable `403` (`private, no-store, max-age=0`) response for requests
 * matching `DISALLOWED_SCRAPER_BOT_USER_AGENTS` on proxy-excluded API and OG routes,
 * leaving `200` CDN `Vary` headers completely untouched.
 */
export function guardScraperBotRequest(
  request: Request | { headers: Pick<Headers, 'get'> }
): NextResponse | null {
  if (!isDisallowedScraperBotUserAgent(request.headers.get('user-agent'))) {
    return null;
  }
  return NextResponse.json(
    { error: 'Automated scraping is not permitted.' },
    {
      status: 403,
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
        ...buildApiSecurityHeaders('same-origin'),
      },
    }
  );
}

/**
 * Returns a standardized `403 no-store` `same-origin` response when a `/api/books/content`
 * or `/covers/[file]` request triggers Fetch Metadata or raw-text anti-scraper rules, or `null` when allowed.
 */
export function guardContentAssetRequest(request: ContentAssetRequestShape): NextResponse | null {
  if (!isBlockedContentAssetRequest(request)) {
    return null;
  }
  return createNoStoreErrorResponse(
    'Direct browser deeplinking or cross-site embedding of book assets is not permitted.',
    403
  );
}

/**
 * Resolves the trusted request origin using rightmost-hop `x-forwarded-host`/`x-forwarded-proto`
 * only when running behind explicitly configured proxies (`VERCEL=1`, `TRUST_CLOUDFLARE_HEADERS=true`,
 * or `TRUSTED_PROXY_HOPS`), falling back to `Host` + request URL protocol otherwise.
 */
export function resolveTrustedRequestOrigin(
  request: Pick<Request, 'url' | 'headers'>
): string | null {
  try {
    const parsedUrl = new URL(request.url);
    const defaultProto = parsedUrl.protocol.replace(/:$/, '').toLowerCase();
    const isVercel = process.env.VERCEL === '1';
    const trustCloudflare = !isVercel && process.env.TRUST_CLOUDFLARE_HEADERS === 'true';
    const hasExplicitProxyHops =
      !isVercel && /^[1-9]\d*$/.test((process.env.TRUSTED_PROXY_HOPS || '').trim());
    const trustForwarded = isVercel || trustCloudflare || hasExplicitProxyHops;
    const hops = isVercel ? 1 : resolveTrustedProxyHops();

    let hostCandidate = '';
    if (trustForwarded) {
      const forwardedHost = request.headers.get('x-forwarded-host');
      if (forwardedHost && forwardedHost.trim()) {
        const parts = forwardedHost
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean);
        if (parts.length > 0) {
          hostCandidate = parts[Math.max(0, parts.length - hops)];
        }
      }
    }
    if (!hostCandidate) {
      hostCandidate = request.headers.get('host')?.trim() || '';
    }
    if (!hostCandidate || /[\s/@\\?#]/.test(hostCandidate)) {
      return null;
    }

    let protoCandidate = defaultProto;
    if (trustForwarded) {
      const forwardedProto = request.headers.get('x-forwarded-proto');
      if (forwardedProto && forwardedProto.trim()) {
        const parts = forwardedProto
          .split(',')
          .map((part) => part.trim().toLowerCase())
          .filter(Boolean);
        if (parts.length > 0) {
          const picked = parts[Math.max(0, parts.length - hops)];
          if (picked === 'http' || picked === 'https') {
            protoCandidate = picked;
          }
        }
      }
    }

    if (protoCandidate !== 'http' && protoCandidate !== 'https') {
      return null;
    }

    return new URL(`${protoCandidate}://${hostCandidate}`).origin;
  } catch {
    return null;
  }
}

export interface SameOriginBrowserRequestOptions {
  allowNullOriginWithSameOriginFetch?: boolean;
  additionalAllowedOrigins?: readonly string[];
}

/**
 * Verifies a browser-initiated state-changing request is strictly same-origin:
 * rejects `cross-site` and `same-site` `Sec-Fetch-Site` values, validates `Origin` against
 * `request.url`, `resolveTrustedRequestOrigin(request)`, and `additionalAllowedOrigins`, and
 * requires `Sec-Fetch-Site: same-origin` when `Origin` is absent (or `null` when allowed).
 */
export function isSameOriginBrowserRequest(
  request: Pick<Request, 'url' | 'headers'>,
  options?: SameOriginBrowserRequestOptions
): boolean {
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const rawOrigin = (request.headers.get('origin') || '').trim();
  const isNullOrigin = rawOrigin.toLowerCase() === 'null';
  if (isNullOrigin && !options?.allowNullOriginWithSameOriginFetch) {
    return false;
  }

  const normalizedOrigin = rawOrigin && !isNullOrigin ? rawOrigin : '';
  if (!normalizedOrigin) {
    return secFetchSite === 'same-origin';
  }

  try {
    const parsedOrigin = new URL(normalizedOrigin).origin;
    if (!parsedOrigin || parsedOrigin === 'null') {
      return false;
    }

    const requestOrigin = new URL(request.url).origin;
    if (parsedOrigin === requestOrigin) {
      return true;
    }

    const trustedOrigin = resolveTrustedRequestOrigin(request);
    if (trustedOrigin && parsedOrigin === trustedOrigin) {
      return true;
    }

    if (options?.additionalAllowedOrigins?.some((allowed) => allowed === parsedOrigin)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

/**
 * Generates a standard HTTP 429 Too Many Requests response with appropriate rate-limiting headers.
 */
export function createRateLimitErrorResponse(
  rateLimit: RateLimitInfo,
  message = 'Too many requests. Please slow down and try again.',
  extraBody?: Record<string, unknown>,
  corpPolicy: ApiCorpPolicy = 'same-origin'
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      ...extraBody,
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(Math.max(1, Math.ceil(rateLimit.resetMs / 1000))),
        'X-RateLimit-Limit': String(rateLimit.limit),
        'X-RateLimit-Remaining': String(rateLimit.remaining),
        'Cache-Control': 'no-store, max-age=0',
        ...buildApiSecurityHeaders(corpPolicy),
      },
    }
  );
}

