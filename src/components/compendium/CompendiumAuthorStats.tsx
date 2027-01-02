'use client';

/**
 * @module src/components/compendium/CompendiumAuthorStats
 * @scope Lazy-loaded zero-dependency author analytics panel for `/compendium?author=<Name>` combining a 4-KPI summary strip, explicit full-catalog vs. sample-scope disclosure, and a 4-view multi-graph switcher (`Popularity` ranked `#1`–`#10` bars with `ChevronRight` and cold `onSelectBookId` click-through, `Subjects & Themes` with clickable `Archive Shelves` linking into `?collection=<slug>`, `Formats & Languages` with swatch-paired `Solo`/`Co-authored` Authorship Split and 3-color `Cleared`/`Restricted`/`Total` coverage bars, and `Lifespan & Eras` Gantt) rendered via shared `CompendiumChartPrimitives`.
 * @invariant Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useAuthorStats`), compute every metric exclusively through `buildAuthorStatsSnapshot` (`src/lib/compendium-utils.ts`), disclose whether weekly `full_catalog` snapshots or visitor-country `limit: 48` samples back the view, render ranked clickable Popularity rows (`#1`–`#10` + `ChevronRight`) without redundant pinned readout banners, keep Authorship Split bars strictly `Solo` vs. `Co-authored` with separate translator/related lines, render color-coded statutory markers + 3-tick x-axis on Lifespan Gantt, apply `tabular-nums`, expose native button rows and `role="img"` SVG labels for WCAG accessibility, honor Light/Dark/Sepia CSS variables and `sepia:text-emerald-300`/`sepia:text-amber-300` contrast, and respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
 * @rationale Keeping author visualizations dependency-free eliminates ~105–125 kB of charting bundle weight, passes supply-chain/license gates with zero new packages, renders natively across all 3 Bookarium themes, and shares primitives with `CompendiumCollectionStats`.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  PieChart,
  Tag,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { AuthorFullStats, CatalogTaxonomyItem } from '@/types/catalog.types';
import { buildAuthorStatsSnapshot } from '@/lib/compendium-utils';
import { normalizeAuthorSlug } from '@/lib/seo-hubs';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import {
  ClearanceMetersCard,
  HorizontalMetricBarList,
  RankedPopularityBarList,
  SemanticDonutCard,
  StatsKpiCard,
  StatsScopeNotice,
} from './CompendiumChartPrimitives';

type AuthorStatsView = 'popularity' | 'subjects' | 'formats' | 'lifespan';

const STATS_VIEW_TABS: ReadonlyArray<{
  id: AuthorStatsView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'popularity', label: 'Popularity', icon: BarChart3 },
  { id: 'subjects', label: 'Subjects & Themes', icon: Tag },
  { id: 'formats', label: 'Formats & Languages', icon: PieChart },
  { id: 'lifespan', label: 'Lifespan & Eras', icon: Clock },
];

const STATUTORY_RULE_STYLES: Record<
  string,
  { pill: string; marker: string; dot: string }
> = {
  LIFE_70: {
    pill: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 sepia:text-emerald-300',
    marker: 'bg-emerald-500/80',
    dot: 'bg-emerald-500',
  },
  LIFE_80: {
    pill: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 sepia:text-amber-300',
    marker: 'bg-amber-500/80',
    dot: 'bg-amber-500',
  },
  LIFE_100: {
    pill: 'border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 sepia:text-indigo-300',
    marker: 'bg-indigo-500/80',
    dot: 'bg-indigo-500',
  },
};

function getStatutoryRuleStyle(rule: string) {
  return STATUTORY_RULE_STYLES[rule] ?? STATUTORY_RULE_STYLES.LIFE_100;
}

function formatYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}

export interface CompendiumAuthorStatsProps {
  authorDisplayName: string;
  country: string;
  worksByAuthor: readonly CatalogBook[];
  relatedWorksCount: number;
  authorTaxonomy: CatalogTaxonomyItem | null;
  allAuthors: readonly CatalogTaxonomyItem[];
  allCollections?: readonly CatalogTaxonomyItem[];
  contemporaries: readonly CatalogTaxonomyItem[];
  fullStats?: AuthorFullStats | null;
  isLoadingFullStats?: boolean;
  onSelectBook: (book: CatalogBook) => void;
  onSelectBookId?: (bookId: number) => void;
  onSelectAuthor: (authorName: string) => void;
  onSelectCollection?: (slug: string) => void;
}

export const CompendiumAuthorStats: React.FC<CompendiumAuthorStatsProps> = ({
  authorDisplayName,
  country,
  worksByAuthor,
  relatedWorksCount,
  authorTaxonomy,
  allAuthors,
  allCollections = [],
  contemporaries,
  fullStats = null,
  isLoadingFullStats = false,
  onSelectBook,
  onSelectBookId,
  onSelectAuthor,
  onSelectCollection,
}) => {
  const [activeView, setActiveView] = useState<AuthorStatsView>('popularity');

  const snapshot = useMemo(
    () =>
      buildAuthorStatsSnapshot({
        worksByAuthor,
        relatedWorksCount,
        authorTaxonomy,
        allAuthors,
        contemporaries,
        authorDisplayName,
        fullStats,
      }),
    [
      worksByAuthor,
      relatedWorksCount,
      authorTaxonomy,
      allAuthors,
      contemporaries,
      authorDisplayName,
      fullStats,
    ]
  );

  const bookLookup = useMemo(
    () => new Map(worksByAuthor.map((book) => [book.id, book])),
    [worksByAuthor]
  );

  const collectionLookup = useMemo(() => {
    const map = new Map<string, CatalogTaxonomyItem>();
    for (const item of allCollections) {
      if (item.raw_value) map.set(item.raw_value.trim().toLowerCase(), item);
      if (item.label) map.set(item.label.trim().toLowerCase(), item);
      if (item.slug) map.set(item.slug.trim().toLowerCase(), item);
    }
    return map;
  }, [allCollections]);

  const resolveShelfCollection = (label: string): CatalogTaxonomyItem | null => {
    const trimmed = label.trim().toLowerCase();
    const direct = collectionLookup.get(trimmed);
    if (direct) return direct;
    const stripped = trimmed.replace(/^(?:category|categories):\s*/i, '').trim();
    const byStripped = collectionLookup.get(stripped);
    if (byStripped) return byStripped;
    const normalizedSlug = normalizeAuthorSlug(stripped);
    return normalizedSlug ? collectionLookup.get(normalizedSlug) ?? null : null;
  };

  const authorshipTotal =
    snapshot.authorshipSplit.solo + snapshot.authorshipSplit.coAuthored;

  const scopeMessage =
    (snapshot.sourceMode === 'full_catalog'
      ? `Full catalog stats across all ${snapshot.totalIndexedVolumes.toLocaleString('en-US')} indexed volumes (weekly snapshot).`
      : snapshot.isSampled
        ? `Stats reflect ${snapshot.loadedWorksCount} exact works from the top 48 fetched for ${country} (${snapshot.totalIndexedVolumes.toLocaleString('en-US')} total indexed volumes).`
        : `Stats reflect ${snapshot.loadedWorksCount} exact loaded works filtered for ${country}.`) +
    (isLoadingFullStats && snapshot.sourceMode !== 'full_catalog'
      ? ' Checking for full catalog snapshot…'
      : '');

  return (
    <section
      data-testid="compendium-author-stats"
      className="space-y-6 rounded-2xl border border-border bg-card p-3 sm:p-6 shadow-booksaw"
      aria-label={`Statistics for ${authorDisplayName}`}
    >
      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <StatsKpiCard
          label="Indexed Volumes"
          value={snapshot.totalIndexedVolumes.toLocaleString('en-US')}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Full catalog total'
              : `${snapshot.loadedWorksCount} loaded`
          }
        />
        <StatsKpiCard
          label={snapshot.sourceMode === 'full_catalog' ? 'Total Reads' : 'Sample Reads'}
          value={snapshot.sampleReadsTotal.toLocaleString('en-US')}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'All indexed works'
              : 'Across loaded works'
          }
        />
        <StatsKpiCard
          label="Archive Rank"
          value={snapshot.catalogRank ? `#${snapshot.catalogRank.rank}` : '—'}
          caption={
            snapshot.catalogRank
              ? `of ${snapshot.catalogRank.total} verified`
              : 'Unranked author'
          }
        />
        <StatsKpiCard
          label="Languages"
          value={String(snapshot.distinctLanguagesCount)}
          caption={
            snapshot.sourceMode === 'full_catalog'
              ? 'Across all indexed works'
              : 'In loaded sample'
          }
        />
      </div>

      {/* Explicit Sample / Full-Catalog Disclosure */}
      <StatsScopeNotice testId="author-stats-sample-notice" message={scopeMessage} />

      {/* Multi-Graph Switcher */}
      <EditorialUnderlineTabs<AuthorStatsView>
        variant="underline"
        ariaLabel="Author statistics chart views"
        navRole={null}
        buttonRole={null}
        selectionAttr="aria-pressed"
        compactPadding
        activeTab={activeView}
        onSelectTab={setActiveView}
        tabs={STATS_VIEW_TABS.map((tab) => {
          const Icon = tab.icon;
          return {
            id: tab.id,
            label: tab.label,
            testId: `author-stats-tab-${tab.id}`,
            icon: <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          };
        })}
      />

      {/* View 1: Popularity */}
      {activeView === 'popularity' && (
        <div className="space-y-4" data-testid="author-stats-view-popularity">
          <RankedPopularityBarList
            bars={snapshot.popularityBars}
            emptyMessage={`No read counts were recorded for ${authorDisplayName} in this sample.`}
            barTestIdPrefix="author-stats-pop-bar"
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

      {/* View 2: Subjects & Themes */}
      {activeView === 'subjects' && (
        <div
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          data-testid="author-stats-view-subjects"
        >
          <HorizontalMetricBarList
            title="Top Subjects"
            items={snapshot.subjectBars}
            emptyMessage="No subject classifications available in this sample."
            barClassName="bg-primary"
          />
          <HorizontalMetricBarList
            title="Archive Shelves"
            items={snapshot.bookshelfBars}
            emptyMessage="No archive bookshelves assigned in this sample."
            barClassName="bg-primary/80"
            resolveItemAction={(item) => {
              if (!onSelectCollection) return null;
              const matched = resolveShelfCollection(item.label);
              if (!matched) return null;
              return {
                testId: `author-stats-shelf-link-${matched.slug}`,
                ariaLabel: `Open collection ${matched.label}`,
                onClick: () => onSelectCollection(matched.slug),
              };
            }}
          />
        </div>
      )}

      {/* View 3: Formats, Languages, Authorship & Clearance */}
      {activeView === 'formats' && (
        <div className="space-y-5" data-testid="author-stats-view-formats">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SemanticDonutCard
              title="Archive Formats"
              centerLabel="Works"
              centerValue={String(snapshot.loadedWorksCount)}
              slices={snapshot.formatSlices}
              testId="author-stats-formats-donut"
            />
            <SemanticDonutCard
              title="Languages"
              centerLabel="Langs"
              centerValue={String(snapshot.distinctLanguagesCount)}
              slices={snapshot.languageSlices}
              testId="author-stats-languages-donut"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
              <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                Authorship Split
              </h2>
              <div className="h-3 rounded-full bg-muted overflow-hidden flex">
                {authorshipTotal > 0 && (
                  <>
                    <div
                      className="h-full bg-primary"
                      style={{
                        width: `${Math.round((snapshot.authorshipSplit.solo / authorshipTotal) * 100)}%`,
                      }}
                      title={`Solo: ${snapshot.authorshipSplit.solo}`}
                    />
                    <div
                      className="h-full bg-foreground/60"
                      style={{
                        width: `${Math.round((snapshot.authorshipSplit.coAuthored / authorshipTotal) * 100)}%`,
                      }}
                      title={`Co-authored: ${snapshot.authorshipSplit.coAuthored}`}
                    />
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary shrink-0" aria-hidden="true" />
                  Solo:{' '}
                  <strong className="text-foreground tabular-nums">
                    {snapshot.authorshipSplit.solo}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-foreground/60 shrink-0" aria-hidden="true" />
                  Co-authored:{' '}
                  <strong className="text-foreground tabular-nums">
                    {snapshot.authorshipSplit.coAuthored}
                  </strong>
                </span>
              </div>
              <div className="pt-2 border-t border-border/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="font-sans tabular-nums">
                  {snapshot.authorshipSplit.translated} of {authorshipTotal}{' '}
                  {authorshipTotal === 1 ? 'work includes' : 'works include'} credited translators
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-border bg-muted/40 font-mono text-[10px] tabular-nums text-muted-foreground">
                  {snapshot.relatedWorksCount} related{' '}
                  {snapshot.relatedWorksCount === 1 ? 'mention' : 'mentions'}
                </span>
              </div>
            </div>

            <ClearanceMetersCard
              title={
                snapshot.sourceMode === 'full_catalog'
                  ? 'Copyright Coverage (Cleared vs. Restricted)'
                  : 'Loaded-Batch Coverage'
              }
              totalIndexedVolumes={snapshot.totalIndexedVolumes}
              meters={snapshot.clearanceMeters}
              catalogUsBadge={
                snapshot.usClearedVolumes !== null
                  ? `Catalog US: ${snapshot.usClearedVolumes}/${snapshot.totalIndexedVolumes}`
                  : null
              }
              testId="author-stats-clearance-bars"
            />
          </div>
        </div>
      )}

      {/* View 4: Lifespan & Contemporaries Gantt */}
      {activeView === 'lifespan' && (
        <div className="space-y-4" data-testid="author-stats-view-lifespan">
          {!snapshot.lifespanTimeline ? (
            <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-background p-6 text-center">
              Lifespan dates are not recorded for {authorDisplayName} in the verified archive index.
            </p>
          ) : (
            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono text-muted-foreground">
                <span className="tabular-nums">
                  Span: {formatYear(snapshot.lifespanTimeline.minYear)} –{' '}
                  {formatYear(snapshot.lifespanTimeline.maxYear)}
                </span>
                {snapshot.lifespanTimeline.statutoryReleases.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {snapshot.lifespanTimeline.statutoryReleases.map((rel) => {
                      const style = getStatutoryRuleStyle(rel.rule);
                      return (
                        <span
                          key={rel.rule}
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] tabular-nums ${style.pill}`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dot}`}
                            aria-hidden="true"
                          />
                          {rel.label}: {formatYear(rel.year)}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {snapshot.lifespanTimeline.rows.map((row) => {
                  const span = Math.max(
                    1,
                    snapshot.lifespanTimeline!.maxYear - snapshot.lifespanTimeline!.minYear
                  );
                  const leftPct = Math.max(
                    0,
                    ((row.startYear - snapshot.lifespanTimeline!.minYear) / span) * 100
                  );
                  const widthPct = Math.max(
                    3,
                    ((row.endYear - row.startYear) / span) * 100
                  );
                  const dateLabel =
                    row.birthYear !== null && row.deathYear !== null
                      ? `${formatYear(row.birthYear)}–${formatYear(row.deathYear)}`
                      : row.birthYear !== null
                        ? `b. ${formatYear(row.birthYear)}`
                        : `d. ${formatYear(row.deathYear!)}`;

                  const innerContent = (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 w-full">
                      <div className="sm:w-40 shrink-0 min-w-0">
                        <span
                          className={`text-xs block truncate ${
                            row.isPrimary
                              ? 'font-serif font-bold text-primary'
                              : 'font-sans text-foreground group-hover:text-primary'
                          }`}
                        >
                          {row.label}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-muted-foreground block">
                          {dateLabel}
                        </span>
                      </div>

                      <div
                        role="img"
                        aria-label={`${row.label}, ${dateLabel}`}
                        className="relative flex-1 h-4 rounded-full bg-muted overflow-hidden"
                      >
                        <div
                          className={`absolute top-0.5 bottom-0.5 rounded-full ${
                            row.isPrimary ? 'bg-primary' : 'bg-foreground/40 group-hover:bg-primary/70'
                          } transition-colors motion-reduce:transition-none`}
                          style={{
                            left: `${leftPct}%`,
                            width: `${Math.min(100 - leftPct, widthPct)}%`,
                          }}
                        />
                        {snapshot.lifespanTimeline!.statutoryReleases.map((rel) => {
                          const markerLeft =
                            ((rel.year - snapshot.lifespanTimeline!.minYear) / span) * 100;
                          if (markerLeft < 0 || markerLeft > 100) return null;
                          const style = getStatutoryRuleStyle(rel.rule);
                          return (
                            <span
                              key={`${row.slug}-${rel.rule}`}
                              className={`absolute top-0 bottom-0 w-0.5 ${style.marker}`}
                              style={{ left: `${markerLeft}%` }}
                              title={`${rel.label}: ${formatYear(rel.year)}`}
                              aria-hidden="true"
                            />
                          );
                        })}
                      </div>
                    </div>
                  );

                  return row.isPrimary ? (
                    <div
                      key={row.slug}
                      data-testid={`author-stats-timeline-primary-${row.slug}`}
                      className="rounded-lg border border-primary/40 bg-primary/5 p-2"
                    >
                      {innerContent}
                    </div>
                  ) : (
                    <button
                      key={row.slug}
                      type="button"
                      data-testid={`author-stats-timeline-peer-${row.slug}`}
                      onClick={() => onSelectAuthor(row.rawValue)}
                      className="group w-full text-left rounded-lg border border-border bg-card hover:border-primary/40 p-2 transition-colors cursor-pointer"
                    >
                      {innerContent}
                    </button>
                  );
                })}
              </div>

              {/* 3-Tick Chronological Axis */}
              <div
                data-testid="author-stats-lifespan-axis"
                className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 px-2 pt-1 border-t border-border/60"
              >
                <div className="hidden sm:block sm:w-40 shrink-0" aria-hidden="true" />
                <div className="flex-1 flex items-center justify-between text-[10px] font-mono tabular-nums text-muted-foreground">
                  <span>{formatYear(snapshot.lifespanTimeline.minYear)}</span>
                  <span>
                    {formatYear(
                      Math.round(
                        (snapshot.lifespanTimeline.minYear +
                          snapshot.lifespanTimeline.maxYear) /
                          2
                      )
                    )}
                  </span>
                  <span>{formatYear(snapshot.lifespanTimeline.maxYear)}</span>
                </div>
              </div>

              <p className="text-[10px] font-mono text-muted-foreground">
                Color-coded vertical markers indicate statutory Life+70, Life+80, and Life+100 release years for the primary author.
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
