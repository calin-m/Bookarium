'use client';

/**
 * @module src/components/compendium/CompendiumAuthorBibliographyView
 * @scope Author bibliography detail view (`data-testid="compendium-author-view"`) for `/compendium?author=<Name>` combining contributor metadata, overlapping-lifespan contemporaries, `Bibliography` / lazy `Statistics` sub-tabs (`next/dynamic` `CompendiumAuthorStats` + `useAuthorStats`), and Works vs. Related edition grids.
 * @invariant Reset `authorSubTab` back to `'bibliography'` during render whenever `selectedAuthorParam` changes (zero `setState`-in-`useEffect`), treat `isPlaceholderAuthorBooks` as loading on `Bibliography` so author switches never flash stale results while unblocking `Statistics` immediately when `authorStatsQuery.data?.stats` is already cached, gate `useAuthorStats` strictly to when the `Statistics` tab is active and online, thread `allCollections`/`onOpenCollection` for clickable `Archive Shelves`, and construct every author/catalog link via `ROUTES.*` or `encodeURIComponent`.
 * @rationale Moving the author profile, sub-tabs, and bibliography grids out of `CompendiumClient` isolates lazy statistics hydration and keeps the root atlas coordinator concise.
 * @adr ADR-080, ADR-090, ADR-093
 */

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { BarChart3, BookOpen, Sparkles } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';
import { ROUTES } from '@/config/routes';
import { formatAuthorLifespan } from '@/lib/book-metadata';
import { formatAuthorDisplayName } from '@/lib/seo-hubs';
import { useAuthorStats } from '@/hooks/queries/useCatalogTaxonomies';
import {
  CollectionSortDropdown,
  type SortOption,
} from '@/components/presentation/CollectionSortDropdown';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatAuthorNames } from '@/lib/utils';

const CompendiumAuthorStats = dynamic(
  () =>
    import('@/components/compendium/CompendiumAuthorStats').then(
      (mod) => mod.CompendiumAuthorStats
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm font-mono text-muted-foreground">
        Loading author statistics…
      </div>
    ),
  }
);

type AuthorSubTab = 'bibliography' | 'statistics';

const BIB_SORT_OPTIONS: SortOption[] = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'descending', label: 'Newest Added' },
  { value: 'ascending', label: 'Oldest Archive ID' },
];

export interface CompendiumAuthorBibliographyViewProps {
  selectedAuthorParam: string;
  selectedAuthorDisplayName: string;
  selectedAuthorTaxonomy: CatalogTaxonomyItem | null;
  allAuthors: readonly CatalogTaxonomyItem[];
  allCollections?: readonly CatalogTaxonomyItem[];
  contemporaries: readonly CatalogTaxonomyItem[];
  country: string;
  isNetworkOffline: boolean;
  bibSort: 'popular' | 'descending' | 'ascending';
  onBibSortChange: (sort: 'popular' | 'descending' | 'ascending') => void;
  bibliography: {
    worksByAuthor: CatalogBook[];
    relatedWorks: CatalogBook[];
  };
  isLoadingAuthorBooks: boolean;
  isPlaceholderAuthorBooks: boolean;
  isAuthorBooksError: boolean;
  onOpenAuthor: (authorName: string) => void;
  onOpenCollection?: (slug: string) => void;
  onOpenBookDossier: (book: CatalogBook) => void;
  onOpenBookById: (bookId: number) => void;
}

export const CompendiumAuthorBibliographyView: React.FC<
  CompendiumAuthorBibliographyViewProps
