'use client';

/**
 * @module src/components/compendium/CompendiumArchiveObservatory
 * @scope Lazy-loaded zero-dependency macro Archive Observatory panel for `/compendium?tab=observatory` summarizing all indexed public-domain volumes across 4 KPIs (`Archive Volumes`, `Total 30d Reads`, `Languages`, `Indexed Collections`) and 4 views (`Overview & Clearance`, `Centuries & Subjects`, `Most-Read Classics`, `Top Authors`) via shared `CompendiumChartPrimitives`.
 * @invariant Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useCorpusStats`), compute every metric exclusively through `buildCorpusStatsSnapshot` (`src/lib/compendium-corpus-stats.ts`), disclose `full_catalog` weekly snapshot vs. `directory_fallback` scope explicitly, link `Most-Read Classics` bars to `?book=<id>` and verified `Top Authors` bars to `?author=<Name>`, and preserve Light/Dark/Sepia contrast, `tabular-nums`, and `motion-reduce:transition-none`.
 * @rationale Offering a macro library observatory inside a lazy-loaded `/compendium` tab gives scholars whole-archive visibility at zero initial bundle cost and zero runtime `GROUP BY` scans.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import { BarChart3, Clock, Globe, Users } from 'lucide-react';
import type { CatalogTaxonomyItem, CorpusFullStats } from '@/types/catalog.types';
import { buildCorpusStatsSnapshot } from '@/lib/compendium-corpus-stats';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import {
  ClearanceMetersCard,
  HorizontalMetricBarList,
  RankedPopularityBarList,
  SemanticDonutCard,
  StatsKpiCard,
  StatsScopeNotice,
} from './CompendiumChartPrimitives';

type ObservatoryView = 'overview' | 'centuries' | 'classics' | 'authors';

const OBSERVATORY_TABS: ReadonlyArray<{
  id: ObservatoryView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview & Clearance', icon: Globe },
  { id: 'centuries', label: 'Centuries & Subjects', icon: Clock },
  { id: 'classics', label: 'Most-Read Classics', icon: BarChart3 },
  { id: 'authors', label: 'Top Authors', icon: Users },
];

export interface CompendiumArchiveObservatoryProps {
  fullStats?: CorpusFullStats | null;
  isLoadingFullStats?: boolean;
  authors: readonly CatalogTaxonomyItem[];
  readingLists: readonly CatalogTaxonomyItem[];
  categories: readonly CatalogTaxonomyItem[];
  languages?: readonly CatalogTaxonomyItem[];
  eras?: readonly CatalogTaxonomyItem[];
  onSelectBookId: (bookId: number) => void;
  onSelectAuthor: (authorName: string) => void;
}

export const CompendiumArchiveObservatory: React.FC<CompendiumArchiveObservatoryProps> = ({
  fullStats = null,
  isLoadingFullStats = false,
  authors,
  readingLists,
  categories,
  languages = [],
  eras = [],
  onSelectBookId,
  onSelectAuthor,
}) => {
  const [activeView, setActiveView] = useState<ObservatoryView>('overview');

  const snapshot = useMemo(
    () =>
      buildCorpusStatsSnapshot({
        fullStats,
        authors,
        readingLists,
        categories,
        languages,
        eras,
      }),
    [fullStats, authors, readingLists, categories, languages, eras]
  );

  const authorBarByLabel = useMemo(
    () => new Map(snapshot.topAuthorBars.map((bar) => [bar.label, bar])),
    [snapshot.topAuthorBars]
  );

  const scopeMessage =
    (snapshot.sourceMode === 'full_catalog'
      ? `Full archive snapshot across all ${snapshot.totalVolumes.toLocaleString('en-US')} readable public-domain volumes (updated weekly via catalog sync).`
      : 'Showing directory-index summary while the weekly full-corpus archive snapshot is unavailable or offline.') +
    (isLoadingFullStats && snapshot.sourceMode !== 'full_catalog'
      ? ' Checking for full archive snapshot…'
      : '');

  return (
    <section
      data-testid="compendium-archive-observatory"
      aria-label="Bookarium Archive Observatory"
      className="space-y-6 rounded-2xl border border-border bg-card p-3 sm:p-6 shadow-booksaw"
    >
      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <StatsKpiCard
          label="Archive Volumes"
          value={snapshot.totalVolumes > 0 ? snapshot.totalVolumes.toLocaleString('en-US') : '—'}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Readable PD editions'
              : 'Directory estimate'
          }
        />
        <StatsKpiCard
          label="Total 30d Reads"
          value={snapshot.totalReads > 0 ? snapshot.totalReads.toLocaleString('en-US') : '—'}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Across full archive'
              : 'Weekly snapshot pending'
          }
        />
        <StatsKpiCard
          label="Languages"
          value={
            snapshot.distinctLanguagesCount > 0
              ? snapshot.distinctLanguagesCount.toLocaleString('en-US')
              : '—'
          }
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Distinct catalog languages'
              : 'Indexed hub languages'
          }
        />
        <StatsKpiCard
          label="Indexed Collections"
          value={snapshot.totalCollectionsCount.toLocaleString('en-US')}
          caption={`${readingLists.length} lists · ${categories.length} categories`}
        />
      </div>

      <StatsScopeNotice testId="observatory-scope-notice" message={scopeMessage} />

      <EditorialUnderlineTabs<ObservatoryView>
        variant="underline"
        ariaLabel="Archive observatory views"
        navRole={null}
        buttonRole={null}
        selectionAttr="aria-pressed"
        compactPadding
        activeTab={activeView}
        onSelectTab={setActiveView}
        tabs={OBSERVATORY_TABS.map((tab) => {
          const Icon = tab.icon;
          return {
            id: tab.id,
            label: tab.label,
            testId: `observatory-tab-${tab.id}`,
            icon: <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          };
        })}
      />

      {/* View 1: Overview & Clearance */}
      {activeView === 'overview' && (
        <div className="space-y-5" data-testid="observatory-view-overview">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SemanticDonutCard
              title="Archive Formats"
              centerLabel="Works"
              centerValue={
                snapshot.formatSlices.length > 0
                  ? snapshot.totalVolumes.toLocaleString('en-US')
                  : '0'
              }
              slices={snapshot.formatSlices}
              testId="observatory-formats-donut"
            />
            <SemanticDonutCard
              title="Languages"
              centerLabel="Langs"
              centerValue={String(snapshot.distinctLanguagesCount)}
              slices={snapshot.languageSlices}
              testId="observatory-languages-donut"
            />
          </div>

          {snapshot.clearanceMeters.length > 0 ? (
            <ClearanceMetersCard
              title="Global Copyright Coverage (Cleared vs. Restricted)"
              totalIndexedVolumes={snapshot.totalVolumes}
              meters={snapshot.clearanceMeters}
              testId="observatory-clearance-bars"
            />
          ) : (
            <p className="text-xs text-muted-foreground font-mono rounded-xl border border-border bg-background p-4">
              Global 4-regime copyright clearance appears once the weekly corpus snapshot is populated.
            </p>
          )}
        </div>
      )}

      {/* View 2: Centuries & Subjects */}
      {activeView === 'centuries' && (
        <div
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          data-testid="observatory-view-centuries"
        >
          <HorizontalMetricBarList
            title="Centuries & Eras"
            items={snapshot.centuryBars}
            emptyMessage="No chronological distribution data available yet."
            barClassName="bg-primary/80"
          />
          <HorizontalMetricBarList
            title="Top Subjects"
            items={snapshot.subjectBars}
            emptyMessage="Top subjects appear once the weekly corpus snapshot is populated."
            barClassName="bg-primary"
          />
        </div>
      )}

      {/* View 3: Most-Read Classics */}
      {activeView === 'classics' && (
        <div className="space-y-4" data-testid="observatory-view-classics">
          <RankedPopularityBarList
            bars={snapshot.popularityBars}
            emptyMessage="Most-read classics appear once the weekly corpus snapshot is populated."
            barTestIdPrefix="observatory-pop-bar"
            onSelectBar={(bar) => onSelectBookId(bar.id)}
          />
        </div>
      )}

      {/* View 4: Top Authors */}
      {activeView === 'authors' && (
        <div className="space-y-3" data-testid="observatory-view-authors">
          <HorizontalMetricBarList
            title="Top Verified Authors"
            items={snapshot.topAuthorBars.map((author) => ({
              label: author.name,
              count: author.count,
              percentOfMax: author.percentOfMax,
              metaText: author.reads > 0 ? `${author.reads.toLocaleString('en-US')} reads` : undefined,
            }))}
            emptyMessage="No author rankings available yet."
            barClassName="bg-primary"
            resolveItemAction={(item) => {
              const matched = authorBarByLabel.get(item.label);
              if (!matched || !matched.rawAuthorValue) return null;
              return {
                testId: `observatory-author-bar-${matched.slug || matched.name}`,
                ariaLabel: `Inspect bibliography for ${matched.name}`,
                onClick: () => onSelectAuthor(matched.rawAuthorValue!),
              };
            }}
          />
          {snapshot.topAuthorBars.some((author) => author.rawAuthorValue) && (
            <p className="text-[10px] font-mono text-muted-foreground">
              Select any verified author to open their bibliography in Compendium.
            </p>
          )}
        </div>
      )}
    </section>
  );
};
