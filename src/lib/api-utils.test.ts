import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  MAX_BOOK_ID,
  parsePositiveBookId,
  parseBookAssetFileId,
  getClientIp,
  normalizeRateLimitIp,
  getRateLimitClientKey,
  createRateLimitErrorResponse,
  buildApiSecurityHeaders,
  hasUnexpectedQueryParams,
  createNoStoreErrorResponse,
  isHttpsRequest,
  resolveForwardedProtoIsHttps,
  isRawTextContentAssetRequest,
  isDisallowedRawTextBotUserAgent,
  isDisallowedScraperBotUserAgent,
  DISALLOWED_SCRAPER_BOT_USER_AGENTS,
  hasVerifiedSameOriginRequestContext,
  isBlockedContentAssetRequest,
  guardContentAssetRequest,
  guardScraperBotRequest,
  resolveTrustedProxyHops,
  resolveTrustedRequestOrigin,
  isSameOriginBrowserRequest,
  escapePostgrestIlikePattern,
  isScannerProbePathname,
} from './api-utils';

describe('api-utils', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  describe('getClientIp', () => {
    it('prioritizes x-vercel-forwarded-for only when running on Vercel and extracts rightmost hop', () => {
      const headers = new Headers();
      headers.set('x-vercel-forwarded-for', '203.0.113.5, 198.51.100.1');
      headers.set('x-forwarded-for', '203.0.113.195, 70.41.3.18');
      headers.set('x-real-ip', '198.51.100.99');

      // Outside Vercel with unconfigured TRUST_X_REAL_IP, both headers are ignored and rightmost XFF wins
      vi.stubEnv('VERCEL', '');
      expect(getClientIp({ headers })).toBe('70.41.3.18');

      // With explicit opt-in TRUST_X_REAL_IP outside Vercel, x-real-ip wins
      vi.stubEnv('TRUST_X_REAL_IP', 'true');
      expect(getClientIp({ headers })).toBe('198.51.100.99');

      // On Vercel, x-vercel-forwarded-for is trusted and rightmost hop wins
      vi.stubEnv('VERCEL', '1');
      expect(getClientIp({ headers })).toBe('198.51.100.1');
    });

    it('trusts cf-connecting-ip only outside Vercel when TRUST_CLOUDFLARE_HEADERS=true', () => {
      const headers = new Headers();
      headers.set('cf-connecting-ip', '198.51.100.2');
      headers.set('x-forwarded-for', '203.0.113.195, 70.41.3.18');

      vi.stubEnv('VERCEL', '');
      expect(getClientIp({ headers })).toBe('70.41.3.18');

      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'true');
      expect(getClientIp({ headers })).toBe('198.51.100.2');
    });

    it('trusts x-real-ip only outside Vercel when TRUST_X_REAL_IP=true', () => {
      const headers = new Headers();
      headers.set('x-real-ip', '198.51.100.42');
      headers.set('x-forwarded-for', '203.0.113.195, 70.41.3.18');

      vi.stubEnv('VERCEL', '');
      expect(getClientIp({ headers })).toBe('70.41.3.18');

      vi.stubEnv('TRUST_X_REAL_IP', 'true');
      expect(getClientIp({ headers })).toBe('198.51.100.42');

      vi.stubEnv('VERCEL', '1');
      expect(getClientIp({ headers })).toBe('70.41.3.18');
    });

    it('extracts rightmost edge client IP from x-forwarded-for to prevent client spoofing', () => {
      const headers = new Headers();
      headers.set('x-forwarded-for', '203.0.113.195, 70.41.3.18, 150.172.238.178');

      const ip = getClientIp({ headers });
      expect(ip).toBe('150.172.238.178');
    });

    it('falls back to 127.0.0.1 when no IP headers are present', () => {
      const headers = new Headers();
      const ip = getClientIp({ headers });
      expect(ip).toBe('127.0.0.1');
    });
  });

  describe('createRateLimitErrorResponse', () => {
    it('returns a 429 response with default message and standard headers', async () => {
      const rateLimit = {
        resetMs: 5000,
        limit: 100,
        remaining: 0,
      };

      const res = createRateLimitErrorResponse(rateLimit);
      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('5');
      expect(res.headers.get('X-RateLimit-Limit')).toBe('100');
      expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
      expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

      const body = await res.json();
      expect(body).toEqual({
        error: 'Too many requests. Please slow down and try again.',
      });
    });

    it('merges custom message and additional body properties', async () => {
      const rateLimit = {
        resetMs: 1200,
        limit: 30,
        remaining: 0,
      };

      const res = createRateLimitErrorResponse(
        rateLimit,
        'Too many translation requests. Please slow down and try again.',
        { results: [], count: 0, latencyMs: 42 }
      );

      expect(res.status).toBe(429);
      expect(res.headers.get('Retry-After')).toBe('2'); // Math.ceil(1200 / 1000) = 2

      const body = await res.json();
      expect(body).toEqual({
        error: 'Too many translation requests. Please slow down and try again.',
        results: [],
        count: 0,
        latencyMs: 42,
      });
    });
  });

  describe('buildApiSecurityHeaders & createNoStoreErrorResponse', () => {
    it('emits same-origin and cross-origin CORP policies paired with nosniff', () => {
      expect(buildApiSecurityHeaders()).toEqual({
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
      });
      expect(buildApiSecurityHeaders('cross-origin')).toEqual({
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
    });

    it('creates a no-store JSON error response with hardened headers', async () => {
      const res = createNoStoreErrorResponse('Unsupported parameter', 400, { results: [] });
      expect(res.status).toBe(400);
      expect(res.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(await res.json()).toEqual({ error: 'Unsupported parameter', results: [] });
    });
  });

  describe('hasUnexpectedQueryParams', () => {
    const allowed = new Set(['id', 'type']);
    const devOnly = new Set(['country']);

    it('accepts allowlisted params and allows dev-only params outside production', () => {
      vi.stubEnv('NODE_ENV', 'development');
      expect(hasUnexpectedQueryParams(new URLSearchParams('id=1342&type=card&country=GB'), allowed, devOnly)).toBe(false);
    });

    it('rejects unknown params and rejects dev-only params in production', () => {
      vi.stubEnv('NODE_ENV', 'development');
      expect(hasUnexpectedQueryParams(new URLSearchParams('id=1342&foo=bar'), allowed, devOnly)).toBe(true);

      vi.stubEnv('NODE_ENV', 'production');
      expect(hasUnexpectedQueryParams(new URLSearchParams('id=1342&country=GB'), allowed, devOnly)).toBe(true);
      expect(hasUnexpectedQueryParams(new URLSearchParams('id=1342&type=card'), allowed, devOnly)).toBe(false);
    });
  });

  describe('isHttpsRequest', () => {
    it('detects HTTPS from x-forwarded-proto proxy headers or request URLs while allowing HTTP localhost', () => {
      expect(
        isHttpsRequest({
          url: 'http://internal-edge:3000/catalog',
          headers: new Headers({ 'x-forwarded-proto': 'https, http' }),
        })
      ).toBe(true);

      expect(
        isHttpsRequest({
          url: 'http://internal-edge:3000/catalog',
          headers: new Headers({ 'x-forwarded-proto': 'http, https' }),
        })
      ).toBe(true);

      expect(
        isHttpsRequest({
          url: 'https://bookarium.vercel.app/account',
          headers: new Headers(),
        })
      ).toBe(true);

      // Spoofed x-forwarded-proto: http must NOT downgrade an already-HTTPS request URL
      expect(
        isHttpsRequest({
          url: 'https://bookarium.vercel.app/account',
          headers: new Headers({ 'x-forwarded-proto': 'http' }),
        })
      ).toBe(true);

      // Plain HTTP URL with explicit x-forwarded-proto: http remains non-HTTPS
      expect(
        isHttpsRequest({
          url: 'http://internal-edge:3000/account',
          headers: new Headers({ 'x-forwarded-proto': 'http' }),
        })
      ).toBe(false);

      expect(
        isHttpsRequest({
          url: 'http://localhost:3000/catalog',
          headers: new Headers(),
        })
      ).toBe(false);
    });
  });

  describe('isBlockedContentAssetRequest & guardContentAssetRequest', () => {
    it('blocks browser deeplink navigations, embed destinations, and cross-site subresource hotlinks', async () => {
      const destinations = ['document', 'iframe', 'frame', 'embed', 'object', 'fencedframe'];
      for (const dest of destinations) {
        expect(
          isBlockedContentAssetRequest({
            url: 'https://bookarium.vercel.app/api/books/content?id=1342&type=cover',
            headers: new Headers({ 'sec-fetch-dest': dest, 'sec-fetch-site': 'same-origin' }),
          })
        ).toBe(true);
      }

      expect(
        isBlockedContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ 'sec-fetch-mode': 'navigate' }),
        })
      ).toBe(true);

      const blockedRes = guardContentAssetRequest({
        url: 'https://bookarium.vercel.app/api/books/content?id=1342&type=cover',
        headers: new Headers({ 'sec-fetch-dest': 'image', 'sec-fetch-site': 'cross-site' }),
      });
      expect(blockedRes).not.toBeNull();
      expect(blockedRes?.status).toBe(403);
      expect(blockedRes?.headers.get('Cache-Control')).toBe('no-store, max-age=0');
      expect(blockedRes?.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');
      expect(blockedRes?.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(await blockedRes?.json()).toEqual({
        error: 'Direct browser deeplinking or cross-site embedding of book assets is not permitted.',
      });
    });

    it('permits same-origin image/fetch requests, same-site subdomains, type=card social cards, and headerless crawlers', () => {
      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342&type=cover',
          headers: new Headers({
            'sec-fetch-dest': 'image',
            'sec-fetch-mode': 'no-cors',
            'sec-fetch-site': 'same-origin',
          }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({
            'sec-fetch-dest': 'empty',
            'sec-fetch-mode': 'cors',
            'sec-fetch-site': 'same-origin',
          }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342&type=cover',
          headers: new Headers({
            'sec-fetch-dest': 'image',
            'sec-fetch-mode': 'no-cors',
            'sec-fetch-site': 'same-site',
          }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/og/books/1342.png',
          headers: new Headers(),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342&type=cover',
          headers: new Headers(),
        })
      ).toBeNull();

      // Headerless legitimate crawlers, legacy Safari, and /covers/* image assets remain allowed
      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/covers/1342.jpg',
          headers: new Headers({
            'user-agent': 'Googlebot-Image/1.0 (+http://www.google.com/bot.html)',
            'sec-fetch-dest': 'image',
            'sec-fetch-mode': 'no-cors',
            'sec-fetch-site': 'same-origin',
          }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/covers/1342.jpg',
          headers: new Headers({ 'user-agent': 'OAI-SearchBot/1.0' }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({
            'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_7 like Mac OS X) AppleWebKit/605.1.15',
            origin: 'https://bookarium.vercel.app',
          }),
        })
      ).toBeNull();
    });

    it('blocks explicit raw-text CLI scrapers, bulk AI-training bots, and non-empty raw-text destinations while sparing /covers/* and legitimate bots', async () => {
      expect(
        isRawTextContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers(),
        })
      ).toBe(true);
      expect(
        isRawTextContentAssetRequest({
          url: 'https://bookarium.vercel.app/covers/1342.jpg',
          headers: new Headers(),
        })
      ).toBe(false);

      for (const ua of ['curl/8.4.0', 'python-requests/2.31.0', 'GPTBot/1.0', 'Bytespider', 'CCBot/2.0', 'AhrefsBot/7.0']) {
        expect(isDisallowedRawTextBotUserAgent(ua)).toBe(true);
        const res = guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ 'user-agent': ua }),
        });
        expect(res?.status).toBe(403);
      }

      // Raw text should not be embedded via <img>/<script> tags, whereas <img src="/covers/1342.jpg"> is allowed
      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({
            'sec-fetch-dest': 'image',
            'sec-fetch-mode': 'no-cors',
            'sec-fetch-site': 'same-origin',
          }),
        })?.status
      ).toBe(403);

      // Cover & Search/AI-Search User-Agents stay unblocked
      expect(isDisallowedRawTextBotUserAgent('Googlebot/2.1')).toBe(false);
      expect(isDisallowedRawTextBotUserAgent('OAI-SearchBot/1.0')).toBe(false);
      expect(isDisallowedRawTextBotUserAgent('PerplexityBot/1.0')).toBe(false);
      expect(isDisallowedRawTextBotUserAgent('undici')).toBe(false);

      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ 'sec-fetch-site': 'same-origin' }),
        })
      ).toBe(true);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ origin: 'https://bookarium.vercel.app' }),
        })
      ).toBe(true);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ origin: 'https://evil.example' }),
        })
      ).toBe(false);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers(),
        })
      ).toBe(false);
    });

    it('returns false safely on malformed request URLs without throwing', () => {
      expect(
        isBlockedContentAssetRequest({
          url: 'http://[invalid',
          headers: new Headers({ 'sec-fetch-dest': 'document' }),
        })
      ).toBe(false);
    });
  });

  describe('getClientIp Vercel cf-connecting-ip spoofing protection & IPv6 /64 normalization', () => {
    it('ignores spoofed cf-connecting-ip when running on Vercel without x-vercel-forwarded-for', () => {
      vi.stubEnv('VERCEL', '1');
      const headers = new Headers({
        'cf-connecting-ip': '203.0.113.99',
        'x-forwarded-for': '198.51.100.1, 198.51.100.77',
      });
      expect(getClientIp({ headers })).toBe('198.51.100.77');
      vi.unstubAllEnvs();
    });

    it('normalizes IPv6 hosts to canonical /64 prefixes, unwraps IPv4-mapped IPv6, and strips ports/zones', () => {
      expect(normalizeRateLimitIp('198.51.100.42:54321')).toBe('198.51.100.42');
      expect(normalizeRateLimitIp('01.02.03.04')).toBe('1.2.3.4');
      expect(normalizeRateLimitIp('[2001:db8:1:2::1]:443')).toBe('2001:0db8:0001:0002::/64');
      expect(normalizeRateLimitIp('[fe80::1%eth0]:8080')).toBe('fe80:0000:0000:0000::/64');
      expect(normalizeRateLimitIp('2001:db8:1:2:aaaa:bbbb:cccc:dddd%eth0')).toBe(
        '2001:0db8:0001:0002::/64'
      );
      expect(normalizeRateLimitIp('::ffff:198.51.100.9')).toBe('198.51.100.9');
      expect(normalizeRateLimitIp('2001:db8::198.51.100.1')).toBe('2001:0db8:0000:0000::/64');
      expect(normalizeRateLimitIp('x'.repeat(120))).toBe('unknown');
      expect(normalizeRateLimitIp('not-an-ip-string')).toBe('unknown');
      vi.stubEnv('VERCEL', '1');
      expect(
        getRateLimitClientKey({
          headers: new Headers({ 'x-vercel-forwarded-for': '2001:db8:cafe:1234::9999' }),
        })
      ).toBe('2001:0db8:cafe:1234::/64');
    });
  });

  describe('escapePostgrestIlikePattern & isScannerProbePathname', () => {
    it('escapes PostgreSQL ILIKE wildcards, asterisks, and backslashes cleanly', () => {
      expect(escapePostgrestIlikePattern('alice_1')).toBe('alice\\_1');
      expect(escapePostgrestIlikePattern('a%b_c\\d*e')).toBe('a\\%b\\_c\\\\d\\*e');
      expect(escapePostgrestIlikePattern('jane-austen')).toBe('jane-austen');
    });

    it('identifies CMS/webshell/secret scanner paths while sparing normal Bookarium routes', () => {
      expect(isScannerProbePathname('/wp-admin/install.php')).toBe(true);
      expect(isScannerProbePathname('/xmlrpc.php')).toBe(true);
      expect(isScannerProbePathname('/wp-login.php')).toBe(true);
      expect(isScannerProbePathname('/wp-json')).toBe(true);
      expect(isScannerProbePathname('/filefuns.php')).toBe(true);
      expect(isScannerProbePathname('/.env')).toBe(true);
      expect(isScannerProbePathname('/.env.production')).toBe(true);
      expect(isScannerProbePathname('/.git/config')).toBe(true);
      expect(isScannerProbePathname('/phpmyadmin/index.php')).toBe(true);
      expect(isScannerProbePathname('/.svn/entries')).toBe(true);
      expect(isScannerProbePathname('/.hg/hgrc')).toBe(true);
      expect(isScannerProbePathname('/.DS_Store')).toBe(true);
      expect(isScannerProbePathname('/.aws/credentials')).toBe(true);
      expect(isScannerProbePathname('/actuator/env')).toBe(true);
      expect(isScannerProbePathname('/server-status')).toBe(true);
      expect(isScannerProbePathname('/vendor/phpunit/phpunit/Util/PHP/eval-stdin.php')).toBe(true);
      expect(isScannerProbePathname('/.vscode/settings.json')).toBe(true);
      expect(isScannerProbePathname('/ads.txt')).toBe(true);
      expect(isScannerProbePathname('/app-ads.txt')).toBe(true);
      expect(isScannerProbePathname('/humans.txt')).toBe(true);
      expect(isScannerProbePathname('/browserconfig.xml')).toBe(true);
      expect(isScannerProbePathname('/site.webmanifest')).toBe(true);
      expect(isScannerProbePathname('/sitemap_index.xml')).toBe(true);

      expect(isScannerProbePathname('/.well-known/security.txt')).toBe(false);
      expect(isScannerProbePathname('/robots.txt')).toBe(false);
      expect(isScannerProbePathname('/sitemap.xml')).toBe(false);
      expect(isScannerProbePathname('/manifest.webmanifest')).toBe(false);
      expect(isScannerProbePathname('/')).toBe(false);
      expect(isScannerProbePathname('/read/1342')).toBe(false);
      expect(isScannerProbePathname('/u/jane_austen')).toBe(false);
      expect(isScannerProbePathname('/api/books')).toBe(false);
      expect(isScannerProbePathname('/auth/callback')).toBe(false);
    });
  });

  describe('resolveForwardedProtoIsHttps & DISALLOWED_SCRAPER_BOT_USER_AGENTS', () => {
    it('evaluates multi-hop x-forwarded-proto values cleanly and returns null when absent', () => {
      expect(resolveForwardedProtoIsHttps(null)).toBeNull();
      expect(resolveForwardedProtoIsHttps('')).toBeNull();
      expect(resolveForwardedProtoIsHttps('ftp')).toBeNull();
      expect(resolveForwardedProtoIsHttps('http')).toBe(false);
      expect(resolveForwardedProtoIsHttps('https')).toBe(true);
      expect(resolveForwardedProtoIsHttps('http, https')).toBe(true);
      expect(resolveForwardedProtoIsHttps('https, http')).toBe(true);
    });

    it('synchronizes scraper bot identifiers across robots directives and raw-text bot detection', () => {
      expect(DISALLOWED_SCRAPER_BOT_USER_AGENTS).toContain('GPTBot');
      expect(DISALLOWED_SCRAPER_BOT_USER_AGENTS).toContain('ClaudeBot');
      expect(DISALLOWED_SCRAPER_BOT_USER_AGENTS).toContain('meta-webindexer');
      for (const bot of DISALLOWED_SCRAPER_BOT_USER_AGENTS) {
        expect(isDisallowedRawTextBotUserAgent(`${bot}/1.0`)).toBe(true);
        expect(isDisallowedScraperBotUserAgent(`${bot}/1.0`)).toBe(true);
      }
      expect(isDisallowedScraperBotUserAgent('meta-webindexer/1.0')).toBe(true);
      expect(isDisallowedRawTextBotUserAgent('meta-webindexer/1.0')).toBe(true);
      expect(isDisallowedScraperBotUserAgent('Amzn-SearchBot/0.1')).toBe(false);
      expect(isDisallowedScraperBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(false);
      expect(isDisallowedScraperBotUserAgent(null)).toBe(false);
    });
  });

  describe('parsePositiveBookId & parseBookAssetFileId', () => {
    it('validates strictly positive bounded integer book IDs and rejects malformed or oversized values', () => {
      expect(parsePositiveBookId('1342')).toBe(1342);
      expect(parsePositiveBookId('  84  ')).toBe(84);
      expect(parsePositiveBookId(String(MAX_BOOK_ID))).toBe(MAX_BOOK_ID);

      expect(parsePositiveBookId(null)).toBeNull();
      expect(parsePositiveBookId('')).toBeNull();
      expect(parsePositiveBookId('0')).toBeNull();
      expect(parsePositiveBookId('-42')).toBeNull();
      expect(parsePositiveBookId('1342abc')).toBeNull();
      expect(parsePositiveBookId('12.5')).toBeNull();
      expect(parsePositiveBookId('999999999')).toBeNull();
      expect(parsePositiveBookId(String(MAX_BOOK_ID + 1))).toBeNull();
    });

    it('extracts bounded book IDs from asset filenames with exact extension matching and rejects whitespace', () => {
      expect(parseBookAssetFileId('1342.jpg', 'jpg')).toBe(1342);
      expect(parseBookAssetFileId('2701.JPG', 'jpg')).toBe(2701);
      expect(parseBookAssetFileId('84.png', 'png')).toBe(84);

      expect(parseBookAssetFileId(' 2701.JPG ', 'jpg')).toBeNull();
      expect(parseBookAssetFileId(' 2701.jpg', 'jpg')).toBeNull();
      expect(parseBookAssetFileId('2701.jpg ', 'jpg')).toBeNull();
      expect(parseBookAssetFileId('1342.png', 'jpg')).toBeNull();
      expect(parseBookAssetFileId('abc.jpg', 'jpg')).toBeNull();
      expect(parseBookAssetFileId('0.jpg', 'jpg')).toBeNull();
      expect(parseBookAssetFileId('../1342.jpg', 'jpg')).toBeNull();

      // parsePositiveBookId preserves default whitespace trimming unless explicitly strict
      expect(parsePositiveBookId(' 42 ')).toBe(42);
      expect(parsePositiveBookId(' 42 ', undefined, { allowWhitespace: false })).toBeNull();
      expect(parsePositiveBookId('42 ', undefined, { allowWhitespace: false })).toBeNull();
      expect(parsePositiveBookId('42', undefined, { allowWhitespace: false })).toBe(42);
    });
  });

  describe('normalizeRateLimitIp malformed IPv4/IPv6 edge cases & Vercel x-forwarded-host', () => {
    it('rejects out-of-range IPv4 octets, double ::, invalid hex groups, and malformed IPv4-mapped IPv6', () => {
      expect(normalizeRateLimitIp('256.0.0.1')).toBe('unknown');
      expect(normalizeRateLimitIp('1.2.3')).toBe('unknown');
      expect(normalizeRateLimitIp('2001::db8::1')).toBe('unknown');
      expect(normalizeRateLimitIp('2001:zzzz::1')).toBe('unknown');
      expect(normalizeRateLimitIp('2001:1:2:3:4:5:6:7:8')).toBe('unknown');
      expect(normalizeRateLimitIp('2001:1:2:3:4:5:6')).toBe('unknown');
      expect(normalizeRateLimitIp('2001:198.51.100.1::1')).toBe('unknown');
      expect(normalizeRateLimitIp('2001:db8::999.0.0.1')).toBe('unknown');
      expect(normalizeRateLimitIp('')).toBe('127.0.0.1');
    });

    it('trusts rightmost x-forwarded-host value on Vercel for same-origin content asset verification', () => {
      vi.stubEnv('VERCEL', '1');
      try {
        expect(
          hasVerifiedSameOriginRequestContext({
            url: 'https://internal.vercel.local/api/books/content?id=1342',
            headers: new Headers({
              'x-forwarded-host': 'proxy.edge, bookarium.vercel.app',
              host: 'internal.vercel.local',
              origin: 'https://bookarium.vercel.app',
            }),
          })
        ).toBe(true);
        expect(
          hasVerifiedSameOriginRequestContext({
            url: 'https://internal.vercel.local/api/books/content?id=1342',
            headers: new Headers({
              'x-forwarded-host': 'spoofed.evil.example, bookarium.vercel.app',
              host: 'internal.vercel.local',
              origin: 'https://spoofed.evil.example',
            }),
          })
        ).toBe(false);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });

  describe('guardScraperBotRequest, resolveTrustedProxyHops & non-collapsing fallback keys', () => {
    it('blocks disallowed scraper UAs with 403 private, no-store on proxy-excluded routes and /covers/*', () => {
      const blocked = guardScraperBotRequest({
        headers: new Headers({ 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.0)' }),
      });
      expect(blocked?.status).toBe(403);
      expect(blocked?.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');
      expect(blocked?.headers.get('Cross-Origin-Resource-Policy')).toBe('same-origin');

      expect(
        guardScraperBotRequest({
          headers: new Headers({ 'user-agent': 'OAI-SearchBot/1.0' }),
        })
      ).toBeNull();
      expect(
        guardScraperBotRequest({
          headers: new Headers({ 'user-agent': 'Googlebot/2.1' }),
        })
      ).toBeNull();

      expect(
        guardContentAssetRequest({
          url: 'https://bookarium.vercel.app/covers/1342.jpg',
          headers: new Headers({ 'user-agent': 'Bytespider' }),
        })?.status
      ).toBe(403);
    });

    it('supports bounded TRUSTED_PROXY_HOPS for non-Vercel x-forwarded-for selection and non-collapsing malformed rate-limit keys', () => {
      expect(resolveTrustedProxyHops({})).toBe(1);
      expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '2' })).toBe(2);
      expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '99' })).toBe(10);
      expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: '0' })).toBe(1);
      expect(resolveTrustedProxyHops({ TRUSTED_PROXY_HOPS: 'abc' })).toBe(1);

      vi.stubEnv('VERCEL', '0');
      vi.stubEnv('TRUSTED_PROXY_HOPS', '2');
      try {
        expect(
          getClientIp({
            headers: new Headers({
              'x-forwarded-for': '203.0.113.10, 198.51.100.20, 10.0.0.1',
            }),
          })
        ).toBe('198.51.100.20');
      } finally {
        vi.unstubAllEnvs();
      }

      expect(
        getRateLimitClientKey({
          headers: new Headers({ 'x-forwarded-for': 'malformed-alpha' }),
        })
      ).toBe('raw:malformed-alpha');
      expect(
        getRateLimitClientKey({
          headers: new Headers({ 'x-forwarded-for': 'malformed-beta' }),
        })
      ).toBe('raw:malformed-beta');
      expect(
        getRateLimitClientKey({
          headers: new Headers({ 'x-forwarded-for': 'unknown' }),
        })
      ).toBe('unknown');
    });

    it('Batch B (SEC-3, SEC-14): validates rightmost-hop resolveTrustedRequestOrigin and strict isSameOriginBrowserRequest', () => {
      // Untrusted deployment ignores spoofed leftmost x-forwarded-host/proto
      vi.stubEnv('VERCEL', '0');
      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'false');
      vi.stubEnv('TRUSTED_PROXY_HOPS', '');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({
            host: 'bookarium.example',
            'x-forwarded-host': 'evil.example, proxy.example',
            'x-forwarded-proto': 'https, http',
          }),
        })
      ).toBe('http://bookarium.example');

      // Explicit TRUSTED_PROXY_HOPS selects rightmost trusted hop
      vi.stubEnv('TRUSTED_PROXY_HOPS', '2');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({
            'x-forwarded-host': 'spoof.example, app.bookarium.example, edge.internal',
            'x-forwarded-proto': 'http, https, http',
          }),
        })
      ).toBe('https://app.bookarium.example');

      // VERCEL=1 selects rightmost hop
      vi.stubEnv('VERCEL', '1');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://127.0.0.1:3000/auth/callback',
          headers: new Headers({
            'x-forwarded-host': 'evil.example, bookarium.vercel.app',
            'x-forwarded-proto': 'http, https',
          }),
        })
      ).toBe('https://bookarium.vercel.app');

      // isSameOriginBrowserRequest rejects cross-site, same-site, missing Origin without same-origin fetch, and Origin: null unless opted in
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({ 'sec-fetch-site': 'same-site', origin: 'https://sub.bookarium.vercel.app' }),
        })
      ).toBe(false);
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({}),
        })
      ).toBe(false);
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({ origin: 'null', 'sec-fetch-site': 'same-origin' }),
        })
      ).toBe(false);
      expect(
        isSameOriginBrowserRequest(
          {
            url: 'https://bookarium.vercel.app/auth/callback',
            headers: new Headers({ origin: 'null', 'sec-fetch-site': 'same-origin' }),
          },
          { allowNullOriginWithSameOriginFetch: true }
        )
      ).toBe(true);

      // CQ-15: TRUSTED_PROXY_HOPS="0" / "false" stay disabled and ?/# in Host are rejected
      vi.stubEnv('VERCEL', '0');
      vi.stubEnv('TRUST_CLOUDFLARE_HEADERS', 'false');
      vi.stubEnv('TRUSTED_PROXY_HOPS', '0');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({
            host: 'bookarium.example',
            'x-forwarded-host': 'evil.example',
            'x-forwarded-proto': 'https',
          }),
        })
      ).toBe('http://bookarium.example');
      vi.stubEnv('TRUSTED_PROXY_HOPS', 'false');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({
            host: 'bookarium.example',
            'x-forwarded-host': 'evil.example',
          }),
        })
      ).toBe('http://bookarium.example');
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({ host: 'evil.example?foo=bar' }),
        })
      ).toBeNull();
      expect(
        resolveTrustedRequestOrigin({
          url: 'http://internal.local/api/profiles/revalidate',
          headers: new Headers({ host: 'evil.example#frag' }),
        })
      ).toBeNull();
      vi.unstubAllEnvs();

      // Batch D (SEC-L12): parseContentAssetTarget trusts rightmost x-forwarded-host on Vercel
      vi.stubEnv('VERCEL', '1');
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'http://internal.local/api/books/content?id=1342',
          headers: new Headers({
            host: 'internal.local',
            'x-forwarded-host': 'evil.example, bookarium.vercel.app',
            origin: 'https://evil.example',
          }),
        })
      ).toBe(false);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'http://internal.local/api/books/content?id=1342',
          headers: new Headers({
            host: 'internal.local',
            'x-forwarded-host': 'evil.example, bookarium.vercel.app',
            origin: 'https://bookarium.vercel.app',
          }),
        })
      ).toBe(true);
      vi.unstubAllEnvs();
    });

    it('covers malformed referer/origin/site-url headers, same-origin null origin rules, and empty-dest fetch context', () => {
      vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'not-a-valid-url');
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({
            'sec-fetch-dest': 'empty',
            'sec-fetch-mode': 'cors',
            'sec-fetch-site': 'none',
          }),
        })
      ).toBe(true);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ origin: 'http://[bad', referer: 'http://[bad' }),
        })
      ).toBe(false);
      expect(
        hasVerifiedSameOriginRequestContext({
          url: 'https://bookarium.vercel.app/api/books/content?id=1342',
          headers: new Headers({ referer: 'https://bookarium.vercel.app/read/1342' }),
        })
      ).toBe(true);
      vi.unstubAllEnvs();

      // Same-origin helper null origin & additionalAllowedOrigins
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({ origin: 'null', 'sec-fetch-site': 'same-origin' }),
        })
      ).toBe(false);
      expect(
        isSameOriginBrowserRequest(
          {
            url: 'https://bookarium.vercel.app/api/profiles/revalidate',
            headers: new Headers({ origin: 'null', 'sec-fetch-site': 'same-origin' }),
          },
          { allowNullOriginWithSameOriginFetch: true }
        )
      ).toBe(true);
      expect(
        isSameOriginBrowserRequest(
          {
            url: 'https://bookarium.vercel.app/api/profiles/revalidate',
            headers: new Headers({ origin: 'https://preview.bookarium.app' }),
          },
          { additionalAllowedOrigins: ['https://preview.bookarium.app'] }
        )
      ).toBe(true);
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({ origin: 'http://[invalid' }),
        })
      ).toBe(false);
      expect(
        isSameOriginBrowserRequest({
          url: 'https://bookarium.vercel.app/api/profiles/revalidate',
          headers: new Headers({ 'sec-fetch-site': 'same-site' }),
        })
      ).toBe(false);
    });
  });
});

