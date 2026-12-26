'use client';

/**
 * @module src/components/compendium/CompendiumArchivePanels
 * @scope Directory grids (`CompendiumAuthorsGridPanel`, shared `CompendiumTaxonomyGridPanel`, `CompendiumHubDirectoryGrid`), archive timeline view (`CompendiumTimelinePanel`), and dual-mode footer (`CompendiumPaginationFooter`) for `/compendium`, supporting default pagination (`12/24/48` with `Prev`, numeric page jump, and `Next`) plus optional progressive `Load More` browsing.
 * @invariant Keep all directory grids and `CompendiumTimelinePanel` 100% in-memory over provided items/buckets, construct every hub route via `ROUTES.*`, and synchronize the editable page-jump input during render without `setState`-in-`useEffect`.
 * @rationale Consolidating the directory grids and one shared pagination/load-more footer inside `CompendiumArchivePanels` deduplicates identical `reading_lists`/`categories` markup and trims ~170 lines from `CompendiumClient`.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { ERA_HUBS, formatAuthorDisplayName } from '@/lib/seo-hubs';
import type { CatalogTaxonomyItem } from '@/types/catalog.types';
import type { CompendiumTimelineBucket } from '@/lib/compendium-utils';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Button } from '@/components/ui/Button';
import { formatAuthorLifespan } from '@/lib/book-metadata';
import type {
  CompendiumBrowseMode,
  CompendiumPageSize,
} from '@/components/compendium/CompendiumFilterDrawer';

function sliceCompendiumItems<T>(
  items: readonly T[],
  browseMode: CompendiumBrowseMode,
  currentPage: number,
  pageSize: CompendiumPageSize,
  visibleCount: number
) {
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.max(1, Math.min(currentPage, totalPages));
  if (browseMode === 'pagination') {
    const start = (safePage - 1) * pageSize;
    return { items: items.slice(start, start + pageSize), safePage };
  }
  return { items: items.slice(0, visibleCount), safePage };
}

const PAGE_SIZE_OPTIONS: readonly CompendiumPageSize[] = [12, 24, 48];

function formatLifespanBadge(birthYear?: number | null, deathYear?: number | null): string {
  return (
    formatAuthorLifespan(birthYear, deathYear, {
      formatBce: true,
      fallback: 'Dates unknown',
    }) ?? 'Dates unknown'
  );
}

export interface CompendiumPaginationFooterProps {
  totalItems: number;
  browseMode: CompendiumBrowseMode;
  currentPage: number;
  pageSize: CompendiumPageSize;
  visibleCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: CompendiumPageSize) => void;
  onBrowseModeChange: (mode: CompendiumBrowseMode) => void;
  onShowMore: () => void;
}

export const CompendiumPaginationFooter: React.FC<CompendiumPaginationFooterProps> = ({
  totalItems,
  browseMode,
  currentPage,
  pageSize,
  visibleCount,
  onPageChange,
  onPageSizeChange,
  onBrowseModeChange,
  onShowMore,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.max(1, Math.min(currentPage, totalPages));
  const [isFocused, setIsFocused] = useState(false);
  const [prevPage, setPrevPage] = useState(safePage);
  const [jumpInput, setJumpInput] = useState(String(safePage));

  if (safePage !== prevPage) {
    setPrevPage(safePage);
    if (!isFocused) {
      setJumpInput(String(safePage));
    }
  }

  if (totalItems === 0) return null;

  const startItem = browseMode === 'pagination' ? (safePage - 1) * pageSize + 1 : 1;
  const endItem =
    browseMode === 'pagination'
      ? Math.min(totalItems, safePage * pageSize)
      : Math.min(totalItems, visibleCount);
  const remaining = Math.max(0, totalItems - endItem);

  const commitJump = (raw: string) => {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      const clamped = Math.min(totalPages, parsed);
      onPageChange(clamped);
      setJumpInput(String(clamped));
    } else {
      setJumpInput(String(safePage));
    }
  };

  return (
    <div
      data-testid="compendium-pagination-footer"
      className="pt-4 border-t border-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-muted-foreground">
        <span>
          Showing {startItem.toLocaleString('en-US')}–{endItem.toLocaleString('en-US')} of{' '}
          {totalItems.toLocaleString('en-US')}
        </span>

        <SegmentedControl<CompendiumBrowseMode>
          ariaLabel="Directory browsing mode"
          value={browseMode}
          onChange={onBrowseModeChange}
          className="inline-flex items-center bg-muted p-0.5 rounded-md border border-border"
          optionClassName="px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-all cursor-pointer"
          activeClassName="bg-card text-primary shadow-xs"
          inactiveClassName="text-muted-foreground hover:text-foreground"
          options={[
            { value: 'pagination', label: 'Pages', testId: 'compendium-mode-pages-btn' },
            { value: 'load_more', label: 'Load More', testId: 'compendium-mode-load-more-btn' },
          ]}
        />

        <SegmentedControl<CompendiumPageSize>
          ariaLabel="Items per page"
          value={pageSize}
          onChange={onPageSizeChange}
          className="inline-flex items-center bg-muted p-0.5 rounded-md border border-border"
          optionClassName="px-2 py-0.5 rounded text-[11px] font-mono font-bold transition-all cursor-pointer"
          activeClassName="bg-card text-primary shadow-xs"
          inactiveClassName="text-muted-foreground hover:text-foreground"
          options={PAGE_SIZE_OPTIONS.map((size) => ({
            value: size,
            label: String(size),
            testId: `compendium-page-size-${size}`,
          }))}
        />
      </div>

      {browseMode === 'pagination' ? (
        <div className="flex items-center gap-1.5" aria-label="Compendium pagination">
          <Button
            variant="outline"
            size="sm"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            data-testid="compendium-prev-page-btn"
            className="h-8 px-2.5 text-xs font-mono"
            aria-label="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </Button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitJump(jumpInput);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-mono text-muted-foreground"
          >
            <input
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value.replace(/\D/g, ''))}
              onFocus={(e) => {
                setIsFocused(true);
                e.target.select();
              }}
              onBlur={() => {
                setIsFocused(false);
                commitJump(jumpInput);
              }}
              aria-label="Jump to compendium page"
              data-testid="compendium-page-jump-input"
              className="w-10 h-8 text-center text-xs font-mono font-bold rounded-md border border-border bg-card text-foreground focus:outline-hidden focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <span>/ {totalPages.toLocaleString('en-US')}</span>
          </form>

          <Button
            variant="outline"
            size="sm"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            data-testid="compendium-next-page-btn"
            className="h-8 px-2.5 text-xs font-mono"
            aria-label="Next page"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      ) : remaining > 0 ? (
        <Button
          variant="outline"
          size="sm"
          data-testid="compendium-show-more-btn"
          onClick={onShowMore}
          className="h-8 px-3.5 rounded-full text-xs font-mono uppercase tracking-wider self-start sm:self-auto"
        >
          Show more ({remaining.toLocaleString('en-US')} remaining)
        </Button>
      ) : null}
    </div>
  );
};

export interface CompendiumTimelinePanelProps {
  buckets: readonly CompendiumTimelineBucket[];
  selectedBucketId: string;
  onSelectBucket: (bucketId: string) => void;
  browseMode: CompendiumBrowseMode;
  currentPage: number;
  pageSize: CompendiumPageSize;
  visibleCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: CompendiumPageSize) => void;
  onBrowseModeChange: (mode: CompendiumBrowseMode) => void;
  onShowMore: () => void;
  onOpenAuthor: (authorName: string) => void;
}

export const CompendiumTimelinePanel: React.FC<CompendiumTimelinePanelProps> = ({
  buckets,
  selectedBucketId,
  onSelectBucket,
  browseMode,
  currentPage,
  pageSize,
  visibleCount,
  onPageChange,
  onPageSizeChange,
  onBrowseModeChange,
  onShowMore,
  onOpenAuthor,
}) => {
  const activeBuckets = useMemo(
    () => (selectedBucketId ? buckets.filter((b) => b.id === selectedBucketId) : buckets),
    [buckets, selectedBucketId]
  );

  const flatEntries = useMemo(
    () =>
      activeBuckets.flatMap((bucket) =>
        bucket.authors.map((author) => ({ bucket, author }))
      ),
    [activeBuckets]
  );

  if (buckets.length === 0) {
    return (
      <p className="text-sm text-muted-foreground py-10 text-center rounded-xl border border-border bg-card">
        No dated authors match these filters.
      </p>
    );
  }

  const totalPages = Math.max(1, Math.ceil(flatEntries.length / pageSize));
  const safePage = Math.max(1, Math.min(currentPage, totalPages));
  const start = (safePage - 1) * pageSize;
  const visibleEntries =
    browseMode === 'pagination'
      ? flatEntries.slice(start, start + pageSize)
      : flatEntries.slice(0, visibleCount);

  const groupedVisible = activeBuckets
    .map((bucket) => ({
      bucket,
      authors: visibleEntries
        .filter((entry) => entry.bucket.id === bucket.id)
        .map((entry) => entry.author),
    }))
    .filter((group) => group.authors.length > 0);

  return (
    <div className="space-y-6" data-testid="compendium-timeline-panel">
      {/* Century Jump Bar */}
      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Filter timeline by century"
      >
        <button
          type="button"
          aria-pressed={selectedBucketId === ''}
          onClick={() => onSelectBucket('')}
          className={`px-3 py-1.5 rounded-full text-xs font-mono border transition-colors cursor-pointer ${
            selectedBucketId === ''
              ? 'border-primary bg-primary text-primary-foreground font-semibold'
              : 'border-border bg-card text-muted-foreground hover:text-foreground'
          }`}
        >
          All Periods
        </button>
        {buckets.map((bucket) => (
          <button
            key={bucket.id}
            type="button"
            aria-pressed={selectedBucketId === bucket.id}
            onClick={() => onSelectBucket(selectedBucketId === bucket.id ? '' : bucket.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-mono border transition-colors cursor-pointer ${
              selectedBucketId === bucket.id
                ? 'border-primary bg-primary text-primary-foreground font-semibold'
                : 'border-border bg-card text-muted-foreground hover:text-foreground'
            }`}
          >
            {bucket.label} ({bucket.authors.length})
          </button>
        ))}
      </div>

      {/* Chronological Groups */}
      <div className="space-y-8">
        {groupedVisible.map(({ bucket, authors }) => {
          const span = Math.max(1, bucket.endYear - bucket.startYear);
          return (
            <section key={bucket.id} className="space-y-3">
              <div className="flex items-baseline justify-between gap-3 border-b border-border pb-2">
                <h2 className="text-xl font-serif font-bold text-foreground">{bucket.label}</h2>
                <span className="text-xs font-mono text-muted-foreground">{bucket.rangeLabel}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {authors.map((author) => {
                  const displayName = formatAuthorDisplayName(author.label) || author.label;
                  const birth = typeof author.birth_year === 'number' ? author.birth_year : null;
                  const death = typeof author.death_year === 'number' ? author.death_year : null;
                  const barStart = birth ?? (death !== null ? death - 65 : bucket.startYear);
                  const barEnd = death ?? (birth !== null ? birth + 65 : bucket.endYear);
                  const leftPct = Math.max(
                    0,
                    Math.min(92, ((barStart - bucket.startYear) / span) * 100)
                  );
                  const widthPct = Math.max(
                    8,
                    Math.min(100 - leftPct, ((barEnd - barStart) / span) * 100)
                  );

                  return (
                    <button
                      key={author.slug}
                      type="button"
                      data-testid={`compendium-timeline-author-${author.slug}`}
                      onClick={() => onOpenAuthor(author.raw_value || displayName)}
                      className="text-left rounded-xl border border-border bg-card p-3.5 shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-2 cursor-pointer group"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif font-bold text-sm sm:text-base text-foreground group-hover:text-primary transition-colors truncate">
                          {displayName}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                          {formatLifespanBadge(birth, death)}
                        </span>
                      </div>

                      <div className="relative h-1.5 w-full rounded-full bg-muted overflow-hidden" aria-hidden="true">
                        <div
                          className="absolute inset-y-0 rounded-full bg-primary/70 group-hover:bg-primary transition-colors"
                          style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        />
                      </div>

                      <span className="text-[11px] font-mono text-muted-foreground block">
                        {author.book_count.toLocaleString('en-US')} volumes →
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <CompendiumPaginationFooter
        totalItems={flatEntries.length}
        browseMode={browseMode}
        currentPage={safePage}
        pageSize={pageSize}
        visibleCount={visibleCount}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        onBrowseModeChange={onBrowseModeChange}
        onShowMore={onShowMore}
      />
    </div>
  );
};

export interface CompendiumAuthorsGridPanelProps {
  authors: readonly CatalogTaxonomyItem[];
  browseMode: CompendiumBrowseMode;
  currentPage: number;
  pageSize: CompendiumPageSize;
  visibleCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: CompendiumPageSize) => void;
  onBrowseModeChange: (mode: CompendiumBrowseMode) => void;
  onShowMore: () => void;
  onOpenAuthor: (authorName: string) => void;
}

export const CompendiumAuthorsGridPanel: React.FC<CompendiumAuthorsGridPanelProps> = ({
  authors,
  browseMode,
  currentPage,
  pageSize,
  visibleCount,
  onPageChange,
  onPageSizeChange,
  onBrowseModeChange,
  onShowMore,
  onOpenAuthor,
}) => {
  const sliced = sliceCompendiumItems(authors, browseMode, currentPage, pageSize, visibleCount);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {sliced.items.map((author) => {
          const displayName = formatAuthorDisplayName(author.label) || author.label;
          const lifespan = formatAuthorLifespan(author.birth_year, author.death_year);
          return (
            <button
              key={author.slug}
              type="button"
              onClick={() => onOpenAuthor(author.raw_value || displayName)}
              className="text-left p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-1.5 group cursor-pointer"
            >
              <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
                {displayName}
              </span>
              <span className="text-xs text-muted-foreground font-mono block">
                {lifespan ? `${lifespan} • ` : ''}
                {author.book_count.toLocaleString('en-US')} volumes →
              </span>
            </button>
          );
        })}
        {authors.length === 0 && (
          <p className="col-span-full text-sm text-muted-foreground py-8 text-center">
            No authors match these filters.
          </p>
        )}
      </div>
      <CompendiumPaginationFooter
        totalItems={authors.length}
        browseMode={browseMode}
        currentPage={sliced.safePage}
        pageSize={pageSize}
        visibleCount={visibleCount}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        onBrowseModeChange={onBrowseModeChange}
        onShowMore={onShowMore}
      />
    </div>
  );
};

export interface CompendiumTaxonomyGridPanelProps {
  items: readonly CatalogTaxonomyItem[];
  browseMode: CompendiumBrowseMode;
  currentPage: number;
  pageSize: CompendiumPageSize;
  visibleCount: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: CompendiumPageSize) => void;
  onBrowseModeChange: (mode: CompendiumBrowseMode) => void;
  onShowMore: () => void;
}

export const CompendiumTaxonomyGridPanel: React.FC<CompendiumTaxonomyGridPanelProps> = ({
  items,
  browseMode,
  currentPage,
  pageSize,
  visibleCount,
  onPageChange,
  onPageSizeChange,
  onBrowseModeChange,
  onShowMore,
}) => {
  const sliced = sliceCompendiumItems(items, browseMode, currentPage, pageSize, visibleCount);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {sliced.items.map((item) => (
          <Link
            key={item.slug}
            href={ROUTES.COLLECTION(item.slug)}
            prefetch={false}
            className="p-4 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-1 group"
          >
            <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
              {item.label}
            </span>
            <span className="text-xs text-muted-foreground font-mono block">
              {item.book_count.toLocaleString('en-US')} volumes →
            </span>
          </Link>
        ))}
      </div>
      <CompendiumPaginationFooter
        totalItems={items.length}
        browseMode={browseMode}
        currentPage={sliced.safePage}
        pageSize={pageSize}
        visibleCount={visibleCount}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        onBrowseModeChange={onBrowseModeChange}
        onShowMore={onShowMore}
      />
    </div>
  );
};

export interface CompendiumHubDirectoryGridProps {
  kind: 'genres' | 'languages' | 'eras';
  genres?: ReadonlyArray<{ slug: string; label: string }>;
  languages?: ReadonlyArray<{ code: string; label: string; englishName: string }>;
}

export const CompendiumHubDirectoryGrid: React.FC<CompendiumHubDirectoryGridProps> = ({
  kind,
  genres = [],
  languages = [],
}) => {
  if (kind === 'genres') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {genres.map((genre) => (
          <Link
            key={genre.slug}
            href={ROUTES.GENRE(genre.slug)}
            prefetch={false}
            className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1 group"
          >
            <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
              {genre.label}
            </span>
            <span className="text-xs text-muted-foreground font-mono block">
              Explore genre →
            </span>
          </Link>
        ))}
      </div>
    );
  }

  if (kind === 'languages') {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
        {languages.map((lang) => (
          <Link
            key={lang.code}
            href={ROUTES.LANGUAGE(lang.code)}
            prefetch={false}
            className="p-4 rounded-xl border border-border bg-card hover:border-primary/60 transition-colors space-y-1 group"
          >
            <span className="font-serif font-bold text-base block group-hover:text-primary transition-colors">
              {lang.label}
            </span>
            <span className="text-xs text-muted-foreground font-mono block">
              Browse {lang.englishName} →
            </span>
          </Link>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {ERA_HUBS.map((era) => (
        <Link
          key={era.slug}
          href={ROUTES.ERA(era.slug)}
          prefetch={false}
          className="p-5 rounded-xl border border-border bg-card shadow-booksaw hover:border-primary/60 hover:shadow-md transition-all space-y-2 group"
        >
          <span className="text-[11px] font-mono uppercase tracking-wider text-primary block">
            {era.startYear}–{era.endYear}
          </span>
          <span className="font-serif font-bold text-lg block group-hover:text-primary transition-colors">
            {era.label}
          </span>
          <p className="text-xs text-muted-foreground font-sans line-clamp-2">
            {era.introCopy}
          </p>
        </Link>
      ))}
    </div>
  );
};
