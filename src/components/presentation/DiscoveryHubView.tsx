/**
 * @module src/components/presentation/DiscoveryHubView
 * @scope Pure Server Component rendering zero-JS `(public)` ISR discovery hub listings (genres, collections, authors, eras, popular, languages) with deterministic archival CSS spine/monogram bookplates and direct Compendium Dossier links.
 * @invariant Keep `DiscoveryHubView` strictly free of `'use client'` directives, runtime `/covers/<id>.jpg` `<img>` requests, and interactive state so zero `CatalogBook[]` arrays serialize into RSC flight payloads and zero cover origin transfers occur, while routing verified author links to canonical `/authors/[slug]` hubs, linking header navigation to `/compendium`, and pairing each book card with `/compendium?book=<id>`.
 * @rationale Eliminating client hydration and 24 raw cover fetches per hub page cuts HTML/RSC transfer weight by ~97%, prevents Hobby Origin Transfer & `429` exhaustion, and keeps `(public)` routes strictly nonce-free and cacheable at the Vercel Edge CDN.
 * @adr ADR-016, ADR-090, ADR-091, ADR-092
 */

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Feather,
  Flame,
  Globe,
  Hourglass,
  Layers,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { formatAuthorNames } from '@/lib/utils';
import { resolveBookTags } from '@/lib/book-tags';
import { resolveVerifiedAuthorHub } from '@/lib/seo-hubs';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { BackToTop } from '@/components/ui/BackToTop';
import { PublicThemeToggleButton } from '@/components/layout/PublicShellClient';
import { Footer } from '@/components/presentation/Footer';

const ARCHIVAL_SPINE_PALETTES = [
  'border-l-amber-700 dark:border-l-amber-400 sepia:border-l-amber-300 bg-amber-500/8',
  'border-l-emerald-700 dark:border-l-emerald-400 sepia:border-l-emerald-300 bg-emerald-500/8',
  'border-l-sky-700 dark:border-l-sky-400 sepia:border-l-sky-300 bg-sky-500/8',
  'border-l-rose-700 dark:border-l-rose-400 sepia:border-l-rose-300 bg-rose-500/8',
  'border-l-indigo-700 dark:border-l-indigo-400 sepia:border-l-indigo-300 bg-indigo-500/8',
  'border-l-stone-600 dark:border-l-stone-400 sepia:border-l-stone-300 bg-stone-500/10',
] as const;

