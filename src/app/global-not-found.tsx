/**
 * @module src/app/global-not-found
 * @scope Next.js 16 top-level document 404 boundary (`experimental.globalNotFound`) rendered for totally unmatched URLs when Bookarium uses dual `(app)` and `(public)` root layouts.
 * @invariant Render its own complete `<html>` / `<body>` document importing `./globals.css`, executing the deterministic SHA-256-hashed `PUBLIC_PREPAINT_THEME_SCRIPT` pre-paint (zero FOUC), and loading the same font variables (`Playfair_Display`, `Inter`, `JetBrains_Mono`), exposing accessible `404` status copy and safe catalog recovery links without requiring request cookies, headers, or `Providers`.
 * @rationale Splitting the former top-level root layout into `(app)` dynamic nonce-CSP and `(public)` ISR root layouts removes the single root layout, so `global-not-found.tsx` guarantees unmatched paths still receive Bookarium's styled 404 document.
 * @adr ADR-016, ADR-092
 */

import React from 'react';
import type { Metadata } from 'next';
import { Playfair_Display, Inter, JetBrains_Mono } from 'next/font/google';
import { Compass, BookOpen, Library } from 'lucide-react';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { PUBLIC_PREPAINT_THEME_SCRIPT } from '@/lib/csp';
import './globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: `404 — Volume Not Found | ${SITE_CONFIG.NAME}`,
  description: 'The volume or section you requested could not be found in Bookarium.',
  robots: { index: false, follow: false },
};

export default function GlobalNotFound() {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${playfair.variable} ${inter.variable} ${jetbrainsMono.variable}`.trim()}
    >
      <head>
        <script>{PUBLIC_PREPAINT_THEME_SCRIPT}</script>
      </head>
      <body className="min-h-dvh flex items-center justify-center p-6 bg-background text-foreground antialiased font-sans">
        <main className="relative overflow-hidden max-w-lg w-full bg-card border border-border rounded-3xl p-8 sm:p-10 text-center space-y-6 shadow-booksaw">
          <div className="w-16 h-16 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
            <Compass className="w-8 h-8" aria-hidden="true" />
          </div>

          <div className="space-y-3">
            <p className="text-xs font-mono uppercase tracking-widest text-primary font-semibold">
              Error 404 &bull; Volume Not Found
            </p>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground">
              Lost in the Stacks
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              The volume or manuscript you seek may have been moved, retired, or has not yet entered our public domain sanctuary.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <a
              href={ROUTES.CATALOG}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground px-5 py-2.5 text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
              Explore Public Catalog
            </a>
            <a
              href={ROUTES.BOOKSHELF}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-background text-foreground px-5 py-2.5 text-sm font-medium hover:border-primary/60 transition-colors"
            >
              <Library className="w-4 h-4" aria-hidden="true" />
              My Bookshelf
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
