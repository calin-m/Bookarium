import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import PublicRootLayout, { metadata, viewport } from './layout';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

vi.mock('@/components/layout/PublicShellClient', () => ({
  PublicShellClient: () => <div data-testid="public-shell-client" />,
}));

describe('PublicRootLayout ((public) ISR shell)', () => {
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

  it('exposes static ISR-safe metadata and viewport matching site defaults', () => {
    expect(metadata.description).toBe(SITE_CONFIG.HOME_DESCRIPTION);
    const og = metadata.openGraph as Record<string, unknown> | undefined;
    expect(og?.images).toEqual([
      expect.objectContaining({ url: ROUTES.OG_SITE_CARD, width: 1200, height: 630 }),
    ]);
    expect(viewport.viewportFit).toBe('cover');
  });

  it('renders children, JSON-LD @graph, and PublicShellClient synchronously without dynamic headers or cookies', () => {
    const layoutJsx = PublicRootLayout({
      children: <main data-testid="public-hub-children">Discovery Hub</main>,
    });
    render(layoutJsx);
    expect(screen.getByTestId('public-hub-children')).toBeInTheDocument();
    expect(screen.getByTestId('public-shell-client')).toBeInTheDocument();
    const script = document.querySelector('script[type="application/ld+json"]');
    expect(script).toBeInTheDocument();
    const parsed = JSON.parse(script?.textContent || '{}') as {
      '@graph'?: Array<Record<string, unknown>>;
    };
    expect(parsed['@graph']?.map((e) => e['@type'])).toEqual([
      'Organization',
      'WebSite',
      'WebApplication',
    ]);
    const org = parsed['@graph']?.find((e) => e['@type'] === 'Organization');
    expect(org?.sameAs).toEqual([SITE_CONFIG.GITHUB_REPO]);
    expect(org?.contactPoint).toMatchObject({
      '@type': 'ContactPoint',
      contactType: 'customer support',
      url: `${SITE_CONFIG.SITE_URL}/contact`,
    });
  });
});
