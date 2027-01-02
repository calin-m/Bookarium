/**
 * @module src/app/(public)/about/page
 * @scope Reader-oriented build-time static About Bookarium page (`/about`, `revalidate = false`) presenting the free public-domain mission, reader features, Project Gutenberg & Wikidata provenance, territorial copyright respect, and MIT open-source transparency.
 * @invariant Compile cleanly as static zero-auth HTML under `src/app/(public)/` (`revalidate = false`), require zero runtime DB/API calls, disclose independent open-source status unaffiliated with PGLAF, and link cleanly to `/copyright`, `/privacy`, `/contact`, and `SITE_CONFIG.GITHUB_REPO`.
 * @rationale Giving readers and AI discovery engines a clear, plain-language overview builds trust without turning `/about` into a developer manual or adding runtime compute cost.
 * @adr ADR-016, ADR-090, ADR-092
 */

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Download,
  ExternalLink,
  Globe,
  Headphones,
  Highlighter,
  Scale,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

export const revalidate = false;

export default function AboutPage() {
  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme">
      <Navbar activeView={null} signInHref={`${ROUTES.HOME}?auth=sign_in`} />

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10 focus:outline-hidden"
      >
        <div className="space-y-4">
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className="inline-flex items-center gap-2 text-xs font-mono text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Catalog</span>
          </Link>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-primary/10 border border-primary/20 text-primary text-xs font-mono">
              <BookOpen className="w-3.5 h-3.5" />
              <span>About Bookarium • Public Domain Library</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-serif font-bold text-foreground tracking-tight">
              About Bookarium
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground font-sans leading-relaxed max-w-prose">
              Bookarium is a free, open-source digital library and reading room designed to make over 78,000 classic public domain books effortless to discover, read, listen to, and carry offline—without paywalls, ads, subscriptions, or mandatory accounts.
            </p>
          </div>
        </div>

        <div className="space-y-6">
          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  1. Mission &amp; Free Reading Promise
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Pure Literature • Zero Paywalls • Zero API Keys</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Centuries of novels, philosophy, poetry, drama, history, and science belong to everyone. Bookarium pairs the depth of the public domain with a calm, modern reading experience across Day, Cozy Coffee Sepia, and Dark themes. You can browse, search across 20 languages, read unabridged books, and download clean copies immediately—no registration or payment required.
            </p>
          </section>

          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-4 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-500/10 text-blue-600 dark:text-blue-400 sepia:text-blue-300 flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  2. What You Can Do on Bookarium
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Built for Everyday Readers &amp; Lifelong Learners</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
              <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-serif font-semibold text-sm">
                  <Headphones className="w-4 h-4 text-primary shrink-0" />
                  <span>Focus Reader &amp; Read-Aloud</span>
                </div>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Read comfortably with adjustable fonts, spacing, page width, brightness, a silk line-level bookmark that survives resizing, and built-in browser Text-to-Speech narration.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-serif font-semibold text-sm">
                  <Download className="w-4 h-4 text-primary shrink-0" />
                  <span>Offline Reading &amp; Clean Exports</span>
                </div>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Save complete books inside your browser for flights and commutes, or export clean Plain Text (.txt), themed Web HTML (.html), and EPUB 3 (.epub) editions for Apple Books, Kobo, or Kindle.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-serif font-semibold text-sm">
                  <Highlighter className="w-4 h-4 text-primary shrink-0" />
                  <span>Notebook, Sync &amp; Co-Reading</span>
                </div>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Highlight passages in 7 colors, write margin notes, organize custom shelves, and optionally sign in to sync across devices or co-read classics with friends using Spoiler Shield.
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border space-y-1.5">
                <div className="flex items-center gap-2 text-foreground font-serif font-semibold text-sm">
                  <Globe className="w-4 h-4 text-primary shrink-0" />
                  <span>Literary Compendium &amp; Editions</span>
                </div>
                <p className="text-xs text-muted-foreground font-sans leading-relaxed">
                  Explore authors, contemporaries, reading lists, eras, timelines, corpus statistics, and multilingual translations inside the interactive{' '}
                  <Link href={ROUTES.COMPENDIUM} prefetch={false} className="text-primary underline-offset-4 hover:underline">
                    Literary Compendium
                  </Link>
                  .
                </p>
              </div>
            </div>
          </section>

          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300 flex items-center justify-center shrink-0">
                <Scale className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  3. Where the Books Come From &amp; Copyright Respect
                </h2>
                <p className="text-xs font-mono text-muted-foreground">Public Archives &amp; Territorial Clearance</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Bookarium&apos;s catalog metadata and literary texts originate from <strong className="text-foreground font-medium">Project Gutenberg</strong>, paired with open bibliographic links from <strong className="text-foreground font-medium">Wikidata</strong> (<code className="font-mono text-xs">CC0 1.0</code>) to connect translated editions of the same work. Bookarium is an independent open-source project and is not affiliated with or endorsed by Project Gutenberg (PGLAF).
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans max-w-prose">
              Because copyright laws vary by country, Bookarium filters every volume against regional public domain rules—including United States (<code className="font-mono text-xs">&lt;= 1930</code>), <code className="font-mono text-xs">Life+70</code>, <code className="font-mono text-xs">Life+80</code>, and <code className="font-mono text-xs">Life+100</code>—withholding protected works locally. Review our{' '}
              <Link href={ROUTES.COPYRIGHT} prefetch={false} className="text-primary underline-offset-4 hover:underline">
                Copyright &amp; Public Domain Governance
              </Link>{' '}
              and{' '}
              <Link href={ROUTES.PRIVACY} prefetch={false} className="text-primary underline-offset-4 hover:underline">
                Privacy &amp; Data Architecture
              </Link>{' '}
              pages for full details.
            </p>
          </section>

          <section className="bg-card border border-border rounded-2xl p-6 sm:p-8 space-y-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 sepia:text-amber-300 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-serif font-semibold text-foreground">
                  4. Open-Source Transparency
                </h2>
                <p className="text-xs font-mono text-muted-foreground">MIT Licensed • Built in the Open</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed font-sans pt-1 max-w-prose">
              Bookarium is published openly under the MIT License so readers, educators, and developers can inspect how books are filtered, stored, and protected. Have a question, suggestion, or copyright inquiry? Visit our{' '}
              <Link href={ROUTES.CONTACT} prefetch={false} className="text-primary underline-offset-4 hover:underline">
                Contact &amp; Inquiries
              </Link>{' '}
              page or explore the source code on{' '}
              <a
                href={SITE_CONFIG.GITHUB_REPO}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary underline-offset-4 hover:underline"
              >
                GitHub <ExternalLink className="w-3 h-3" />
              </a>
              .
            </p>
          </section>
        </div>
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
}