> = ({
  selectedAuthorParam,
  selectedAuthorDisplayName,
  selectedAuthorTaxonomy,
  allAuthors,
  allCollections = [],
  contemporaries,
  country,
  isNetworkOffline,
  bibSort,
  onBibSortChange,
  bibliography,
  isLoadingAuthorBooks,
  isPlaceholderAuthorBooks,
  isAuthorBooksError,
  onOpenAuthor,
  onOpenCollection,
  onOpenBookDossier,
  onOpenBookById,
}) => {
  const [authorSubTab, setAuthorSubTab] = useState<AuthorSubTab>('bibliography');
  const [prevAuthorForSubTab, setPrevAuthorForSubTab] = useState<string>(selectedAuthorParam);

  if (selectedAuthorParam !== prevAuthorForSubTab) {
    setPrevAuthorForSubTab(selectedAuthorParam);
    setAuthorSubTab('bibliography');
  }

  const authorStatsQuery = useAuthorStats(selectedAuthorTaxonomy?.slug, {
    enabled:
      authorSubTab === 'statistics' &&
      Boolean(selectedAuthorTaxonomy?.slug) &&
      !isNetworkOffline,
  });

  const renderBookTile = (book: CatalogBook) => (
    <button
      key={book.id}
      type="button"
      data-testid={`compendium-book-item-${book.id}`}
      onClick={() => onOpenBookDossier(book)}
      className="text-left p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-booksaw-hover transition-all flex flex-col justify-between gap-3 cursor-pointer"
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono uppercase text-muted-foreground">
          <span>#{book.id}</span>
          <span>
            {book.content_format === 'epub'
              ? 'EPUB'
              : book.content_format === 'html_zip'
                ? 'HTML'
                : 'TXT'}
          </span>
        </div>
        <h3 className="font-serif font-bold text-base leading-snug text-foreground line-clamp-2">
          {book.title}
        </h3>
        <p className="text-xs font-sans text-muted-foreground truncate">
          {formatAuthorNames(book.authors) || 'Anonymous'}
        </p>
      </div>
      <div className="flex items-center justify-between text-[11px] font-mono text-primary">
        <span>Inspect Edition</span>
        {typeof book.download_count === 'number' && book.download_count > 0 && (
          <span className="text-muted-foreground">
            {book.download_count.toLocaleString('en-US')} reads
          </span>
        )}
      </div>
    </button>
  );

  return (
    <div className="space-y-8 pb-20" data-testid="compendium-author-view">
      {/* Author Metadata + Contemporaries */}
      <section className="rounded-2xl border border-border bg-card shadow-booksaw p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                {formatAuthorLifespan(
                  selectedAuthorTaxonomy?.birth_year,
                  selectedAuthorTaxonomy?.death_year
                ) || 'Archive Contributor'}
              </span>
              {selectedAuthorTaxonomy && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-primary/10 text-primary font-semibold">
                  {selectedAuthorTaxonomy.book_count.toLocaleString('en-US')} indexed{' '}
                  {selectedAuthorTaxonomy.book_count === 1 ? 'volume' : 'volumes'}
                </span>
              )}
            </div>
            {selectedAuthorTaxonomy && (
              <Link
                href={ROUTES.AUTHOR(selectedAuthorTaxonomy.slug)}
                prefetch={false}
                className="text-xs font-mono text-primary hover:underline underline-offset-4 inline-flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                Public Author Page →
              </Link>
            )}
          </div>
        </div>

        {contemporaries.length > 0 && (
          <div className="space-y-2 pt-3 border-t border-border">
            <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
              Literary Contemporaries (Overlapping Lifespans)
            </p>
            <div className="flex flex-wrap gap-1.5">
              {contemporaries.map((peer) => {
                const peerDisplay = formatAuthorDisplayName(peer.label) || peer.label;
                const peerYears = formatAuthorLifespan(peer.birth_year, peer.death_year);
                return (
                  <button
                    key={peer.slug}
                    type="button"
                    onClick={() => onOpenAuthor(peer.raw_value || peerDisplay)}
                    className="px-2.5 py-1 rounded-full border border-border bg-background hover:border-primary/50 hover:text-primary text-xs font-sans transition-colors cursor-pointer"
                  >
                    {peerDisplay}
                    {peerYears ? (
                      <span className="text-muted-foreground ml-1">({peerYears})</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Author View Sub-Tabs: Bibliography (default) | Statistics */}
      <EditorialUnderlineTabs<AuthorSubTab>
        variant="underline"
        ariaLabel="Author view sections"
        navRole={null}
        buttonRole={null}
        selectionAttr="aria-pressed"
        compactPadding
        activeTab={authorSubTab}
        onSelectTab={setAuthorSubTab}
        tabs={[
          {
            id: 'bibliography',
            label: 'Bibliography',
            testId: 'compendium-author-tab-bibliography',
            icon: <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          },
          {
            id: 'statistics',
            label: 'Statistics',
            testId: 'compendium-author-tab-statistics',
            icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          },
        ]}
      />

      {/* Works by Author / Statistics */}
      {authorSubTab === 'statistics' && authorStatsQuery.data?.stats ? (
        <CompendiumAuthorStats
          authorDisplayName={selectedAuthorDisplayName}
          country={country}
          worksByAuthor={bibliography.worksByAuthor}
          relatedWorksCount={bibliography.relatedWorks.length}
          authorTaxonomy={selectedAuthorTaxonomy}
          allAuthors={allAuthors}
          allCollections={allCollections}
          contemporaries={contemporaries}
          fullStats={authorStatsQuery.data.stats}
          isLoadingFullStats={authorStatsQuery.isFetching}
          onSelectBook={onOpenBookDossier}
          onSelectBookId={onOpenBookById}
          onSelectAuthor={onOpenAuthor}
          onSelectCollection={onOpenCollection}
        />
      ) : isLoadingAuthorBooks || isPlaceholderAuthorBooks ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading works for {selectedAuthorDisplayName}…</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {Array.from({ length: 8 }, (_, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl border border-border bg-card shadow-booksaw space-y-3"
              >
                <div className="flex justify-between">
                  <Skeleton className="h-3 w-10" />
                  <Skeleton className="h-3 w-12" />
                </div>
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-24 mt-2" />
              </div>
            ))}
          </div>
        </div>
      ) : isAuthorBooksError ? (
        <div className="py-12 text-center text-sm font-mono text-destructive">
          Unable to load works right now. Please try again.
        </div>
      ) : authorSubTab === 'statistics' ? (
        <CompendiumAuthorStats
          authorDisplayName={selectedAuthorDisplayName}
          country={country}
          worksByAuthor={bibliography.worksByAuthor}
          relatedWorksCount={bibliography.relatedWorks.length}
          authorTaxonomy={selectedAuthorTaxonomy}
          allAuthors={allAuthors}
          allCollections={allCollections}
          contemporaries={contemporaries}
          fullStats={authorStatsQuery.data?.stats ?? null}
          isLoadingFullStats={authorStatsQuery.isFetching}
          onSelectBook={onOpenBookDossier}
          onSelectBookId={onOpenBookById}
          onSelectAuthor={onOpenAuthor}
          onSelectCollection={onOpenCollection}
        />
      ) : (
        <>
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-xl font-serif font-bold flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-primary" />
                  Works by {selectedAuthorDisplayName} ({bibliography.worksByAuthor.length})
                </h2>
                {selectedAuthorTaxonomy &&
                  selectedAuthorTaxonomy.book_count > bibliography.worksByAuthor.length &&
                  bibliography.worksByAuthor.length >= 48 && (
                    <p
                      data-testid="compendium-author-capped-notice"
                      className="text-[11px] font-mono text-muted-foreground"
                    >
                      Showing top 48 of{' '}
                      {selectedAuthorTaxonomy.book_count.toLocaleString('en-US')} indexed volumes —
                      open in Catalog to browse all.
                    </p>
                  )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <CollectionSortDropdown
                  value={bibSort}
                  onChange={(val) =>
                    onBibSortChange(val as 'popular' | 'descending' | 'ascending')
                  }
                  options={BIB_SORT_OPTIONS}
                  ariaLabel="Sort author bibliography"
                  dataTestId="compendium-bib-sort-dropdown"
                  selectTestId="compendium-bib-sort-select"
                />
                <Link
                  href={`/?search=${encodeURIComponent(selectedAuthorDisplayName)}`}
                  prefetch={false}
                  className="text-xs font-mono text-primary hover:underline underline-offset-4 whitespace-nowrap"
                >
                  Open in Catalog →
                </Link>
              </div>
            </div>

            {bibliography.worksByAuthor.length === 0 ? (
              <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-card p-6">
                No exact author matches were cleared for {country} in this search batch.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {bibliography.worksByAuthor.map(renderBookTile)}
              </div>
            )}
          </section>

          {bibliography.relatedWorks.length > 0 && (
            <section className="space-y-4 pt-4 border-t border-border">
              <h2 className="text-lg font-serif font-bold text-muted-foreground">
                Mentioned & Related Works ({bibliography.relatedWorks.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {bibliography.relatedWorks.map(renderBookTile)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
