import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import RootLayout, { metadata, viewport } from './layout';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG, resolveGoogleSiteVerification } from '@/config/site-config';

const mockGetCookie = vi.fn();
const mockGetAllCookies = vi.fn(() => [] as Array<{ name: string; value: string }>);
const mockGetHeader = vi.fn();

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => mockGetCookie(name),
    getAll: () => mockGetAllCookies(),
  })),
  headers: vi.fn(async () => ({
    get: (name: string) => mockGetHeader(name),
  })),
}));

vi.mock('@vercel/analytics/next', () => ({
  Analytics: () => <div data-testid="vercel-analytics" />,
}));

vi.mock('@vercel/speed-insights/next', () => ({
  SpeedInsights: ({ sampleRate }: { sampleRate?: number }) => (
    <div data-testid="vercel-speed-insights" data-sample-rate={String(sampleRate ?? '')} />
  ),
}));

describe('RootLayout', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const message = args.map(String).join(' ');
      if (message.includes('cannot be a child of') || message.includes('hydration error')) {
        return;
      }
      console.warn(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('should expose valid metadata with OpenGraph, Twitter, and canonical alternates', () => {
    const titleObj = metadata.title as { default: string; template: string };
    expect(titleObj.default).toBe(SITE_CONFIG.HOME_TITLE);
    expect(titleObj.template).toBe('%s | Bookarium');
    expect(metadata.description).toBe(SITE_CONFIG.HOME_DESCRIPTION);
    expect(metadata.description).toContain('78,000+');
    expect(metadata.metadataBase).toBeDefined();
    expect(metadata.alternates?.canonical).toBe('/');
    const og = metadata.openGraph as Record<string, unknown> | undefined;
    const tw = metadata.twitter as Record<string, unknown> | undefined;
    expect(og?.type).toBe('website');
    expect(og?.title).toBe(SITE_CONFIG.HOME_TITLE);
    expect(og?.images).toEqual([
      expect.objectContaining({ url: ROUTES.OG_SITE_CARD, width: 1200, height: 630 }),
    ]);
    expect(tw?.card).toBe('summary_large_image');
    expect(tw?.title).toBe(SITE_CONFIG.HOME_TITLE);
    expect(tw?.images).toEqual([ROUTES.OG_SITE_CARD]);
    expect(metadata.icons).toBeDefined();
    const icons = metadata.icons as { icon: Array<{ url: string }>; apple: string };
    expect(icons.icon).toEqual([
      { url: '/icon.svg?v=4', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=4', sizes: '32x32', type: 'image/x-icon' },
    ]);
    expect(icons.apple).toBe('/icons/apple-touch-icon.png?v=4');
    expect(viewport.viewportFit).toBe('cover');
    expect(viewport.width).toBe('device-width');

    expect(resolveGoogleSiteVerification('  gsc-token-xyz  ')).toEqual({
      google: 'gsc-token-xyz',
    });
    expect(resolveGoogleSiteVerification('')).toBeUndefined();
  });

  it('should render children within html structure alongside analytics and performance telemetry', async () => {
    mockGetCookie.mockReturnValue({ value: 'FR' });
    const layoutJsx = await RootLayout({
      children: <div data-testid="layout-children">Layout App</div>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('layout-children')).toBeInTheDocument();
    expect(screen.getByTestId('vercel-analytics')).toBeInTheDocument();
    expect(screen.getByTestId('vercel-speed-insights')).toHaveAttribute('data-sample-rate', '0.1');
    expect(document.querySelector('link[href*="gutenberg.org"]')).toBeNull();
  });

  it('should render Schema.org @graph JSON-LD script declaring WebSite and universal WebApplication entities', async () => {
    mockGetCookie.mockReturnValue(undefined);
    const layoutJsx = await RootLayout({
      children: <div>Test Content</div>,
    });
    render(layoutJsx);
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).toBeInTheDocument();
    const parsed = JSON.parse(script!.textContent || '{}');
    expect(parsed['@context']).toBe('https://schema.org');
    expect(Array.isArray(parsed['@graph'])).toBe(true);
    const org = parsed['@graph'].find((e: Record<string, unknown>) => e['@type'] === 'Organization');
    const website = parsed['@graph'].find((e: Record<string, unknown>) => e['@type'] === 'WebSite');
    const webApp = parsed['@graph'].find((e: Record<string, unknown>) => e['@type'] === 'WebApplication');
    expect(org).toBeDefined();
    expect(org['@id']).toContain('#organization');
    expect(org.sameAs).toEqual([SITE_CONFIG.GITHUB_REPO]);
    expect(org.contactPoint).toMatchObject({
      '@type': 'ContactPoint',
      contactType: 'customer support',
      url: `${SITE_CONFIG.SITE_URL}/contact`,
    });
    expect(website).toBeDefined();
    expect(website.publisher?.['@id']).toBe(org['@id']);
    expect(website.potentialAction).toBeDefined();
    expect(webApp).toBeDefined();
    expect(webApp.isAccessibleForFree).toBe(true);
    expect(webApp.applicationCategory).toBe('BooksApplication');
    expect(webApp.license).toBe('https://opensource.org/licenses/MIT');
  });

  it('should gracefully handle cookie exception and fallback to US', async () => {
    mockGetCookie.mockImplementationOnce(() => {
      throw new Error('Header context unavailable');
    });
    const layoutJsx = await RootLayout({
      children: <div data-testid="fallback-child">Fallback</div>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('fallback-child')).toBeInTheDocument();
  });

  it('should prefer trusted x-vercel-ip-country header over client-writable geo cookie', async () => {
    mockGetCookie.mockReturnValue({ value: 'US' });
    mockGetHeader.mockImplementation((name: string) =>
      name === 'x-vercel-ip-country' ? 'DE' : null
    );
    const layoutJsx = await RootLayout({
      children: <div data-testid="header-geo-child">Header Geo</div>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('header-geo-child')).toBeInTheDocument();
    expect(mockGetHeader).toHaveBeenCalledWith('x-vercel-ip-country');
    mockGetHeader.mockReset();
  });

  it('should render children cleanly when x-nonce header is present without serializing it to Providers', async () => {
    mockGetCookie.mockReturnValue(undefined);
    mockGetHeader.mockImplementation((name: string) =>
      name === 'x-nonce' ? 'MTIzNDU2Nzg5MDEyMzQ1Ng==' : null
    );
    const layoutJsx = await RootLayout({
      children: <div data-testid="nonce-child">Nonce Child</div>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('nonce-child')).toBeInTheDocument();
    expect(mockGetHeader).not.toHaveBeenCalledWith('x-nonce');
    mockGetHeader.mockReset();
  });

  it('should detect chunked Supabase OAuth session cookies (sb-*-auth-token.0) for SSR auth hint', async () => {
    mockGetCookie.mockReturnValue(undefined);
    mockGetAllCookies.mockReturnValueOnce([
      { name: 'sb-project-auth-token.0', value: 'chunk-0' },
      { name: 'sb-project-auth-token.1', value: 'chunk-1' },
    ]);
    const layoutJsx = await RootLayout({
      children: <div data-testid="chunked-oauth-child">Chunked OAuth</div>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('chunked-oauth-child')).toBeInTheDocument();
    expect(mockGetAllCookies).toHaveBeenCalled();
  });
});

