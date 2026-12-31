'use client';

/**
 * @module src/components/compendium/CompendiumCollectionView
 * @scope Inline Reading List / Archive Category detail view (`data-testid="compendium-collection-view"`) for `/compendium?collection=<slug>` combining taxonomy metadata, public SEO hub link, sibling collection pills, `Volumes` / lazy `Statistics` sub-tabs (`next/dynamic` `CompendiumCollectionStats` + `useCollectionStats`), sort controls, and text-only edition tiles routing into `<CompendiumBookDossier />`.
 * @invariant Reset `collectionSubTab` back to `'volumes'` during render whenever `selectedCollectionParam` changes (zero `setState`-in-`useEffect`), keep all sibling switching strictly in-SPA via `onOpenCollection`, route canonical SEO links through `ROUTES.COLLECTION(slug)` with `prefetch={false}`, treat `isPlaceholderBooks` as loading on `Volumes` while unblocking `Statistics` immediately when `collectionStatsQuery.data?.stats` is already cached, gate `useCollectionStats` strictly to when the `Statistics` tab is active and online, display explicit capped-48 disclosure when `book_count > books.length && books.length >= 48`, render zero runtime book covers, and show clear empty/unknown-collection and offline states.
 * @rationale Providing an inline `?collection=` view with lazy full-corpus statistics keeps Reading List and Category exploration inside the persistent `/compendium` app shell with live visitor copyright filtering and React Query caching while preserving canonical `(public)` `/collections/[slug]` pages for search engines.
 * @adr ADR-080, ADR-090, ADR-093
 */

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { BarChart3, BookOpen, Layers, ListChecks } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';
import { ROUTES } from '@/config/routes';
import { selectHubSiblingEntries } from '@/lib/seo-hubs';
import { useCollectionStats } from '@/hooks/queries/useCatalogTaxonomies';
import {
  CollectionSortDropdown,
  type SortOption,
} from '@/components/presentation/CollectionSortDropdown';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { Skeleton } from '@/components/ui/Skeleton';
import { formatAuthorNames } from '@/lib/utils';

const CompendiumCollectionStats = dynamic(
  () =>
    import('@/components/compendium/CompendiumCollectionStats').then(
      (mod) => mod.CompendiumCollectionStats
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm font-mono text-muted-foreground">
        Loading collection statistics…
      </div>
    ),
  }
);

type CollectionSubTab = 'volumes' | 'statistics';

const COLLECTION_SORT_OPTIONS: SortOption[] = [
  { value: 'popular', label: 'Most Popular' },
  { value: 'descending', label: 'Newest Added' },
  { value: 'ascending', label: 'Oldest Archive ID' },
];

export interface CompendiumCollectionViewProps {
  selectedCollectionParam: string;
  selectedCollectionTaxonomy: CatalogTaxonomyItem | null;
  siblingCollections: readonly CatalogTaxonomyItem[];
  allAuthors?: readonly CatalogTaxonomyItem[];
  country: string;
  isNetworkOffline: boolean;
  collectionSort: 'popular' | 'descending' | 'ascending';
  onCollectionSortChange: (sort: 'popular' | 'descending' | 'ascending') => void;
  books: readonly CatalogBook[];
  isLoadingBooks: boolean;
  isPlaceholderBooks: boolean;
  isBooksError: boolean;
  onOpenCollection: (slug: string) => void;
  onOpenAuthor?: (authorName: string) => void;
  onOpenBookDossier: (book: CatalogBook) => void;
  onOpenBookById?: (bookId: number) => void;
}

