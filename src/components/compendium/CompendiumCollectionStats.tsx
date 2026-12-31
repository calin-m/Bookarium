'use client';

/**
 * @module src/components/compendium/CompendiumCollectionStats
 * @scope Lazy-loaded zero-dependency collection analytics panel for `/compendium?collection=<slug>` (Reading Lists & Archive Categories) combining a 4-KPI summary strip (`Indexed Volumes`, `Total Reads`, `Collection Rank`, `Unique Authors`), explicit full-catalog vs. sample-scope disclosure, and a 4-view switcher (`Popularity`, `Top Authors`, `Subjects & Eras`, `Formats & Languages` with 4-statute clearance meters) rendered via shared `CompendiumChartPrimitives`.
 * @invariant Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useCollectionStats`), compute every metric strictly through `buildCollectionStatsSnapshot` (`src/lib/compendium-collection-stats.ts`), link verified `Top Authors` rows into `?author=<Name>` and `Popularity` rows into `?book=<ID>`, preserve Light/Dark/Sepia contrast, `tabular-nums`, and `motion-reduce:transition-none`.
 * @rationale Mirroring `CompendiumAuthorStats` with collection-tailored `Top Authors` and `Historical Era Spread` views lets scholars inspect all 366 Reading Lists and Categories without runtime `GROUP BY` scans or charting bundle weight.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import { BarChart3, PieChart, Tag, Users } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { CatalogTaxonomyItem, CollectionFullStats } from '@/types/catalog.types';
import { buildCollectionStatsSnapshot } from '@/lib/compendium-collection-stats';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import {
  ClearanceMetersCard,
  HorizontalMetricBarList,
  RankedPopularityBarList,
  SemanticDonutCard,
  StatsKpiCard,
  StatsScopeNotice,
} from './CompendiumChartPrimitives';

type CollectionStatsView = 'popularity' | 'authors' | 'subjects' | 'formats';

const COLLECTION_STATS_TABS: ReadonlyArray<{
  id: CollectionStatsView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'popularity', label: 'Popularity', icon: BarChart3 },
  { id: 'authors', label: 'Top Authors', icon: Users },
  { id: 'subjects', label: 'Subjects & Eras', icon: Tag },
  { id: 'formats', label: 'Formats & Languages', icon: PieChart },
];

export interface CompendiumCollectionStatsProps {
  collectionDisplayName: string;
  country: string;
  books: readonly CatalogBook[];
  collectionTaxonomy: CatalogTaxonomyItem | null;
  siblingCollections: readonly CatalogTaxonomyItem[];
  allAuthors: readonly CatalogTaxonomyItem[];
  fullStats?: CollectionFullStats | null;
  isLoadingFullStats?: boolean;
  onSelectBook: (book: CatalogBook) => void;
  onSelectBookId?: (bookId: number) => void;
  onSelectAuthor?: (authorName: string) => void;
}

export const CompendiumCollectionStats: React.FC<CompendiumCollectionStatsProps> = ({
  collectionDisplayName,
  country,
  books,
  collectionTaxonomy,
  siblingCollections,
  allAuthors,
  fullStats = null,
  isLoadingFullStats = false,
  onSelectBook,
  onSelectBookId,
  onSelectAuthor,
}) => {
  const [activeView, setActiveView] = useState<CollectionStatsView>('popularity');

  const snapshot = useMemo(
    () =>
      buildCollectionStatsSnapshot({
        books,
        collectionTaxonomy,
        siblingCollections,
        allAuthors,
        fullStats,
      }),
    [books, collectionTaxonomy, siblingCollections, allAuthors, fullStats]
  );

  const bookLookup = useMemo(() => new Map(books.map((book) => [book.id, book])), [books]);
  const authorBarByLabel = useMemo(
    () => new Map(snapshot.topAuthorBars.map((bar) => [bar.label, bar])),
    [snapshot.topAuthorBars]
  );

  const scopeMessage =
    (snapshot.sourceMode === 'full_catalog'
      ? `Full collection stats across all ${snapshot.totalIndexedVolumes.toLocaleString('en-US')} indexed volumes (weekly snapshot).`
      : snapshot.isSampled
        ? `Stats reflect ${snapshot.loadedWorksCount} volumes from the top 48 fetched for ${country} (${snapshot.totalIndexedVolumes.toLocaleString('en-US')} total indexed volumes).`
        : `Stats reflect ${snapshot.loadedWorksCount} loaded volumes filtered for ${country}.`) +
    (isLoadingFullStats && snapshot.sourceMode !== 'full_catalog'
      ? ' Checking for full collection snapshot…'
      : '');

  return (
    <section
      data-testid="compendium-collection-stats"
      className="space-y-6 rounded-2xl border border-border bg-card p-3 sm:p-6 shadow-booksaw"
      aria-label={`Statistics for ${collectionDisplayName}`}
    >
      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <StatsKpiCard
          label="Indexed Volumes"
          value={snapshot.totalIndexedVolumes.toLocaleString('en-US')}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Full collection total'
              : `${snapshot.loadedWorksCount} loaded`
          }
        />
        <StatsKpiCard
          label={snapshot.sourceMode === 'full_catalog' ? 'Total Reads' : 'Sample Reads'}
          value={snapshot.totalReads.toLocaleString('en-US')}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'All indexed works'
              : 'Across loaded works'
          }
        />
        <StatsKpiCard
          label="Collection Rank"
          value={snapshot.catalogRank ? `#${snapshot.catalogRank.rank}` : '—'}
          caption={
            snapshot.catalogRank
              ? `of ${snapshot.catalogRank.total} ${
                  collectionTaxonomy?.kind === 'reading_list' ? 'lists' : 'categories'
                }`
              : 'Unranked collection'
          }
        />
        <StatsKpiCard
          label="Unique Authors"
          value={snapshot.uniqueAuthorsCount.toLocaleString('en-US')}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Across all indexed works'
              : 'In loaded sample'
          }
        />
      </div>

      <StatsScopeNotice testId="collection-stats-sample-notice" message={scopeMessage} />

      <EditorialUnderlineTabs<CollectionStatsView>
        variant="underline"
        ariaLabel="Collection statistics chart views"
        navRole={null}
        buttonRole={null}
        selectionAttr="aria-pressed"
        compactPadding
        activeTab={activeView}
        onSelectTab={setActiveView}
        tabs={COLLECTION_STATS_TABS.map((tab) => {
          const Icon = tab.icon;
          return {
            id: tab.id,
            label: tab.label,
            testId: `collection-stats-tab-${tab.id}`,
            icon: <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          };
        })}
      />

      {/* View 1: Popularity */}
      {activeView === 'popularity' && (
        <div className="space-y-4" data-testid="collection-stats-view-popularity">
          <RankedPopularityBarList
            bars={snapshot.popularityBars}
            emptyMessage={`No read counts were recorded for ${collectionDisplayName} in this sample.`}
            barTestIdPrefix="collection-stats-pop-bar"
            onSelectBar={(bar) => {
              const targetBook = bookLookup.get(bar.id);
              if (targetBook) {
                onSelectBook(targetBook);
              } else if (onSelectBookId) {
                onSelectBookId(bar.id);
              }
            }}
          />
        </div>
      )}

      {/* View 2: Top Authors */}
      {activeView === 'authors' && (
        <div className="space-y-3" data-testid="collection-stats-view-authors">
          <HorizontalMetricBarList
            title="Top Authors"
            items={snapshot.topAuthorBars.map((author) => ({
              label: author.name,
              count: author.count,
              percentOfMax: author.percentOfMax,
              metaText: `${author.reads.toLocaleString('en-US')} reads`,
            }))}
            emptyMessage="No author counts available in this sample."
            barClassName="bg-primary"
            resolveItemAction={(item) => {
              const matched = authorBarByLabel.get(item.label);
              if (!matched || !matched.rawAuthorValue || !onSelectAuthor) return null;
              return {
                testId: `collection-stats-author-bar-${matched.slug || matched.name}`,
                ariaLabel: `Inspect bibliography for ${matched.name}`,
                onClick: () => onSelectAuthor(matched.rawAuthorValue!),
              };
            }}
          />
          {onSelectAuthor && snapshot.topAuthorBars.some((author) => author.rawAuthorValue) && (
            <p className="text-[10px] font-mono text-muted-foreground">
              Select any verified author to open their bibliography in Compendium.
            </p>
          )}
        </div>
      )}

      {/* View 3: Subjects & Historical Era Spread */}
      {activeView === 'subjects' && (
        <div
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          data-testid="collection-stats-view-subjects"
        >
          <HorizontalMetricBarList
            title="Top Subjects"
            items={snapshot.subjectBars}
            emptyMessage="No subject classifications available in this sample."
            barClassName="bg-primary"
          />
          <HorizontalMetricBarList
            title="Historical Era Spread"
            items={snapshot.eraBars}
            emptyMessage="No dated era breakdowns available in this sample."
            barClassName="bg-primary/80"
          />
        </div>
      )}

      {/* View 4: Formats, Languages & Clearance */}
      {activeView === 'formats' && (
        <div className="space-y-5" data-testid="collection-stats-view-formats">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SemanticDonutCard
              title="Archive Formats"
              centerLabel="Works"
              centerValue={String(snapshot.loadedWorksCount)}
              slices={snapshot.formatSlices}
              testId="collection-stats-formats-donut"
            />
            <SemanticDonutCard
              title="Languages"
              centerLabel="Langs"
              centerValue={String(snapshot.distinctLanguagesCount)}
              slices={snapshot.languageSlices}
              testId="collection-stats-languages-donut"
            />
          </div>

          <ClearanceMetersCard
            title={
              snapshot.sourceMode === 'full_catalog'
                ? 'Copyright Coverage (Cleared vs. Restricted)'
                : 'Loaded-Batch Coverage'
            }
            totalIndexedVolumes={snapshot.totalIndexedVolumes}
            meters={snapshot.clearanceMeters}
            testId="collection-stats-clearance-bars"
          />
        </div>
      )}
    </section>
  );
};
