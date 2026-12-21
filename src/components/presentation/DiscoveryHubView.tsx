'use client';

import React, { useState } from 'react';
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
import { Footer } from '@/components/presentation/Footer';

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
  pagination,
  verifiedAuthors,
}) => {
  const [failedCoverIds, setFailedCoverIds] = useState<Set<number>>(() => new Set());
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
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className="inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
          >
            <BrandLogo idPrefix="hub-nav" className="w-6 h-6" />
            <span className="text-lg font-serif font-bold tracking-tight">
              {SITE_CONFIG.LOGO_TEXT}
            </span>
          </Link>

          <nav aria-label="Discovery hub navigation" className="flex items-center gap-4 text-xs font-mono uppercase tracking-wider">
            <Link
              href={ROUTES.HOME}
              prefetch={false}
              className="text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Catalog</span>
            </Link>
            <Link
              href={ROUTES.GENRES}
              prefetch={false}
              className="text-foreground hover:text-primary transition-colors"
            >
              Genres & Languages
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="text-xs font-mono text-muted-foreground flex items-center gap-1.5 flex-wrap">
          <Link href={ROUTES.HOME} prefetch={false} className="hover:text-primary transition-colors">
            {SITE_CONFIG.NAME}
          </Link>
          <span aria-hidden="true">/</span>
          <Link href={directoryHref} prefetch={false} className="hover:text-primary transition-colors">
            {directoryLabel}
          </Link>
          <span aria-hidden="true">/</span>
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
              href={ROUTES.GENRES}
              prefetch={false}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-border bg-card text-xs font-mono uppercase tracking-wider hover:border-primary/60 hover:text-primary transition-colors"
            >
              Browse All Genres & Languages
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
                const hideCover = failedCoverIds.has(book.id);

                return (
                  <article
                    key={book.id}
                    className="flex flex-col justify-between rounded-xl border border-border bg-card overflow-hidden shadow-2xs hover:border-primary/50 transition-colors"
                  >
                    <Link
                      href={ROUTES.READ(book.id)}
                      prefetch={false}
                      className="block aspect-[3/4] bg-muted relative overflow-hidden group"
                    >
                      {!hideCover ? (
                        <img
                          src={ROUTES.COVER_ASSET(book.id)}
                          alt={`${book.title} cover`}
                          loading="lazy"
                          onError={() => {
                            setFailedCoverIds((prev) => {
                              const next = new Set(prev);
                              next.add(book.id);
                              return next;
                            });
                          }}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full p-5 flex flex-col justify-center items-center text-center bg-muted/60">
                          <BookOpen className="w-8 h-8 text-primary/60 mb-3" aria-hidden="true" />
                          <span className="font-serif font-bold text-base line-clamp-3">
                            {book.title}
                          </span>
                        </div>
                      )}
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

                      <Link
                        href={ROUTES.READ(book.id)}
                        prefetch={false}
                        className="inline-flex items-center justify-center gap-1.5 w-full px-3 py-2 rounded-lg bg-foreground text-background text-xs font-mono uppercase tracking-wider font-semibold hover:opacity-90 transition-opacity"
                      >
                        <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Read Free Online</span>
                      </Link>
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
    </div>
  );
};