function buildBookMonogram(title: string): string {
  const letters = title
    .replace(/^(the|a|an)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .filter((ch) => /[A-Z0-9]/.test(ch));
  if (letters.length === 0) return 'BK';
  return letters.slice(0, 2).join('');
}

function renderHubBookPlate(book: CatalogBook) {
  const palette = ARCHIVAL_SPINE_PALETTES[Math.abs(book.id) % ARCHIVAL_SPINE_PALETTES.length];
  const formatLabel =
    book.content_format === 'epub'
      ? 'EPUB'
      : book.content_format === 'html_zip'
        ? 'HTML'
        : 'TXT';
  const monogram = buildBookMonogram(book.title);
  const reads =
    typeof book.download_count === 'number' && book.download_count > 0
      ? `${book.download_count.toLocaleString('en-US')} reads`
      : null;

  return (
    <div
      className={`border-b border-border/60 border-l-4 px-4 py-3 flex items-center justify-between gap-3 ${palette}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-lg border border-border/80 bg-background/90 flex items-center justify-center font-serif font-bold text-sm tracking-tight text-foreground shrink-0"
        >
          {monogram}
        </span>
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
            <span>#{book.id}</span>
            <span aria-hidden="true">•</span>
            <span className="font-semibold text-foreground/80">{formatLabel}</span>
          </div>
          {reads && (
            <p className="text-[11px] font-mono text-muted-foreground truncate">
              {reads}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export type DiscoveryHubType =
  | 'genre'
  | 'collection'
  | 'author'
  | 'era'
  | 'language'
  | 'popular';

export interface DiscoveryHubPagination {
  currentPage: number;
  maxPage: number;
  hasNextPage: boolean;
  basePath: string;
}

function resolveHubPageHref(basePath: string, targetPage: number): string {
  const normalizedBase = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
  return targetPage <= 1 ? normalizedBase : `${normalizedBase}/page/${targetPage}`;
}

export interface DiscoveryHubSiblingLink {
  href: string;
  label: string;
  isCurrent?: boolean;
}

export interface DiscoveryHubViewProps {
  hubType: DiscoveryHubType;
  eyebrow: string;
  title: string;
  description: string;
  books: CatalogBook[];
  filterCatalogHref: string;
  filterCatalogLabel: string;
  siblingLinks: DiscoveryHubSiblingLink[];
  directoryHref?: string;
  directoryLabel?: string;
  hideDirectoryBreadcrumb?: boolean;
  pagination?: DiscoveryHubPagination;
  verifiedAuthors?: ReadonlyArray<{ slug: string; label?: string }>;
}

export const DiscoveryHubView: React.FC<DiscoveryHubViewProps> = ({
  hubType,
  eyebrow,
  title,
  description,
  books,
  filterCatalogHref,
  filterCatalogLabel,
  siblingLinks,
  directoryHref = ROUTES.GENRES,
  directoryLabel = 'Collections',
  hideDirectoryBreadcrumb = false,
  pagination,
  verifiedAuthors,
}) => {
  const HubIcon =
    hubType === 'language'
      ? Globe
      : hubType === 'author'
      ? Feather
      : hubType === 'era'
      ? Hourglass
      : hubType === 'popular'
      ? Flame
      : hubType === 'collection'
      ? Layers
      : Compass;
  const paginationPages = pagination
    ? Array.from(
        {
          length: Math.min(
            pagination.maxPage,
            Math.max(
              pagination.currentPage + (pagination.hasNextPage ? 1 : 0),
              pagination.currentPage
            )
          ),
        },
        (_, idx) => idx + 1
      )
    : [];

  return (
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
            <BrandLogo idPrefix="hub-nav" className="w-6 h-6" />
            <span className="text-lg font-serif font-bold tracking-tight">
              {SITE_CONFIG.LOGO_TEXT}
            </span>
          </Link>

          <nav aria-label="Discovery hub navigation" className="flex flex-wrap items-center gap-2.5 sm:gap-4 text-xs font-mono uppercase tracking-wider">
            <Link
              href={ROUTES.HOME}
              prefetch={false}
              className="text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Catalog</span>
            </Link>
            <Link
              href={ROUTES.COMPENDIUM}
              prefetch={false}
              className="text-muted-foreground hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              Compendium
            </Link>
            <Link
              href={ROUTES.GENRES}
              prefetch={false}
              className="text-foreground hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              Genres &amp; Languages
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
        className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8 focus:outline-hidden"
      >
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-xs font-mono text-muted-foreground flex items-center gap-1.5 flex-wrap">
          <Link href={ROUTES.HOME} prefetch={false} className="hover:text-primary transition-colors">
            {SITE_CONFIG.NAME}
          </Link>
          <span aria-hidden="true">/</span>
          {!hideDirectoryBreadcrumb && (
            <>
              <Link href={directoryHref} prefetch={false} className="hover:text-primary transition-colors">
                {directoryLabel}
              </Link>
              <span aria-hidden="true">/</span>
            </>
          )}
          <span className="text-foreground font-medium">{title}</span>
        </nav>

        {/* Hero Header */}
        <section className="space-y-4 pb-6 border-b border-border">
          <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
            <HubIcon className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{eyebrow}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold tracking-tight text-balance">
            {title}
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground max-w-3xl leading-relaxed font-sans">
            {description}
          </p>
          <div className="pt-1 flex flex-wrap items-center gap-3">
            <Link
              href={filterCatalogHref}
              prefetch={false}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-foreground text-background text-xs font-mono uppercase tracking-wider font-semibold hover:opacity-90 transition-opacity"
            >
              <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{filterCatalogLabel}</span>
            </Link>
            <Link
              href={directoryHref === ROUTES.POPULAR ? ROUTES.GENRES : directoryHref}
              prefetch={false}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-xs font-mono uppercase tracking-wider hover:border-primary/60 hover:text-primary transition-colors"
            >
              {directoryHref === ROUTES.POPULAR
                ? 'Browse All Genres & Languages'
                : `Browse All ${directoryLabel}`}
            </Link>
          </div>
        </section>

        {/* Related / Sibling Collections */}
        {siblingLinks.length > 0 && (
          <nav aria-label="Related collections" className="flex flex-wrap gap-2">
            {siblingLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={item.isCurrent ? 'page' : undefined}
                className={`px-3 py-1 rounded-full text-xs font-mono border transition-colors ${
                  item.isCurrent
                    ? 'bg-foreground text-background border-foreground font-semibold'
                    : 'bg-card border-border text-muted-foreground hover:border-primary/60 hover:text-primary'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
        )}

        {/* Books Grid */}
        {books.length === 0 ? (
          <section className="rounded-xl border border-border bg-card p-8 text-center space-y-3">
            <h2 className="font-serif text-xl font-bold">
              Explore This Collection in the Full Catalog
            </h2>
            <p className="text-sm text-muted-foreground max-w-xl mx-auto">
              Search and filter all 78,000+ public domain volumes directly inside the interactive Bookarium catalog.
            </p>
            <div className="pt-1">
              <Link
                href={filterCatalogHref}
                prefetch={false}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-mono uppercase tracking-wider font-semibold hover:opacity-90 transition-opacity"
              >
                Open Interactive Catalog Filter
              </Link>
            </div>
          </section>
        ) : (
          <section aria-label={`${title} reading list`}>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {books.map((book) => {
                const authorLabel = formatAuthorNames(book.authors);
                const verifiedAuthorMatch =
                  hubType === 'author'
                    ? null
                    : resolveVerifiedAuthorHub(book.authors, verifiedAuthors);
                const tags = resolveBookTags(book.subjects, book.bookshelves).primaryDesktop;

                return (
                  <article
                    key={book.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-card overflow-hidden shadow-booksaw hover:border-primary/50 hover:shadow-booksaw-hover transition-all"
                  >
                    <Link
                      href={ROUTES.READ(book.id)}
                      prefetch={false}
                      className="block group"
                    >
                      {renderHubBookPlate(book)}
                    </Link>

                    <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                      <div className="space-y-1">
                        <h2 className="font-serif font-bold text-base leading-snug line-clamp-2">
                          <Link
                            href={ROUTES.READ(book.id)}
                            prefetch={false}
                            className="hover:text-primary transition-colors"
                          >
                            {book.title}
                          </Link>
                        </h2>
                        <p className="text-xs text-muted-foreground font-sans truncate">
                          by{' '}
                          {verifiedAuthorMatch ? (
                            <Link
                              href={ROUTES.AUTHOR(verifiedAuthorMatch.slug)}
                              prefetch={false}
                              className="hover:text-primary underline-offset-4 hover:underline transition-colors"
                            >
                              {verifiedAuthorMatch.name}
                            </Link>
                          ) : (
                            authorLabel
                          )}
                        </p>
                        {tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {tags.map((tag) => (
                              <span
                                key={tag}
                                className="px-2 py-0.5 rounded text-[10px] font-mono bg-muted text-muted-foreground"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Link
                          href={ROUTES.READ(book.id)}
                          prefetch={false}
                          className="inline-flex items-center justify-center gap-1.5 flex-1 px-3 py-2 rounded-lg bg-foreground text-background text-xs font-mono uppercase tracking-wider font-semibold hover:opacity-90 transition-opacity"
                        >
                          <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Read Free Online</span>
                        </Link>
                        <Link
                          href={ROUTES.COMPENDIUM_BOOK(book.id)}
                          prefetch={false}
                          aria-label={`Inspect bibliographic dossier for ${book.title}`}
                          className="inline-flex items-center justify-center px-3 py-2 rounded-lg border border-border bg-background text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary hover:border-primary/60 transition-colors shrink-0"
                        >
                          Dossier
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {pagination && (pagination.currentPage > 1 || pagination.hasNextPage) && (
              <nav
                aria-label="Pagination"
                className="flex items-center justify-center flex-wrap gap-2 pt-8"
              >
                {pagination.currentPage > 1 && (
                  <Link
                    href={resolveHubPageHref(pagination.basePath, pagination.currentPage - 1)}
                    prefetch={false}
                    rel="prev"
                    className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-mono hover:border-primary/60 hover:text-primary transition-colors"
                  >
                    Previous
                  </Link>
                )}
                {paginationPages.map((pageNum) => (
                  <Link
                    key={pageNum}
                    href={resolveHubPageHref(pagination.basePath, pageNum)}
                    prefetch={false}
                    aria-current={pageNum === pagination.currentPage ? 'page' : undefined}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono transition-colors ${
                      pageNum === pagination.currentPage
                        ? 'bg-foreground text-background border-foreground font-semibold'
                        : 'bg-card border-border text-muted-foreground hover:border-primary/60 hover:text-primary'
                    }`}
                  >
                    {pageNum}
                  </Link>
                ))}
                {pagination.hasNextPage && pagination.currentPage < pagination.maxPage && (
                  <Link
                    href={resolveHubPageHref(pagination.basePath, pagination.currentPage + 1)}
                    prefetch={false}
                    rel="next"
                    className="px-3 py-1.5 rounded-lg border border-border bg-card text-xs font-mono hover:border-primary/60 hover:text-primary transition-colors"
                  >
                    Next
                  </Link>
                )}
              </nav>
            )}
          </section>
        )}
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
};
