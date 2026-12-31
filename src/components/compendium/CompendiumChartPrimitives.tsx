'use client';

/**
 * @module src/components/compendium/CompendiumChartPrimitives
 * @scope Shared zero-dependency SVG/CSS visualization primitives for `/compendium` author and collection statistics panels (`CHART_SLICE_COLORS`, `StatsKpiCard`, `StatsScopeNotice`, `RankedPopularityBarList`, `HorizontalMetricBarList`, `SemanticDonutCard`, `ClearanceMetersCard`).
 * @invariant Use strictly theme-native CSS variables and Light/Dark/Sepia-accessible contrast tokens (`sepia:text-emerald-300`, `sepia:text-amber-300`), enforce `tabular-nums`, expose `role="img"` labels on semantic SVGs and clearance bars, render clickable bars as native `<button>` elements with `ChevronRight`, and honor `motion-reduce:transition-none`.
 * @rationale Extracting shared primitives eliminates duplicated donut, KPI, clearance, and metric-bar markup across `CompendiumAuthorStats` and `CompendiumCollectionStats` while keeping zero charting bundle dependencies.
 * @adr ADR-036, ADR-080, ADR-093
 */

import React from 'react';
import { ChevronRight, Globe, Info } from 'lucide-react';
import type {
  StatsClearanceItem,
  StatsPopularityBar,
  StatsProportionSlice,
} from '@/lib/compendium-stats-helpers';

export const CHART_SLICE_COLORS = [
  'var(--primary)',
  'color-mix(in srgb, var(--primary) 68%, var(--foreground))',
  'color-mix(in srgb, var(--primary) 42%, var(--muted-foreground))',
  'color-mix(in srgb, var(--foreground) 55%, var(--muted))',
  'var(--muted-foreground)',
  'color-mix(in srgb, var(--primary) 30%, var(--foreground))',
];

export interface StatsKpiCardProps {
  label: string;
  value: string;
  caption: string;
}

export const StatsKpiCard: React.FC<StatsKpiCardProps> = ({ label, value, caption }) => (
  <div className="rounded-xl border border-border bg-background p-3 space-y-1">
    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
      {label}
    </span>
    <span className="text-xl sm:text-2xl font-serif font-bold tabular-nums text-foreground block">
      {value}
    </span>
    <span className="text-[10px] font-mono tabular-nums text-muted-foreground block">
      {caption}
    </span>
  </div>
);

export interface StatsScopeNoticeProps {
  message: string;
  testId: string;
}

export const StatsScopeNotice: React.FC<StatsScopeNoticeProps> = ({ message, testId }) => (
  <div
    data-testid={testId}
    className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] font-mono text-muted-foreground"
  >
    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" aria-hidden="true" />
    <span>{message}</span>
  </div>
);

export interface RankedPopularityBarListProps {
  bars: readonly StatsPopularityBar[];
  emptyMessage: string;
  hintText?: string;
  barTestIdPrefix: string;
  onSelectBar: (bar: StatsPopularityBar) => void;
}

export const RankedPopularityBarList: React.FC<RankedPopularityBarListProps> = ({
  bars,
  emptyMessage,
  hintText = 'Select any ranked work to open its edition dossier.',
  barTestIdPrefix,
  onSelectBar,
}) => {
  if (bars.length === 0) {
    return (
      <p className="text-sm text-muted-foreground font-sans rounded-xl border border-border bg-background p-6 text-center">
        {emptyMessage}
      </p>
    );
  }
  return (
    <>
      <div className="space-y-2.5">
        {bars.map((bar, idx) => (
          <button
            key={bar.id}
            type="button"
            data-testid={`${barTestIdPrefix}-${bar.id}`}
            onClick={() => onSelectBar(bar)}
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
        ))}
      </div>
      {hintText && <p className="text-[10px] font-mono text-muted-foreground">{hintText}</p>}
    </>
  );
};

export interface HorizontalMetricBarItem {
  label: string;
  count: number;
  percentOfMax: number;
  metaText?: string;
}

