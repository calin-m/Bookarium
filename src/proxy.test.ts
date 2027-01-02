import { describe, it, expect, vi, afterEach } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import { proxy, config, GEO_COOKIE_NAME, shouldSkipSessionRefresh } from './proxy';
import * as supabaseMiddleware from '@/lib/supabase/middleware';
import { PUBLIC_PREPAINT_THEME_SCRIPT_HASH } from '@/lib/csp';

describe('Root Proxy (Next.js 16)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls updateSession with the incoming request', async () => {
    const mockResponse = NextResponse.next();
    const updateSessionSpy = vi
      .spyOn(supabaseMiddleware, 'updateSession')
      .mockResolvedValueOnce(mockResponse);

    const req = new NextRequest('http://localhost:3000/account');
    const res = await proxy(req);

    expect(updateSessionSpy).toHaveBeenCalledWith(req);
    expect(res).toBe(mockResponse);
  });

  it('gracefully falls back to NextResponse.next when updateSession throws', async () => {
    vi.spyOn(supabaseMiddleware, 'updateSession').mockRejectedValueOnce(
      new Error('Middleware crash')
    );

    const req = new NextRequest('http://localhost:3000/account');
    const res = await proxy(req);

    expect(res).toBeDefined();
    expect(res.status).toBe(200);
  });

  it('exports valid matcher config excluding stateless CDN covers, OG cards, content streams, public ISR hubs, and public JSON APIs', () => {
    expect(config.matcher).toBeDefined();
    expect(config.matcher.length).toBeGreaterThan(0);

    const rawPattern = config.matcher[0];
    const matcherRegex = new RegExp(`^${rawPattern}$`);
    expect(matcherRegex.test('/')).toBe(true);
    expect(matcherRegex.test('/read/1342')).toBe(true);
    expect(matcherRegex.test('/account')).toBe(true);
    expect(matcherRegex.test('/u/scholar')).toBe(true);
    expect(matcherRegex.test('/auth/verify')).toBe(true);

    expect(matcherRegex.test('/privacy')).toBe(false);
    expect(matcherRegex.test('/terms')).toBe(false);
    expect(matcherRegex.test('/copyright')).toBe(false);
    expect(matcherRegex.test('/api/books/content')).toBe(false);
    expect(matcherRegex.test('/genres')).toBe(false);
    expect(matcherRegex.test('/genres/gothic')).toBe(false);
    expect(matcherRegex.test('/collections')).toBe(false);
    expect(matcherRegex.test('/collections/detective-fiction')).toBe(false);
    expect(matcherRegex.test('/authors')).toBe(false);
    expect(matcherRegex.test('/authors/jane-austen')).toBe(false);
    expect(matcherRegex.test('/eras')).toBe(false);
    expect(matcherRegex.test('/eras/victorian')).toBe(false);
    expect(matcherRegex.test('/popular')).toBe(false);
    expect(matcherRegex.test('/popular/page/2')).toBe(false);
    expect(matcherRegex.test('/languages/en')).toBe(false);
    expect(matcherRegex.test('/covers/1342.jpg')).toBe(false);
    expect(matcherRegex.test('/og/books/1342.png')).toBe(false);
    expect(matcherRegex.test('/og/site.png')).toBe(false);
    expect(matcherRegex.test('/api/books')).toBe(false);
    expect(matcherRegex.test('/api/books/taxonomies')).toBe(false);
    expect(matcherRegex.test('/api/books/translations')).toBe(false);
    expect(matcherRegex.test('/api/profiles/card')).toBe(false);
    expect(matcherRegex.test('/.well-known/traffic-advice')).toBe(false);
    expect(matcherRegex.test('/.well-known/security.txt')).toBe(false);
    expect(matcherRegex.test('/api/dictionary')).toBe(false);
  });

  it('rejects DISALLOWED_SCRAPER_BOT_USER_AGENTS early with non-cacheable 403 ahead of SSR and avoids redundant geo Set-Cookie on unchanged/bot requests', async () => {
    const botReq = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.0)' },
    });
    const botRes = await proxy(botReq);
    expect(botRes.status).toBe(403);
    expect(botRes.headers.get('cache-control')).toBe('private, no-store, max-age=0');

    // Unchanged geo cookie skips redundant Set-Cookie response header
    vi.stubEnv('NODE_ENV', 'production');
    const unchangedGeoReq = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: {
        'x-vercel-ip-country': 'FR',
        cookie: `${GEO_COOKIE_NAME}=FR`,
      },
    });
    const unchangedGeoRes = await proxy(unchangedGeoReq);
    expect(unchangedGeoRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    expect(unchangedGeoRes.headers.get('x-bookarium-country')).toBe('FR');

    // Search engine crawlers never receive Set-Cookie on HTML routes
    const googlebotReq = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: {
        'x-vercel-ip-country': 'US',
        'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      },
    });
    const googlebotRes = await proxy(googlebotReq);
    expect(googlebotRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    vi.unstubAllEnvs();
  });

  it('detects country from x-vercel-ip-country and stamps cookie and header', async () => {
    const req = new NextRequest('http://localhost:3000/catalog', {
      headers: { 'x-vercel-ip-country': 'FR' },
    });
    const res = await proxy(req);

    const geoCookie = res.cookies.get(GEO_COOKIE_NAME);
    expect(geoCookie?.value).toBe('FR');
    expect(Boolean(geoCookie?.secure)).toBe(false);
    expect(res.headers.get('x-bookarium-country')).toBe('FR');
    expect(req.headers.get('x-bookarium-country')).toBe('FR');
  });

  it('respects development query parameter override ?country=DE', async () => {
    vi.stubEnv('NODE_ENV', 'development');

    const req = new NextRequest('http://localhost:3000/catalog?country=de');
    const res = await proxy(req);

    const geoCookie = res.cookies.get(GEO_COOKIE_NAME);
    expect(geoCookie?.value).toBe('DE');
    expect(res.headers.get('x-bookarium-country')).toBe('DE');

    vi.unstubAllEnvs();
  });

  it('falls back to existing cookie when no IP headers are present in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VERCEL', '1');

    const req = new NextRequest('https://bookarium.vercel.app/catalog', {
      headers: {
        'x-vercel-ip-country': 'GB',
      },
    });
    const res = await proxy(req);

    const geoCookie = res.cookies.get(GEO_COOKIE_NAME);
    expect(geoCookie?.value).toBe('GB');
    expect(geoCookie?.secure).toBe(true);
    expect(res.headers.get('x-bookarium-country')).toBe('GB');

    // Subsequent request with matching geo cookie preserves country without re-emitting Set-Cookie
    const sameCookieReq = new NextRequest('https://bookarium.vercel.app/catalog', {
      headers: {
        cookie: `${GEO_COOKIE_NAME}=GB`,
      },
    });
    const sameCookieRes = await proxy(sameCookieReq);
    expect(sameCookieRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    expect(sameCookieRes.headers.get('x-bookarium-country')).toBe('GB');

    vi.unstubAllEnvs();
  });

  it('infers country from system timezone in development when no override or edge header exists', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.spyOn(Intl, 'DateTimeFormat').mockReturnValue({
      resolvedOptions: () => ({ timeZone: 'Europe/Bucharest' }),
    } as unknown as Intl.DateTimeFormat);

    const req = new NextRequest('http://localhost:3000/catalog');
    const res = await proxy(req);

    const geoCookie = res.cookies.get(GEO_COOKIE_NAME);
    expect(geoCookie?.value).toBe('RO');
    expect(res.headers.get('x-bookarium-country')).toBe('RO');

    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('defaults to US when no geo signals exist in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    const req = new NextRequest('https://bookarium.vercel.app/catalog');
    const res = await proxy(req);

    const geoCookie = res.cookies.get(GEO_COOKIE_NAME);
    expect(geoCookie?.value).toBe('US');
    expect(res.headers.get('x-bookarium-country')).toBe('US');

    vi.unstubAllEnvs();
  });

  it('skips updateSession and Set-Cookie on /api/books* and /api/profiles* routes to preserve Vercel Edge CDN s-maxage caching', async () => {
    const updateSessionSpy = vi.spyOn(supabaseMiddleware, 'updateSession');

    const req = new NextRequest('https://bookarium.vercel.app/api/books/1342/content', {
      headers: { 'x-vercel-ip-country': 'DE' },
    });
    const res = await proxy(req);

    expect(updateSessionSpy).not.toHaveBeenCalled();
    expect(res.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    expect(res.headers.get('set-cookie')).toBeNull();
    expect(res.headers.get('x-bookarium-country')).toBe('DE');

    const profileCardReq = new NextRequest(
      'https://bookarium.vercel.app/api/profiles/card?username=jane_austen',
      { headers: { 'x-vercel-ip-country': 'FR' } }
    );
    const profileCardRes = await proxy(profileCardReq);
    expect(updateSessionSpy).not.toHaveBeenCalled();
    expect(profileCardRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    expect(profileCardRes.headers.get('set-cookie')).toBeNull();
    expect(profileCardRes.headers.get('x-bookarium-country')).toBeNull();

    const coverRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/covers/1342.jpg', {
        headers: { 'x-vercel-ip-country': 'FR' },
      })
    );
    expect(coverRes.headers.get('x-bookarium-country')).toBeNull();

    const verifyRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/auth/verify?token_hash=sample&type=magiclink')
    );
    expect(verifyRes.headers.get('Cache-Control')).toBe('no-store, max-age=0');
    expect(verifyRes.headers.get('Referrer-Policy')).toBe('origin');
  });

  it('forwards valid ?s= share token into x-bookarium-share-token header and ignores malformed tokens', async () => {
    const validReq = new NextRequest('https://bookarium.vercel.app/read/1342?s=MTpkOjE6NDg6MTI6NjF_f791a453');
    const validRes = await proxy(validReq);
    expect(validRes.headers.get('x-bookarium-share-token')).toBe('MTpkOjE6NDg6MTI6NjF_f791a453');

    const invalidReq = new NextRequest('https://bookarium.vercel.app/read/1342?s=bad!');
    const invalidRes = await proxy(invalidReq);
    expect(invalidRes.headers.get('x-bookarium-share-token')).toBeNull();
  });

  it('skips updateSession for auth callback routes, service worker precache, and background link prefetches', async () => {
    const updateSessionSpy = vi.spyOn(supabaseMiddleware, 'updateSession');
    updateSessionSpy.mockClear();

    const authCallbackReq = new NextRequest('https://bookarium.vercel.app/auth/callback?code=pkce123');
    expect(shouldSkipSessionRefresh(authCallbackReq)).toBe(true);
    const authCallbackRes = await proxy(authCallbackReq);
    expect(authCallbackRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();
    expect(authCallbackReq.headers.get('x-nonce')).toBeNull();
    expect(authCallbackRes.headers.get('content-security-policy')).toBeNull();

    const swScriptReq = new NextRequest('https://bookarium.vercel.app/sw.js');
    expect(shouldSkipSessionRefresh(swScriptReq)).toBe(true);

    const manifestReq = new NextRequest('https://bookarium.vercel.app/manifest.webmanifest');
    expect(shouldSkipSessionRefresh(manifestReq)).toBe(true);

    const prefetchReq = new NextRequest('https://bookarium.vercel.app/account', {
      headers: { purpose: 'prefetch' },
    });
    expect(shouldSkipSessionRefresh(prefetchReq)).toBe(true);
    await proxy(prefetchReq);

    const secPrefetchReq = new NextRequest('https://bookarium.vercel.app/account', {
      headers: { 'sec-purpose': 'prefetch;prerender' },
    });
    expect(shouldSkipSessionRefresh(secPrefetchReq)).toBe(true);

    const routerPrefetchReq = new NextRequest('https://bookarium.vercel.app/privacy', {
      headers: { 'next-router-prefetch': '1' },
    });
    expect(shouldSkipSessionRefresh(routerPrefetchReq)).toBe(true);

    const swPrecacheReq = new NextRequest('https://bookarium.vercel.app/account', {
      headers: { 'x-bookarium-sw-precache': '1' },
    });
    expect(shouldSkipSessionRefresh(swPrecacheReq)).toBe(true);
    const swRes = await proxy(swPrecacheReq);
    expect(swRes.cookies.get(GEO_COOKIE_NAME)).toBeUndefined();

    expect(updateSessionSpy).not.toHaveBeenCalled();
  });

  it('skips updateSession on all client RSC navigations while preserving checks on document requests', async () => {
    const updateSessionSpy = vi
      .spyOn(supabaseMiddleware, 'updateSession')
      .mockResolvedValue(NextResponse.next());
    updateSessionSpy.mockClear();

    const homeRscReq = new NextRequest('https://bookarium.vercel.app/', {
      headers: { rsc: '1' },
    });
    expect(shouldSkipSessionRefresh(homeRscReq)).toBe(true);
    await proxy(homeRscReq);

    const bookRscReq = new NextRequest('https://bookarium.vercel.app/book/1342', {
      headers: { rsc: '1' },
    });
    expect(shouldSkipSessionRefresh(bookRscReq)).toBe(true);
    await proxy(bookRscReq);

    const accountRscReq = new NextRequest('https://bookarium.vercel.app/account', {
      headers: { rsc: '1' },
    });
    expect(shouldSkipSessionRefresh(accountRscReq)).toBe(true);
    await proxy(accountRscReq);

    const accountSubRscReq = new NextRequest('https://bookarium.vercel.app/account/settings', {
      headers: { rsc: '1' },
    });
    expect(shouldSkipSessionRefresh(accountSubRscReq)).toBe(true);
    await proxy(accountSubRscReq);
    expect(updateSessionSpy).not.toHaveBeenCalled();

    const homeDocReq = new NextRequest('https://bookarium.vercel.app/');
    expect(shouldSkipSessionRefresh(homeDocReq)).toBe(false);
    await proxy(homeDocReq);
    expect(updateSessionSpy).toHaveBeenCalledTimes(1);

    const apiContentReq = new NextRequest('https://bookarium.vercel.app/api/books/content?id=1342&type=cover');
    const apiRes = await proxy(apiContentReq);
    expect(apiRes.headers.get('x-middleware-override-headers')).toBeNull();
  });

  it('blocks direct browser deeplinks and cross-site subresource hotlinks on /api/books/content without breaking app assets, OG cards, or crawlers', async () => {
    const docDeeplinkReq = new NextRequest('https://bookarium.vercel.app/api/books/content?id=1342&type=cover', {
      headers: {
        'sec-fetch-dest': 'document',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-site': 'none',
      },
    });
    const docRes = await proxy(docDeeplinkReq);
    expect(docRes.status).toBe(403);
    expect(docRes.headers.get('cache-control')).toBe('no-store, max-age=0');
    expect(docRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(docRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(docRes.headers.get('set-cookie')).toBeNull();

    const crossSiteReq = new NextRequest('https://bookarium.vercel.app/api/books/content?id=1342', {
      headers: {
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'cross-site',
      },
    });
    const crossSiteRes = await proxy(crossSiteReq);
    expect(crossSiteRes.status).toBe(403);
    expect(crossSiteRes.headers.get('cache-control')).toBe('no-store, max-age=0');

    const sameOriginCoverReq = new NextRequest('https://bookarium.vercel.app/api/books/content?id=1342&type=cover', {
      headers: {
        'sec-fetch-dest': 'image',
        'sec-fetch-mode': 'no-cors',
        'sec-fetch-site': 'same-origin',
      },
    });
    const sameOriginCoverRes = await proxy(sameOriginCoverReq);
    expect(sameOriginCoverRes.status).toBe(200);

    const sameOriginFetchReq = new NextRequest('https://bookarium.vercel.app/api/books/content?id=1342', {
      headers: {
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin',
      },
    });
    expect((await proxy(sameOriginFetchReq)).status).toBe(200);

    const ogCardReq = new NextRequest('https://bookarium.vercel.app/og/books/1342.png', {
      headers: {
        'sec-fetch-dest': 'image',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect((await proxy(ogCardReq)).status).toBe(200);

    const readerPageDocReq = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: {
        'sec-fetch-dest': 'document',
        'sec-fetch-mode': 'navigate',
        'sec-fetch-site': 'cross-site',
      },
    });
    expect((await proxy(readerPageDocReq)).status).toBe(200);
  });

  it('fast-rejects CMS/PHP/.env/.git scanner probes with cacheable 404 ahead of updateSession even with forged auth cookies', async () => {
    const updateSessionSpy = vi.spyOn(supabaseMiddleware, 'updateSession');
    updateSessionSpy.mockClear();

    for (const probePath of [
      '/wp-admin/install.php',
      '/xmlrpc.php',
      '/.env',
      '/.git/config',
      '/filefuns.php',
      '/ads.txt',
      '/browserconfig.xml',
    ]) {
      const req = new NextRequest(`https://bookarium.vercel.app${probePath}`, {
        headers: {
          cookie: 'sb-fake-auth-token=1',
        },
      });
      const res = await proxy(req);
      expect(res.status).toBe(404);
      expect(res.headers.get('cache-control')).toBe('public, s-maxage=86400');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(res.headers.get('cross-origin-resource-policy')).toBe('same-origin');
      expect(res.headers.get('set-cookie')).toBeNull();
    }

    expect(updateSessionSpy).not.toHaveBeenCalled();
  });

  it('scrubs untrusted client-supplied x-nonce, x-bookarium-share-token, and x-bookarium-country headers', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const req = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: {
        'x-nonce': 'attacker-fixed-nonce-value==',
        'x-bookarium-share-token': 'spoofedToken1234',
        'x-bookarium-country': 'MX',
      },
    });
    const res = await proxy(req);
    expect(req.headers.get('x-bookarium-share-token')).toBeNull();
    expect(res.headers.get('x-bookarium-share-token')).toBeNull();
    // Spoofed x-bookarium-country must be scrubbed before resolution -> falls back to US
    expect(res.headers.get('x-bookarium-country')).toBe('US');
    // Spoofed x-nonce must be replaced with a freshly generated 128-bit Base64 nonce
    const generatedNonce = req.headers.get('x-nonce');
    expect(generatedNonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(generatedNonce).not.toBe('attacker-fixed-nonce-value==');
    expect(res.headers.get('x-nonce')).toBeNull();
    expect(res.headers.get('content-security-policy')).toContain(
      `script-src 'self' ${PUBLIC_PREPAINT_THEME_SCRIPT_HASH} 'nonce-${generatedNonce}' 'strict-dynamic' https://challenges.cloudflare.com;`
    );
    expect(res.headers.get('content-security-policy')).toContain("worker-src 'self' blob:;");
    expect(res.headers.get('content-security-policy')).toContain('upgrade-insecure-requests;');
    vi.unstubAllEnvs();
  });

  it('attaches per-request CSP nonces on SW precache HTML requests and skips nonces on API, prefetch, and RSC requests', async () => {
    vi.stubEnv('NODE_ENV', 'production');

    const swDocReq = new NextRequest('https://bookarium.vercel.app/', {
      headers: { 'x-bookarium-sw-precache': '1' },
    });
    const swDocRes = await proxy(swDocReq);
    const swNonce = swDocReq.headers.get('x-nonce');
    expect(swNonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(swDocRes.headers.get('content-security-policy')).toContain(`'nonce-${swNonce}'`);
    expect(swDocRes.headers.get('x-nonce')).toBeNull();

    const apiReq = new NextRequest('https://bookarium.vercel.app/api/books?page=1', {
      headers: { 'x-nonce': 'spoofed-api-nonce==' },
    });
    const apiRes = await proxy(apiReq);
    expect(apiReq.headers.get('x-nonce')).toBeNull();
    expect(apiRes.headers.get('content-security-policy')).toBeNull();

    const taxonomiesReq = new NextRequest('https://bookarium.vercel.app/api/books/taxonomies', {
      headers: { 'x-vercel-ip-country': 'FR', 'x-bookarium-country': 'DE' },
    });
    const taxonomiesRes = await proxy(taxonomiesReq);
    expect(taxonomiesRes.headers.get('x-bookarium-country')).toBeNull();
    expect(taxonomiesReq.headers.get('x-bookarium-country')).toBeNull();

    const rscReq = new NextRequest('https://bookarium.vercel.app/read/1342', {
      headers: { rsc: '1' },
    });
    const rscRes = await proxy(rscReq);
    expect(rscReq.headers.get('x-nonce')).toBeNull();
    expect(rscRes.headers.get('content-security-policy')).toBeNull();

    const prefetchReq = new NextRequest('https://bookarium.vercel.app/catalog', {
      headers: { purpose: 'prefetch' },
    });
    const prefetchRes = await proxy(prefetchReq);
    expect(prefetchReq.headers.get('x-nonce')).toBeNull();
    expect(prefetchRes.headers.get('content-security-policy')).toBeNull();

    // Scrubs incoming spoofed CSP headers and blocks cross-site hotlinks to /covers/*
    const spoofedCspReq = new NextRequest('https://bookarium.vercel.app/catalog', {
      headers: {
        'content-security-policy': "default-src * 'unsafe-inline'",
        'content-security-policy-report-only': "default-src *",
      },
    });
    const spoofedCspRes = await proxy(spoofedCspReq);
    expect(spoofedCspReq.headers.get('content-security-policy')).not.toContain('default-src *');
    expect(spoofedCspReq.headers.get('content-security-policy')).toContain("default-src 'self';");
    expect(spoofedCspReq.headers.get('content-security-policy-report-only')).toBeNull();
    expect(spoofedCspRes.headers.get('content-security-policy')).toContain("default-src 'self';");

    const hotlinkCoverReq = new NextRequest('https://bookarium.vercel.app/covers/1342.jpg', {
      headers: {
        'sec-fetch-site': 'cross-site',
        'sec-fetch-dest': 'image',
      },
    });
    const hotlinkCoverRes = await proxy(hotlinkCoverReq);
    expect(hotlinkCoverRes.status).toBe(403);

    vi.unstubAllEnvs();
  });

  it('negotiates scoped Accept: text/markdown on GET/HEAD / and unknown 404s without bypassing security or RSC/known routes', async () => {
    const updateSessionSpy = vi
      .spyOn(supabaseMiddleware, 'updateSession')
      .mockResolvedValue(NextResponse.next());
    updateSessionSpy.mockClear();

    const homeMdReq = new NextRequest('https://bookarium.vercel.app/', {
      headers: { accept: 'text/markdown, text/html;q=0.9' },
    });
    const homeMdRes = await proxy(homeMdReq);
    expect(homeMdRes.status).toBe(200);
    expect(homeMdRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(homeMdRes.headers.get('vary')).toBe('Accept');
    expect(homeMdRes.headers.get('cache-control')).toBe(
      'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800'
    );
    expect(homeMdRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(homeMdRes.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(await homeMdRes.text()).toContain('# Bookarium');
    expect(updateSessionSpy).not.toHaveBeenCalled();

    const homeHeadMdReq = new NextRequest('https://bookarium.vercel.app/', {
      method: 'HEAD',
      headers: { accept: 'text/markdown' },
    });
    const homeHeadMdRes = await proxy(homeHeadMdReq);
    expect(homeHeadMdRes.status).toBe(200);
    expect(homeHeadMdRes.headers.get('vary')).toBe('Accept');
    expect(await homeHeadMdRes.text()).toBe('');

    const homeHtmlReq = new NextRequest('https://bookarium.vercel.app/', {
      headers: { accept: 'text/html' },
    });
    const homeHtmlRes = await proxy(homeHtmlReq);
    expect(homeHtmlRes.status).toBe(200);
    expect(homeHtmlRes.headers.get('vary')).toContain('Accept');
    expect(homeHtmlReq.headers.get('x-nonce')).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(updateSessionSpy).toHaveBeenCalledTimes(1);

    const notFoundMdReq = new NextRequest('https://bookarium.vercel.app/__ora-404-probe-xyz', {
      headers: { accept: 'text/markdown' },
    });
    const notFoundMdRes = await proxy(notFoundMdReq);
    expect(notFoundMdRes.status).toBe(404);
    expect(notFoundMdRes.headers.get('content-type')).toBe('text/markdown; charset=utf-8');
    expect(notFoundMdRes.headers.get('vary')).toBe('Accept');
    expect(notFoundMdRes.headers.get('cache-control')).toBe('no-store, max-age=0');
    const notFoundBody = await notFoundMdRes.text();
    expect(notFoundBody).toContain('/llms.txt');
    expect(notFoundBody).not.toContain('__ora-404-probe-xyz');

    const notFoundHeadMdReq = new NextRequest('https://bookarium.vercel.app/__ora-404-probe-xyz', {
      method: 'HEAD',
      headers: { accept: 'text/markdown' },
    });
    const notFoundHeadMdRes = await proxy(notFoundHeadMdReq);
    expect(notFoundHeadMdRes.status).toBe(404);
    expect(await notFoundHeadMdRes.text()).toBe('');

    // Scanner probes and disallowed bots still fail closed ahead of Markdown negotiation
    const scannerMdRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/wp-admin/install.php', {
        headers: { accept: 'text/markdown' },
      })
    );
    expect(scannerMdRes.status).toBe(404);
    expect(scannerMdRes.headers.get('cache-control')).toBe('public, s-maxage=86400');

    const botMdRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/', {
        headers: {
          accept: 'text/markdown',
          'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.0)',
        },
      })
    );
    expect(botMdRes.status).toBe(403);
    expect(botMdRes.headers.get('cache-control')).toBe('private, no-store, max-age=0');

    // RSC, POST, and known dynamic routes bypass Markdown negotiation
    const rscMdRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/', {
        headers: { accept: 'text/markdown', rsc: '1' },
      })
    );
    expect(rscMdRes.headers.get('content-type')).not.toBe('text/markdown; charset=utf-8');

    const postMdRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/', {
        method: 'POST',
        headers: { accept: 'text/markdown' },
      })
    );
    expect(postMdRes.headers.get('content-type')).not.toBe('text/markdown; charset=utf-8');

    const readMdRes = await proxy(
      new NextRequest('https://bookarium.vercel.app/read/1342', {
        headers: { accept: 'text/markdown' },
      })
    );
    expect(readMdRes.status).toBe(200);
    expect(readMdRes.headers.get('content-type')).not.toBe('text/markdown; charset=utf-8');
  });
});

