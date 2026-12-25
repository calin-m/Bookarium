'use client';

/**
 * @module src/components/compendium/CompendiumAuthorStats
 * @scope Lazy-loaded zero-dependency author analytics panel for `/compendium?author=<Name>` combining a 4-KPI summary strip, explicit full-catalog vs. sample-scope disclosure, and a 4-view multi-graph switcher (`Popularity` ranked `#1`–`#10` bars with `ChevronRight` and cold `onSelectBookId` click-through, `Subjects & Themes`, `Formats & Languages` with swatch-paired `Solo`/`Co-authored` Authorship Split and 3-color `Cleared`/`Restricted`/`Total` coverage bars, and `Lifespan & Eras` Gantt) rendered via semantic SVG and theme-native CSS variables.
 * @invariant Perform zero direct network or Supabase requests (receiving optional weekly `fullStats` via prop from `useAuthorStats`), compute every metric exclusively through `buildAuthorStatsSnapshot` (`src/lib/compendium-utils.ts`), disclose whether weekly `full_catalog` snapshots or visitor-country `limit: 48` samples back the view, render ranked clickable Popularity rows (`#1`–`#10` + `ChevronRight`) without redundant pinned readout banners, keep Authorship Split bars strictly `Solo` vs. `Co-authored` with separate translator/related lines, render color-coded statutory markers + 3-tick x-axis on Lifespan Gantt, apply `tabular-nums`, expose native button rows and `role="img"` SVG labels for WCAG accessibility, honor Light/Dark/Sepia CSS variables and `sepia:text-emerald-300`/`sepia:text-amber-300` contrast, and respect `prefers-reduced-motion` (`motion-reduce:transition-none`).
 * @rationale Keeping author visualizations dependency-free eliminates ~105–125 kB of charting bundle weight, passes supply-chain/license gates with zero new packages, renders natively across all 3 Bookarium themes, and stays snappy and offline-resilient on phones and tablets.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronRight,
  Clock,
  Globe,
  Info,
  PieChart,
  Tag,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import type { AuthorFullStats, CatalogTaxonomyItem } from '@/types/catalog.types';
import {
  buildAuthorStatsSnapshot,
  type AuthorStatsProportionSlice,
} from '@/lib/compendium-utils';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';

type AuthorStatsView = 'popularity' | 'subjects' | 'formats' | 'lifespan';

const STATS_VIEW_TABS: ReadonlyArray<{
  id: AuthorStatsView;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'popularity', label: 'Popularity', mobileLabel: 'Popular', icon: BarChart3 },
  { id: 'subjects', label: 'Subjects & Themes', mobileLabel: 'Themes', icon: Tag },
  { id: 'formats', label: 'Formats & Languages', mobileLabel: 'Formats', icon: PieChart },
  { id: 'lifespan', label: 'Lifespan & Eras', mobileLabel: 'Lifespan', icon: Clock },
];

const SLICE_COLORS = [
  'var(--primary)',
  'color-mix(in srgb, var(--primary) 68%, var(--foreground))',
  'color-mix(in srgb, var(--primary) 42%, var(--muted-foreground))',
  'color-mix(in srgb, var(--foreground) 55%, var(--muted))',
  'var(--muted-foreground)',
  'color-mix(in srgb, var(--muted-foreground) 55%, var(--border))',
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
    pill: 'border-primary/40 bg-primary/10 text-primary',
    marker: 'bg-primary/80',
    dot: 'bg-primary',
  },
};

function getStatutoryRuleStyle(rule: string) {
  return STATUTORY_RULE_STYLES[rule] ?? STATUTORY_RULE_STYLES.LIFE_100;
}

function formatYear(year: number): string {
  return year < 0 ? `${Math.abs(year)} BCE` : String(year);
}

interface SemanticDonutCardProps {
  title: string;
  centerLabel: string;
  centerValue: string;
  slices: readonly AuthorStatsProportionSlice[];
  testId: string;
}

const SemanticDonutCard: React.FC<SemanticDonutCardProps> = ({
  title,
  centerLabel,
  centerValue,
  slices,
  testId,
}) => {
  const total = slices.reduce((sum, slice) => sum + slice.count, 0);
  const radius = 38;
  const circumference = 2 * Math.PI * radius;

  const segments = slices.reduce<
    Array<{ slice: AuthorStatsProportionSlice; color: string; length: number; offset: number }>
  >((acc, slice, idx) => {
    const prevUsed = acc.reduce((sum, seg) => sum + seg.length, 0);
    const length = total > 0 ? (slice.count / total) * circumference : 0;
    acc.push({
      slice,
      color: SLICE_COLORS[idx % SLICE_COLORS.length],
      length,
      offset: -prevUsed,
    });
    return acc;
  }, []);

  const summaryText = slices
    .map((slice) => `${slice.label}: ${slice.count} (${slice.percent}%)`)
    .join(', ');

  return (
    <div
      data-testid={testId}
      className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-4"
    >
      <h4 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
        {title}
      </h4>

      {total === 0 ? (
        <p className="text-xs text-muted-foreground font-sans py-6 text-center">
          No records available in this sample.
        </p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="relative w-28 h-28 shrink-0">
            <svg
              viewBox="0 0 100 100"
              className="w-full h-full -rotate-90"
              role="img"
              aria-label={`${title}: ${summaryText}`}
            >
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke="var(--muted)"
                strokeWidth="14"
              />
              {segments.map(({ slice, color, length, offset }) => (
                <circle
                  key={slice.key}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={color}
                  strokeWidth="14"
                  strokeDasharray={`${length} ${circumference}`}
                  strokeDashoffset={offset}
                  className="transition-all duration-300 motion-reduce:transition-none"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-sm font-serif font-bold tabular-nums text-foreground leading-none">
                {centerValue}
              </span>
              <span className="text-[9px] font-mono uppercase text-muted-foreground mt-0.5">
                {centerLabel}
              </span>
            </div>
          </div>

          <ul className="w-full space-y-1.5 text-xs font-sans">
            {slices.map((slice, idx) => (
              <li
                key={slice.key}
                className="flex items-center justify-between gap-2"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: SLICE_COLORS[idx % SLICE_COLORS.length] }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-foreground">{slice.label}</span>
                </span>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                  {slice.count} ({slice.percent}%)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export interface CompendiumAuthorStatsProps {
  authorDisplayName: string;
  country: string;
  worksByAuthor: readonly CatalogBook[];
  relatedWorksCount: number;
  authorTaxonomy: CatalogTaxonomyItem | null;
  allAuthors: readonly CatalogTaxonomyItem[];
  contemporaries: readonly CatalogTaxonomyItem[];
  fullStats?: AuthorFullStats | null;
  isLoadingFullStats?: boolean;
  onSelectBook: (book: CatalogBook) => void;
  onSelectBookId?: (bookId: number) => void;
  onSelectAuthor: (authorName: string) => void;
}

export const CompendiumAuthorStats: React.FC<CompendiumAuthorStatsProps> = ({
  authorDisplayName,
  country,
  worksByAuthor,
  relatedWorksCount,
  authorTaxonomy,
  allAuthors,
  contemporaries,
  fullStats = null,
  isLoadingFullStats = false,
  onSelectBook,
  onSelectBookId,
  onSelectAuthor,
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

  const authorshipTotal =
    snapshot.authorshipSplit.solo + snapshot.authorshipSplit.coAuthored;

  return (
    <section
      data-testid="compendium-author-stats"
      className="space-y-6 rounded-2xl border border-border bg-card p-3 sm:p-6 shadow-booksaw"
      aria-label={`Statistics for ${authorDisplayName}`}
    >
      {/* 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
        <div className="rounded-xl border border-border bg-background p-3 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
            Indexed Volumes
          </span>
          <span className="text-xl sm:text-2xl font-serif font-bold tabular-nums text-foreground block">
            {snapshot.totalIndexedVolumes.toLocaleString('en-US')}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-muted-foreground block">
            {snapshot.sourceMode === 'full_catalog'
              ? 'Full catalog total'
              : `${snapshot.loadedWorksCount} loaded`}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background p-3 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
            {snapshot.sourceMode === 'full_catalog' ? 'Total Reads' : 'Sample Reads'}
          </span>
          <span className="text-xl sm:text-2xl font-serif font-bold tabular-nums text-foreground block">
            {snapshot.sampleReadsTotal.toLocaleString('en-US')}
          </span>
          <span className="text-[10px] font-mono text-muted-foreground block">
            {snapshot.sourceMode === 'full_catalog'
              ? 'All indexed works'
              : 'Across loaded works'}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background p-3 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
            Archive Rank
          </span>
          <span className="text-xl sm:text-2xl font-serif font-bold tabular-nums text-foreground block">
            {snapshot.catalogRank ? `#${snapshot.catalogRank.rank}` : '—'}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-muted-foreground block">
            {snapshot.catalogRank
              ? `of ${snapshot.catalogRank.total} verified`
              : 'Unranked author'}
          </span>
        </div>

        <div className="rounded-xl border border-border bg-background p-3 space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
            Languages
          </span>
          <span className="text-xl sm:text-2xl font-serif font-bold tabular-nums text-foreground block">
            {snapshot.distinctLanguagesCount}
          </span>
          <span className="text-[10px] font-mono text-muted-foreground block">
            In loaded sample
          </span>
        </div>
      </div>

      {/* Explicit Sample / Full-Catalog Disclosure */}
      <div
        data-testid="author-stats-sample-notice"
        className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] font-mono text-muted-foreground"
      >
        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" aria-hidden="true" />
        <span>
          {snapshot.sourceMode === 'full_catalog'
            ? `Full catalog stats across all ${snapshot.totalIndexedVolumes.toLocaleString('en-US')} indexed volumes (weekly snapshot).`
            : snapshot.isSampled
              ? `Stats reflect ${snapshot.loadedWorksCount} exact works from the top 48 fetched for ${country} (${snapshot.totalIndexedVolumes.toLocaleString('en-US')} total indexed volumes).`
              : `Stats reflect ${snapshot.loadedWorksCount} exact loaded works filtered for ${country}.`}
          {isLoadingFullStats && snapshot.sourceMode !== 'full_catalog'
            ? ' Checking for full catalog snapshot…'
            : ''}
        </span>
      </div>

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
            mobileLabel: tab.mobileLabel,
            testId: `author-stats-tab-${tab.id}`,
            icon: <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />,
          };
        })}
      />

      {/* View 1: Popularity */}
      {activeView === 'popularity' && (
        <div className="space-y-4" data-testid="author-stats-view-popularity">
          {snapshot.popularityBars.length === 0 ? (
            <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-background p-6 text-center">
              No read counts were recorded for {authorDisplayName} in this sample.
            </p>
          ) : (
            <>
              <div className="space-y-2.5">
                {snapshot.popularityBars.map((bar, idx) => {
                  const targetBook = bookLookup.get(bar.id);
                  return (
                    <button
                      key={bar.id}
                      type="button"
                      data-testid={`author-stats-pop-bar-${bar.id}`}
                      onClick={() => {
                        if (targetBook) {
                          onSelectBook(targetBook);
                        } else if (onSelectBookId) {
                          onSelectBookId(bar.id);
                        }
                      }}
                      className="group w-full text-left rounded-lg border border-border bg-background hover:border-primary/50 hover:bg-primary/5 focus-visible:border-primary/60 focus-visible:bg-primary/5 p-2.5 transition-colors cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="text-[10px] font-mono tabular-nums font-semibold text-muted-foreground group-hover:text-primary shrink-0">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-serif font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-2">
                            {bar.title}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-muted-foreground shrink-0">
                          {bar.downloadCount.toLocaleString('en-US')}
                          <ChevronRight
                            className="w-3.5 h-3.5 text-muted-foreground/70 group-hover:text-primary group-hover:translate-x-0.5 transition-all motion-reduce:transition-none"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none"
                          style={{ width: `${Math.max(4, bar.percentOfMax)}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] font-mono text-muted-foreground">
                Select any ranked work to open its edition dossier.
              </p>
            </>
          )}
        </div>
      )}

      {/* View 2: Subjects & Themes */}
      {activeView === 'subjects' && (
        <div
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
          data-testid="author-stats-view-subjects"
        >
          <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
              Top Subjects ({snapshot.subjectBars.length})
            </h4>
            {snapshot.subjectBars.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">
                No subject classifications available in this sample.
              </p>
            ) : (
              <div className="space-y-2.5">
                {snapshot.subjectBars.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-sans text-foreground line-clamp-2">
                        {item.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${Math.max(6, item.percentOfMax)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
            <h4 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
              Archive Shelves ({snapshot.bookshelfBars.length})
            </h4>
            {snapshot.bookshelfBars.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4">
                No archive bookshelves assigned in this sample.
              </p>
            ) : (
              <div className="space-y-2.5">
                {snapshot.bookshelfBars.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-sans text-foreground line-clamp-2">
                        {item.label}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full bg-primary/80 transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${Math.max(6, item.percentOfMax)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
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
              <h4 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                Authorship Split
              </h4>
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

            <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  {snapshot.sourceMode === 'full_catalog'
                    ? 'Copyright Coverage (Cleared vs. Restricted)'
                    : 'Loaded-Batch Coverage'}
                </h4>
                {snapshot.usClearedVolumes !== null && (
                  <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
                    Catalog US: {snapshot.usClearedVolumes}/{snapshot.totalIndexedVolumes}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
                  Cleared
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" aria-hidden="true" />
                  Restricted
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-muted border border-border" aria-hidden="true" />
                  Total ({snapshot.totalIndexedVolumes.toLocaleString('en-US')})
                </span>
              </div>
              <div className="space-y-2.5" data-testid="author-stats-clearance-bars">
                {snapshot.clearanceMeters.map((meter) => (
                  <div key={meter.rule} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-foreground">{meter.label}</span>
                      <span className="text-muted-foreground tabular-nums shrink-0">
                        <strong className="text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300">
                          {meter.clearedCount}
                        </strong>{' '}
                        cleared ·{' '}
                        <strong className="text-amber-700 dark:text-amber-400 sepia:text-amber-300">
                          {meter.restrictedCount}
                        </strong>{' '}
                        restricted · {meter.totalCount} total
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full bg-muted overflow-hidden flex"
                      role="img"
                      aria-label={`${meter.label}: ${meter.clearedCount} cleared, ${meter.restrictedCount} restricted out of ${meter.totalCount} total`}
                    >
                      {meter.clearedCount > 0 && (
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300 motion-reduce:transition-none"
                          style={{ width: `${meter.percent}%` }}
                        />
                      )}
                      {meter.restrictedCount > 0 && (
                        <div
                          className="h-full bg-amber-500 transition-all duration-300 motion-reduce:transition-none"
                          style={{ width: `${meter.restrictedPercent}%` }}
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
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

                      <div className="relative flex-1 h-4 rounded-full bg-muted overflow-hidden">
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