export interface HorizontalMetricBarListProps {
  title: string;
  items: readonly HorizontalMetricBarItem[];
  emptyMessage: string;
  barClassName: string;
  resolveItemAction?: (item: HorizontalMetricBarItem, index: number) => {
    onClick: () => void;
    testId?: string;
    ariaLabel?: string;
  } | null;
}

export const HorizontalMetricBarList: React.FC<HorizontalMetricBarListProps> = ({
  title,
  items,
  emptyMessage,
  barClassName,
  resolveItemAction,
}) => (
  <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
    <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
      {title} ({items.length})
    </h2>
    {items.length === 0 ? (
      <p className="text-xs text-muted-foreground py-4">{emptyMessage}</p>
    ) : (
      <div className="space-y-2.5">
        {items.map((item, index) => {
          const action = resolveItemAction ? resolveItemAction(item, index) : null;
          const barMarkup = (
            <>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span
                  className={`font-sans text-foreground line-clamp-2 ${
                    action ? 'group-hover:text-primary transition-colors' : ''
                  }`}
                >
                  {item.label}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-muted-foreground shrink-0">
                  {item.metaText ? (
                    <>
                      <span>{item.count.toLocaleString('en-US')}</span>
                      <span className="text-[10px] opacity-80">· {item.metaText}</span>
                    </>
                  ) : (
                    item.count.toLocaleString('en-US')
                  )}
                  {action && (
                    <ChevronRight
                      className="w-3.5 h-3.5 text-muted-foreground/70 group-hover:text-primary group-hover:translate-x-0.5 transition-all motion-reduce:transition-none"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </div>
              <div className="h-2 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full rounded-full ${barClassName} transition-all duration-300 motion-reduce:transition-none`}
                  style={{ width: `${Math.max(6, item.percentOfMax)}%` }}
                />
              </div>
            </>
          );

          if (action) {
            return (
              <button
                key={item.label}
                type="button"
                data-testid={action.testId}
                aria-label={action.ariaLabel}
                onClick={action.onClick}
                className="group w-full text-left space-y-1 rounded-lg border border-transparent hover:border-primary/40 hover:bg-primary/5 px-2 py-1.5 -mx-2 transition-colors cursor-pointer"
              >
                {barMarkup}
              </button>
            );
          }

          return (
            <div key={item.label} className="space-y-1">
              {barMarkup}
            </div>
          );
        })}
      </div>
    )}
  </div>
);

export interface SemanticDonutCardProps {
  title: string;
  centerLabel: string;
  centerValue: string;
  slices: readonly StatsProportionSlice[];
  testId: string;
}

export const SemanticDonutCard: React.FC<SemanticDonutCardProps> = ({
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
    Array<{ slice: StatsProportionSlice; color: string; length: number; offset: number }>
  >((acc, slice, idx) => {
    const prevUsed = acc.reduce((sum, seg) => sum + seg.length, 0);
    const length = total > 0 ? (slice.count / total) * circumference : 0;
    acc.push({
      slice,
      color: CHART_SLICE_COLORS[idx % CHART_SLICE_COLORS.length],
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
      <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
        {title}
      </h2>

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
              <li key={slice.key} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: CHART_SLICE_COLORS[idx % CHART_SLICE_COLORS.length],
                    }}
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

export interface ClearanceMetersCardProps {
  title: string;
  totalIndexedVolumes: number;
  meters: readonly StatsClearanceItem[];
  catalogUsBadge?: string | null;
  testId: string;
}

export const ClearanceMetersCard: React.FC<ClearanceMetersCardProps> = ({
  title,
  totalIndexedVolumes,
  meters,
  catalogUsBadge = null,
  testId,
}) => (
  <div className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3">
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
        <Globe className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
        {title}
      </h2>
      {catalogUsBadge && (
        <span className="text-[10px] font-mono tabular-nums text-muted-foreground">
          {catalogUsBadge}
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
        <span
          className="w-2.5 h-2.5 rounded-full bg-muted border border-border"
          aria-hidden="true"
        />
        Total ({totalIndexedVolumes.toLocaleString('en-US')})
      </span>
    </div>
    <div className="space-y-2.5" data-testid={testId}>
      {meters.map((meter) => (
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
);
