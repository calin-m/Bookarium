/**
 * @module next.config
 * @scope Next.js application security headers, strict fallback Content-Security-Policy (paired with per-request nonces in `src/proxy.ts`), zero-remote image allowlist, and collection view rewrites.
 * @invariant Enforce `poweredByHeader: false`, `X-Frame-Options: DENY`, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`, `worker-src 'self' blob:`, `img-src 'self' data: blob:`, zero `'unsafe-inline'` in `script-src` on `/(.*)` (authorizing `PUBLIC_PREPAINT_THEME_SCRIPT` strictly via its deterministic SHA-256 hash), path-scoped `publicIsrCspHeader` (`script-src 'self' 'unsafe-inline'`) strictly on the 11 zero-auth read-only `(public)` static/ISR prefixes (`/genres`, `/collections`, `/authors`, `/eras`, `/popular`, `/languages`, `/privacy`, `/terms`, `/copyright`, `/about`, `/contact`), strip `'unsafe-eval'` outside `isDev`, emit `Cross-Origin-Resource-Policy: cross-origin` + `s-maxage=604800` on static `/og/site.png`, emit `no-store` and `Referrer-Policy: origin` headers on `/auth/verify`, permanently redirect `/page/1` discovery hub routes at the Edge (`308`), and emit HSTS (`max-age=63072000`) in production builds while locking `images.remotePatterns` to `[]` and setting `experimental.globalNotFound`, `staticGenerationMaxConcurrency: 4`, `staticGenerationMinPagesPerWorker: 250`, and `staticGenerationRetryCount: 2` for dual root layouts and single-worker build-time Supabase pool pacing.
 * @rationale Enforcing strict security headers and a zero-`'unsafe-inline'` fallback CSP on `/(.*)` blocks XSS, clickjacking, MIME sniffing, and external cover hotlinking across all authenticated/interactive routes (`(app)` layered with per-request `'nonce-...' 'strict-dynamic'` via `src/proxy.ts`), while narrowly scoping `publicIsrCspHeader` to cookie-free read-only `(public)` discovery hubs and static legal/info pages unlocks 7d Vercel Edge ISR / build-time static HTML caching.
 * @adr ADR-021, ADR-022, ADR-073, ADR-080, ADR-092
 */

import type { NextConfig } from 'next';
import fs from 'fs';
import path from 'path';

function resolveBuildGitRepoUrl(): string {
  if (process.env.NEXT_PUBLIC_GITHUB_REPO) {
    return process.env.NEXT_PUBLIC_GITHUB_REPO.trim();
  }
  if (process.env.BOOKARIUM_REPO_URL) {
    return process.env.BOOKARIUM_REPO_URL.trim();
  }
  if (process.env.GITHUB_REPOSITORY) {
    return `https://github.com/${process.env.GITHUB_REPOSITORY.trim().replace(/^\/+|\/+$/g, '')}`;
  }
  if (process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG) {
    return `https://github.com/${process.env.VERCEL_GIT_REPO_OWNER.trim()}/${process.env.VERCEL_GIT_REPO_SLUG.trim()}`;
  }
  try {
    const gitConfigPath = path.join(process.cwd(), '.git', 'config');
    if (fs.existsSync(gitConfigPath)) {
      const content = fs.readFileSync(gitConfigPath, 'utf8');
      const match = content.match(/url\s*=\s*(.+)/);
      if (match && match[1]) {
        const rawUrl = match[1].trim().replace(/^git@([^:]+):/, 'https://$1/').replace(/\.git$/, '');
        try {
          const parsed = new URL(rawUrl);
          parsed.username = '';
          parsed.password = '';
          return parsed.toString().replace(/\/$/, '');
        } catch {
          return rawUrl.replace(/\/\/[^/@]+@/, '//');
        }
      }
    }
  } catch {}
  return 'https://github.com/calin-m/Bookarium';
}

