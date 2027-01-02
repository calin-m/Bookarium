/**
 * @module src/components/presentation/DiscoveryDirectoryShell
 * @scope Reusable Server Component shell for cookie-free `(public)` SEO discovery directories (`/genres`, `/collections`, `/authors`, `/eras`) rendering dual XSS-safe JSON-LD scripts, sticky navigation header, hero section, cross-directory pill links, and footer.
 * @invariant Remain a pure Server Component free of `'use client'`, `cookies()`, and `headers()`, serialize both `collectionJsonLd` and `breadcrumbJsonLd` strictly through `serializeJsonLd`, and exclude `currentRoute` from the `4` sibling discovery directory pills.
 * @rationale Consolidating repeated directory chrome eliminates ~260 lines of boilerplate across the 4 `(public)` directory pages while preserving identical semantic HTML landmarks and 24h Edge ISR caching.
 * @adr ADR-090, ADR-091, ADR-092
 */

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { serializeJsonLd } from '@/lib/csp';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BackToTop } from '@/components/ui/BackToTop';
import { PublicThemeToggleButton } from '@/components/layout/PublicShellClient';
import { Footer } from '@/components/presentation/Footer';

const DIRECTORY_PILL_LINKS = [
  { href: ROUTES.GENRES, label: 'Genres & Languages' },
  { href: ROUTES.COLLECTIONS, label: 'Reading Lists & Categories' },
  { href: ROUTES.AUTHORS, label: 'Classic Authors' },
  { href: ROUTES.ERAS, label: 'Historical Eras' },
  { href: ROUTES.POPULAR, label: 'Most Popular' },
] as const;

export interface DiscoveryDirectoryShellProps {
  currentRoute: string;
  brandLogoIdPrefix: string;
  eyebrow: string;
  title: string;
  description: string;
  collectionJsonLd: object;
  breadcrumbJsonLd: object;
  breadcrumbScriptId: string;
  mainSpacingClass?: string;
  heroSpacingClass?: string;
  children: React.ReactNode;
}

export function DiscoveryDirectoryShell({
  currentRoute,
  brandLogoIdPrefix,
  eyebrow,
  title,
  description,
  collectionJsonLd,
  breadcrumbJsonLd,
  breadcrumbScriptId,
  mainSpacingClass = 'space-y-12',
  heroSpacingClass = 'space-y-3',
  children,
}: DiscoveryDirectoryShellProps) {
  const crossLinks = DIRECTORY_PILL_LINKS.filter((link) => link.href !== currentRoute);

  return (
    <>
      <script type="application/ld+json">{serializeJsonLd(collectionJsonLd)}</script>
      <script type="application/ld+json" id={breadcrumbScriptId}>
        {serializeJsonLd(breadcrumbJsonLd)}
      </script>

      <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
        <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur-md">
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[10025] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:font-mono focus:text-xs focus:font-bold focus:shadow-lg focus:outline-hidden focus:ring-2 focus:ring-ring"
          >
            Skip to main content
          </a>
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-14 py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
            <Link
              href={ROUTES.HOME}
              prefetch={false}
              className="inline-flex items-center gap-2 hover:opacity-90 transition-opacity focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              <BrandLogo idPrefix={brandLogoIdPrefix} className="w-6 h-6" />
              <span className="text-lg font-serif font-bold tracking-tight">
                {SITE_CONFIG.LOGO_TEXT}
              </span>
            </Link>

            <nav
              aria-label="Discovery directory navigation"
              className="flex flex-wrap items-center gap-2.5 sm:gap-4 text-xs font-mono uppercase tracking-wider"
            >
              <Link
                href={ROUTES.HOME}
                prefetch={false}
                className="text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to Catalog</span>
              </Link>
              <Link
                href={ROUTES.COMPENDIUM}
                prefetch={false}
                className="text-foreground hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                Compendium
              </Link>
              <Link
                href={`${ROUTES.HOME}?auth=sign_in`}
                prefetch={false}
                className="text-foreground hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                Sign In
              </Link>
              <PublicThemeToggleButton />
            </nav>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 focus:outline-hidden ${mainSpacingClass}`}
        >
          <section className={`${heroSpacingClass} pb-6 border-b border-border`}>
            <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
              {eyebrow}
            </p>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold tracking-tight text-balance">
              {title}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
              {description}
            </p>
            <nav aria-label="Discovery directories" className="flex flex-wrap gap-2 pt-1">
              {crossLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  prefetch={false}
                  className="px-3 py-1 rounded-full text-xs font-mono border border-border bg-card hover:border-primary/60 hover:text-primary transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </section>

          {children}
        </main>

        <Footer />
        <BackToTop />
      </div>
    </>
  );
}
