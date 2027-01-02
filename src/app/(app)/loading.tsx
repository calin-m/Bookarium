/**
 * @module src/app/(app)/loading
 * @scope In-content App Router streaming loading boundary rendering a `150ms`-delayed `.animate-delayed-loading` branded pulse indicator beneath the persistent `<AppShellChromeProvider />` navbar.
 * @invariant Never mount a full-viewport splash screen or cover `<Navbar />` during `(app)` route transitions, and respect `motion-reduce:animate-none`.
 * @rationale Suppresses visual flicker on fast cached RSC navigations while keeping the header underline glide uninterrupted on slow networks.
 * @adr ADR-080, ADR-093
 */

import React from 'react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { SITE_CONFIG } from '@/config/site-config';

export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      role="status"
      aria-label="Loading Bookarium library"
      className="min-h-[60dvh] flex-1 w-full flex flex-col items-center justify-center bg-background text-foreground px-4 select-none animate-delayed-loading motion-reduce:animate-none focus:outline-hidden"
    >
      <div className="flex flex-col items-center text-center space-y-4">
        {/* Animated Brand Emblem */}
        <div className="relative">
          <BrandLogo
            idPrefix="loading"
            className="w-16 h-16 animate-pulse motion-reduce:animate-none"
            testId="loading-brand-emblem"
          />
          <div className="absolute -inset-2 rounded-full bg-primary/15 blur-xl -z-10 animate-pulse motion-reduce:animate-none" />
        </div>

        {/* Wordmark & Status */}
        <div className="space-y-1">
          <h1 className="text-2xl font-serif font-bold tracking-tight text-foreground">
            {SITE_CONFIG.NAME}
          </h1>
          <p className="text-xs font-mono text-muted-foreground">
            Opening universal public domain library...
          </p>
        </div>

        {/* Ambient Loading Indicator */}
        <div className="w-32 h-1 bg-border rounded-full overflow-hidden">
          <div className="w-full h-full bg-primary rounded-full animate-pulse-subtle motion-reduce:animate-none" />
        </div>

        <span className="sr-only">Loading...</span>
      </div>
    </main>
  );
}