function resolveSupabaseConnectSrc(): string {
  const raw = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.hostname &&
        parsed.hostname !== 'placeholder.supabase.co'
      ) {
        return parsed.origin;
      }
    } catch {
      // Fall back to wildcard Supabase origin when unconfigured or malformed
    }
  }
  return 'https://*.supabase.co';
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  experimental: {
    globalNotFound: true,
    staticGenerationMaxConcurrency: 4,
    staticGenerationMinPagesPerWorker: 250,
    staticGenerationRetryCount: 2,
  },
  env: {
    NEXT_PUBLIC_GITHUB_REPO: resolveBuildGitRepoUrl(),
  },
  images: {
    remotePatterns: [],
  },
  async redirects() {
    return [
      { source: '/genres/:slug/page/1', destination: '/genres/:slug', permanent: true },
      { source: '/popular/page/1', destination: '/popular', permanent: true },
      { source: '/collections/:slug/page/1', destination: '/collections/:slug', permanent: true },
    ];
  },
  async rewrites() {
    return [
      { source: '/catalog', destination: '/' },
      { source: '/bookshelf', destination: '/' },
      { source: '/favorites', destination: '/' },
      { source: '/notebook', destination: '/' },
      { source: '/bookmarks', destination: '/' },
    ];
  },
  async headers() {
    const isDev = process.env.NODE_ENV !== 'production';

    const connectSrc = [
      "'self'",
      resolveSupabaseConnectSrc(),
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
    ].join(' ');

    const cspHeader = `
      default-src 'self';
      script-src 'self' 'sha256-TP6D8rKfKiZrxIq10D7FvXKP5Is7XJwHihRrQVOSh0E=' ${isDev ? "'unsafe-eval' " : ''}https://challenges.cloudflare.com;
      style-src 'self' 'unsafe-inline';
      font-src 'self' data:;
      img-src 'self' data: blob:;
      worker-src 'self' blob:;
      connect-src ${connectSrc};
      frame-src 'self' https://challenges.cloudflare.com;
      object-src 'none';
      frame-ancestors 'none';
      form-action 'self';
      base-uri 'self';
    `.replace(/\s{2,}/g, ' ').trim();

    const publicIsrCspHeader = `
      default-src 'self';
      script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''};
      style-src 'self' 'unsafe-inline';
      font-src 'self' data:;
      img-src 'self' data: blob:;
      worker-src 'self' blob:;
      connect-src ${connectSrc};
      frame-src 'self';
      object-src 'none';
      frame-ancestors 'none';
      form-action 'self';
      base-uri 'self';${!isDev ? ' upgrade-insecure-requests;' : ''}
    `.replace(/\s{2,}/g, ' ').trim();

    const headersList: { key: string; value: string }[] = [
      { key: 'Content-Security-Policy', value: cspHeader },
      { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
      { key: 'X-DNS-Prefetch-Control', value: 'on' },
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ];

    if (!isDev) {
      headersList.push({
        key: 'Strict-Transport-Security',
        value: 'max-age=63072000; includeSubDomains; preload',
      });
    }

    const publicIsrPrefixes = [
      '/genres',
      '/collections',
      '/authors',
      '/eras',
      '/popular',
      '/languages',
      '/privacy',
      '/terms',
      '/copyright',
      '/about',
      '/contact',
    ];

    const publicIsrHeaderRules = publicIsrPrefixes.flatMap((prefix) => [
      {
        source: prefix,
        headers: [{ key: 'Content-Security-Policy', value: publicIsrCspHeader }],
      },
      {
        source: `${prefix}/:path*`,
        headers: [{ key: 'Content-Security-Policy', value: publicIsrCspHeader }],
      },
    ]);

    return [
      {
        source: '/(.*)',
        headers: headersList,
      },
      ...publicIsrHeaderRules,
      {
        source: '/og/site.png',
        headers: [
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
          },
        ],
      },
      {
        source: '/llms.txt',
        headers: [
          { key: 'Content-Type', value: 'text/plain; charset=utf-8' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/auth/verify',
        headers: [
          { key: 'Cache-Control', value: 'no-store, max-age=0' },
          { key: 'Referrer-Policy', value: 'origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