export const CompendiumCollectionView: React.FC<CompendiumCollectionViewProps> = ({
  selectedCollectionParam,
  selectedCollectionTaxonomy,
  siblingCollections,
  allAuthors = [],
  country,
  isNetworkOffline,
  collectionSort,
  onCollectionSortChange,
  books,
  isLoadingBooks,
  isPlaceholderBooks,
  isBooksError,
  onOpenCollection,
  onOpenAuthor,
  onOpenBookDossier,
  onOpenBookById,
}) => {
  const [collectionSubTab, setCollectionSubTab] = useState<CollectionSubTab>('volumes');
  const [prevCollectionForSubTab, setPrevCollectionForSubTab] = useState<string>(
    selectedCollectionParam
  );

  if (selectedCollectionParam !== prevCollectionForSubTab) {
    setPrevCollectionForSubTab(selectedCollectionParam);
    setCollectionSubTab('volumes');
  }

  const collectionKind =
    selectedCollectionTaxonomy?.kind === 'reading_list'
      ? 'reading_list'
      : selectedCollectionTaxonomy?.kind === 'category'
        ? 'category'
        : null;

  const collectionStatsQuery = useCollectionStats(
    collectionKind,
    selectedCollectionTaxonomy?.slug,
    {
      enabled:
        collectionSubTab === 'statistics' &&
        Boolean(collectionKind && selectedCollectionTaxonomy?.slug) &&
        !isNetworkOffline,
    }
  );
  const displayName = selectedCollectionTaxonomy?.label || selectedCollectionParam;
  const kindLabel =
    selectedCollectionTaxonomy?.kind === 'reading_list'
      ? 'Curated Reading List'
      : 'Archive Category';
  const KindIcon =
    selectedCollectionTaxonomy?.kind === 'reading_list' ? ListChecks : Layers;
  const siblings = selectedCollectionTaxonomy
    ? selectHubSiblingEntries(siblingCollections, selectedCollectionTaxonomy.slug, 8)
    : [];

  const renderBookTile = (book: CatalogBook) => (
    <button
      key={book.id}
      type="button"
      data-testid={`compendium-collection-book-${book.id}`}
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
    <div className="space-y-8 pb-20" data-testid="compendium-collection-view">
      {/* Collection Metadata + Sibling Collections */}
      <section className="rounded-2xl border border-border bg-card shadow-booksaw p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
                <KindIcon className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                {kindLabel}
              </span>
              {selectedCollectionTaxonomy && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-primary/10 text-primary font-semibold">
                  {selectedCollectionTaxonomy.book_count.toLocaleString('en-US')} indexed{' '}
                  {selectedCollectionTaxonomy.book_count === 1 ? 'volume' : 'volumes'}
                </span>
              )}
            </div>
            {selectedCollectionTaxonomy && (
              <Link
                href={ROUTES.COLLECTION(selectedCollectionTaxonomy.slug)}
                prefetch={false}
                className="text-xs font-mono text-primary hover:underline underline-offset-4 inline-flex items-center gap-1"
              >
                Public Collection Page →
              </Link>
            )}
          </div>
        </div>

        {siblings.length > 1 && (
          <div className="space-y-2 pt-3 border-t border-border">
            <p className="text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
              Related {selectedCollectionTaxonomy?.kind === 'reading_list' ? 'Reading Lists' : 'Categories'}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {siblings.map((peer) => {
                const isCurrent = peer.slug === selectedCollectionTaxonomy?.slug;
                return (
                  <button
                    key={peer.slug}
                    type="button"
                    aria-pressed={isCurrent}
                    onClick={() => onOpenCollection(peer.slug)}
                    className={`px-2.5 py-1 rounded-full border text-xs font-sans transition-colors cursor-pointer ${
                      isCurrent
                        ? 'border-primary bg-primary text-primary-foreground font-semibold'
                        : 'border-border bg-background hover:border-primary/50 hover:text-primary'
                    }`}
                  >
                    {peer.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Collection View Sub-Tabs: Volumes (default) | Statistics */}
      {selectedCollectionTaxonomy && (
        <EditorialUnderlineTabs<CollectionSubTab>
          variant="underline"
          ariaLabel="Collection view sections"
          navRole={null}
          buttonRole={null}
          selectionAttr="aria-pressed"
          compactPadding
          activeTab={collectionSubTab}
          onSelectTab={setCollectionSubTab}
          tabs={[
            {
              id: 'volumes',
              label: 'Volumes',
              testId: 'compendium-collection-tab-volumes',
              icon: <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
            },
            {
              id: 'statistics',
              label: 'Statistics',
              testId: 'compendium-collection-tab-statistics',
              icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
            },
          ]}
        />
      )}

      {/* Collection Volumes / Statistics */}
      {!selectedCollectionTaxonomy ? (
        <div
          role="status"
          data-testid="compendium-collection-empty"
          className="rounded-xl border border-border bg-card p-8 text-center space-y-2"
        >
          <p className="text-sm font-serif text-foreground">
            Collection “{selectedCollectionParam}” was not found in the indexed directory.
          </p>
          <p className="text-xs font-mono text-muted-foreground">
            Try returning to the directory to browse available reading lists and categories.
          </p>
        </div>
      ) : collectionSubTab === 'statistics' && collectionStatsQuery.data?.stats ? (
        <CompendiumCollectionStats
          collectionDisplayName={displayName}
          country={country}
          books={books}
          collectionTaxonomy={selectedCollectionTaxonomy}
          siblingCollections={siblingCollections}
          allAuthors={allAuthors}
          fullStats={collectionStatsQuery.data.stats}
          isLoadingFullStats={collectionStatsQuery.isFetching}
          onSelectBook={onOpenBookDossier}
          onSelectBookId={onOpenBookById}
          onSelectAuthor={onOpenAuthor}
        />
      ) : isLoadingBooks || isPlaceholderBooks ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">Loading volumes for {displayName}…</span>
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
      ) : isBooksError ? (
        <div className="py-12 text-center text-sm font-mono text-destructive">
          Unable to load collection volumes right now. Please try again.
        </div>
      ) : collectionSubTab === 'statistics' ? (
        <CompendiumCollectionStats
          collectionDisplayName={displayName}
          country={country}
          books={books}
          collectionTaxonomy={selectedCollectionTaxonomy}
          siblingCollections={siblingCollections}
          allAuthors={allAuthors}
          fullStats={collectionStatsQuery.data?.stats ?? null}
          isLoadingFullStats={collectionStatsQuery.isFetching}
          onSelectBook={onOpenBookDossier}
          onSelectBookId={onOpenBookById}
          onSelectAuthor={onOpenAuthor}
        />
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-xl font-serif font-bold flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-primary" aria-hidden="true" />
                Volumes in {displayName} ({books.length})
              </h2>
              {selectedCollectionTaxonomy.book_count > books.length && books.length >= 48 && (
                <p
                  data-testid="compendium-collection-capped-notice"
                  className="text-[11px] font-mono text-muted-foreground"
                >
                  Showing top 48 of{' '}
                  {selectedCollectionTaxonomy.book_count.toLocaleString('en-US')} indexed volumes —
                  open in Catalog to browse all.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <CollectionSortDropdown
                value={collectionSort}
                onChange={(val) =>
                  onCollectionSortChange(val as 'popular' | 'descending' | 'ascending')
                }
                options={COLLECTION_SORT_OPTIONS}
                ariaLabel="Sort collection volumes"
                dataTestId="compendium-collection-sort-dropdown"
                selectTestId="compendium-collection-sort-select"
              />
              <Link
                href={`/?bookshelf=${encodeURIComponent(selectedCollectionTaxonomy.raw_value)}`}
                prefetch={false}
                className="text-xs font-mono text-primary hover:underline underline-offset-4 whitespace-nowrap"
              >
                Open in Catalog →
              </Link>
            </div>
          </div>

          {isNetworkOffline && books.length === 0 ? (
            <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-card p-6">
              Connect to the internet to browse live volumes in {displayName}.
            </p>
          ) : books.length === 0 ? (
            <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-card p-6">
              No volumes in {displayName} were cleared for {country} in this batch.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {books.map(renderBookTile)}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
