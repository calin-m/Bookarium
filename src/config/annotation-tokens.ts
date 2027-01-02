/**
 * @module src/config/annotation-tokens
 * @scope Authoritative 7-color archival highlight token registry (`ANNOTATION_COLOR_CONFIG`, `ANNOTATION_COLOR_LIST`), multi-color filter badge styling (`ALL_COLORS_FILTER_BADGE`), pinned bookmark theme tokens (`BOOKMARK_DRAWER_TOKEN`), and Symposium Fellow notebook card tokens (`FELLOW_NOTEBOOK_CARD_TOKEN`).
 * @invariant Derive `ANNOTATION_COLOR_LIST` directly from `ANNOTATION_COLOR_CONFIG` across every `HighlightColor` key, keep each `cardTintHex` `#rrggbb` color synchronized with `.notebook-card-tint` Light/Sepia/Dark `color-mix()` gradients in `src/app/globals.css`, and keep all 7 Light/Sepia/Dark highlighter surfaces distinct from `BOOKMARK_DRAWER_TOKEN` primary leather tones and `FELLOW_NOTEBOOK_CARD_TOKEN` outside `ANNOTATION_COLOR_CONFIG`.
 * @rationale Single-source token configuration keeps reader `<mark>` styles, hover selections, adjust-handle overlap rings, notebook card corner washes, and notebook color swatches synchronized without hardcoding color lists in components.
 * @adr ADR-019, ADR-080
 */

import type { HighlightColor } from '@/stores/useAnnotationStore';

export interface AnnotationColorTheme {
  readonly id: HighlightColor;
  readonly label: string;
  readonly detailedLabel: string;
  readonly dotClass: string;
  readonly popoverPillClass: string;
  readonly popoverActiveRing: string;
  readonly notebookSwatchClass: string;
  readonly notebookActiveRing: string;
  readonly filterBadgeClass: string;
  readonly cardBorderClass: string;
  readonly cardBgClass: string;
  readonly cardTextClass: string;
  readonly cardTintHex: string;
  readonly drawerCardClass: string;
  readonly surfaceHighlightClass: string;
  readonly overlapRingClass: string;
}

export const ANNOTATION_COLOR_CONFIG: Record<HighlightColor, AnnotationColorTheme> = {
  yellow: {
    id: 'yellow',
    label: 'Yellow',
    detailedLabel: 'Canary Yellow',
    dotClass: 'bg-amber-400',
    popoverPillClass: 'bg-amber-300 hover:bg-amber-400 border-amber-400 text-amber-950',
    popoverActiveRing: 'ring-2 ring-amber-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-amber-300 border-amber-400 dark:bg-amber-400/80 sepia:bg-amber-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-amber-500',
    filterBadgeClass: 'bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60 sepia:bg-amber-950/60 sepia:text-amber-300 sepia:border-amber-700/60',
    cardBorderClass: 'border-l-amber-400 dark:border-l-amber-500 sepia:border-l-amber-400',
    cardBgClass: 'bg-amber-100/80 dark:bg-amber-950/35 sepia:bg-amber-950/45',
    cardTextClass: 'text-amber-900 dark:text-amber-200 sepia:text-amber-200',
    cardTintHex: '#fbbf24',
    drawerCardClass: 'border-l-amber-400 bg-amber-500/5',
    surfaceHighlightClass:
      'bg-amber-300/40 dark:bg-amber-400/25 sepia:bg-amber-400/25 border-b-2 border-amber-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-amber-300/60 dark:hover:bg-amber-400/40 sepia:hover:bg-amber-400/40 selection:bg-amber-300/70 dark:selection:bg-amber-400/50 sepia:selection:bg-amber-400/50 selection:text-inherit',
    overlapRingClass: 'ring-amber-400/65 dark:ring-amber-400/50 sepia:ring-amber-400/50',
  },
  amber: {
    id: 'amber',
    label: 'Amber',
    detailedLabel: 'Vintage Amber',
    dotClass: 'bg-orange-400',
    popoverPillClass: 'bg-orange-300 hover:bg-orange-400 border-orange-400 text-orange-950',
    popoverActiveRing: 'ring-2 ring-orange-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-orange-300 border-orange-400 dark:bg-orange-400/80 sepia:bg-orange-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-orange-500',
    filterBadgeClass: 'bg-orange-100 text-orange-900 border border-orange-300 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800/60 sepia:bg-orange-950/60 sepia:text-orange-300 sepia:border-orange-700/60',
    cardBorderClass: 'border-l-orange-400 dark:border-l-orange-500 sepia:border-l-orange-400',
    cardBgClass: 'bg-orange-100/80 dark:bg-orange-950/35 sepia:bg-orange-950/45',
    cardTextClass: 'text-orange-900 dark:text-orange-200 sepia:text-orange-200',
    cardTintHex: '#f97316',
    drawerCardClass: 'border-l-orange-400 bg-orange-500/5',
    surfaceHighlightClass:
      'bg-orange-300/40 dark:bg-orange-400/25 sepia:bg-orange-400/25 border-b-2 border-orange-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-orange-300/60 dark:hover:bg-orange-400/40 sepia:hover:bg-orange-400/40 selection:bg-orange-300/70 dark:selection:bg-orange-400/50 sepia:selection:bg-orange-400/50 selection:text-inherit',
    overlapRingClass: 'ring-orange-400/65 dark:ring-orange-400/50 sepia:ring-orange-400/50',
  },
  mint: {
    id: 'mint',
    label: 'Mint',
    detailedLabel: 'Calm Mint',
    dotClass: 'bg-emerald-400',
    popoverPillClass: 'bg-emerald-300 hover:bg-emerald-400 border-emerald-400 text-emerald-950',
    popoverActiveRing: 'ring-2 ring-emerald-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-emerald-300 border-emerald-400 dark:bg-emerald-400/80 sepia:bg-emerald-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-emerald-500',
    filterBadgeClass: 'bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60 sepia:bg-emerald-950/60 sepia:text-emerald-300 sepia:border-emerald-700/60',
    cardBorderClass: 'border-l-emerald-400 dark:border-l-emerald-500 sepia:border-l-emerald-400',
    cardBgClass: 'bg-emerald-100/80 dark:bg-emerald-950/35 sepia:bg-emerald-950/45',
    cardTextClass: 'text-emerald-900 dark:text-emerald-200 sepia:text-emerald-200',
    cardTintHex: '#10b981',
    drawerCardClass: 'border-l-emerald-400 bg-emerald-500/5',
    surfaceHighlightClass:
      'bg-emerald-300/40 dark:bg-emerald-400/25 sepia:bg-emerald-400/25 border-b-2 border-emerald-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-emerald-300/60 dark:hover:bg-emerald-400/40 sepia:hover:bg-emerald-400/40 selection:bg-emerald-300/70 dark:selection:bg-emerald-400/50 sepia:selection:bg-emerald-400/50 selection:text-inherit',
    overlapRingClass: 'ring-emerald-400/65 dark:ring-emerald-400/50 sepia:ring-emerald-400/50',
  },
  rose: {
    id: 'rose',
    label: 'Rose',
    detailedLabel: 'Soft Rose',
    dotClass: 'bg-rose-400',
    popoverPillClass: 'bg-rose-300 hover:bg-rose-400 border-rose-400 text-rose-950',
    popoverActiveRing: 'ring-2 ring-rose-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-rose-300 border-rose-400 dark:bg-rose-400/80 sepia:bg-rose-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-rose-500',
    filterBadgeClass: 'bg-rose-100 text-rose-900 border border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60 sepia:bg-rose-950/60 sepia:text-rose-300 sepia:border-rose-700/60',
    cardBorderClass: 'border-l-rose-400 dark:border-l-rose-500 sepia:border-l-rose-400',
    cardBgClass: 'bg-rose-100/80 dark:bg-rose-950/35 sepia:bg-rose-950/45',
    cardTextClass: 'text-rose-900 dark:text-rose-200 sepia:text-rose-200',
    cardTintHex: '#f43f5e',
    drawerCardClass: 'border-l-rose-400 bg-rose-500/5',
    surfaceHighlightClass:
      'bg-rose-300/40 dark:bg-rose-400/25 sepia:bg-rose-400/25 border-b-2 border-rose-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-rose-300/60 dark:hover:bg-rose-400/40 sepia:hover:bg-rose-400/40 selection:bg-rose-300/70 dark:selection:bg-rose-400/50 sepia:selection:bg-rose-400/50 selection:text-inherit',
    overlapRingClass: 'ring-rose-400/65 dark:ring-rose-400/50 sepia:ring-rose-400/50',
  },
  sky: {
    id: 'sky',
    label: 'Sky',
    detailedLabel: 'Cerulean Sky',
    dotClass: 'bg-sky-400',
    popoverPillClass: 'bg-sky-300 hover:bg-sky-400 border-sky-400 text-sky-950',
    popoverActiveRing: 'ring-2 ring-sky-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-sky-300 border-sky-400 dark:bg-sky-400/80 sepia:bg-sky-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-sky-500',
    filterBadgeClass: 'bg-sky-100 text-sky-900 border border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/60 sepia:bg-sky-950/60 sepia:text-sky-300 sepia:border-sky-700/60',
    cardBorderClass: 'border-l-sky-400 dark:border-l-sky-500 sepia:border-l-sky-400',
    cardBgClass: 'bg-sky-100/80 dark:bg-sky-950/35 sepia:bg-sky-950/45',
    cardTextClass: 'text-sky-900 dark:text-sky-200 sepia:text-sky-200',
    cardTintHex: '#0ea5e9',
    drawerCardClass: 'border-l-sky-400 bg-sky-500/5',
    surfaceHighlightClass:
      'bg-sky-300/40 dark:bg-sky-400/25 sepia:bg-sky-400/25 border-b-2 border-sky-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-sky-300/60 dark:hover:bg-sky-400/40 sepia:hover:bg-sky-400/40 selection:bg-sky-300/70 dark:selection:bg-sky-400/50 sepia:selection:bg-sky-400/50 selection:text-inherit',
    overlapRingClass: 'ring-sky-400/65 dark:ring-sky-400/50 sepia:ring-sky-400/50',
  },
  lavender: {
    id: 'lavender',
    label: 'Lavender',
    detailedLabel: 'Soft Lavender',
    dotClass: 'bg-violet-400',
    popoverPillClass: 'bg-violet-300 hover:bg-violet-400 border-violet-400 text-violet-950',
    popoverActiveRing: 'ring-2 ring-violet-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-violet-300 border-violet-400 dark:bg-violet-400/80 sepia:bg-violet-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-violet-500',
    filterBadgeClass: 'bg-violet-100 text-violet-900 border border-violet-300 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800/60 sepia:bg-violet-950/60 sepia:text-violet-300 sepia:border-violet-700/60',
    cardBorderClass: 'border-l-violet-400 dark:border-l-violet-500 sepia:border-l-violet-400',
    cardBgClass: 'bg-violet-100/80 dark:bg-violet-950/35 sepia:bg-violet-950/45',
    cardTextClass: 'text-violet-900 dark:text-violet-200 sepia:text-violet-200',
    cardTintHex: '#8b5cf6',
    drawerCardClass: 'border-l-violet-400 bg-violet-500/5',
    surfaceHighlightClass:
      'bg-violet-300/40 dark:bg-violet-400/25 sepia:bg-violet-400/25 border-b-2 border-violet-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-violet-300/60 dark:hover:bg-violet-400/40 sepia:hover:bg-violet-400/40 selection:bg-violet-300/70 dark:selection:bg-violet-400/50 sepia:selection:bg-violet-400/50 selection:text-inherit',
    overlapRingClass: 'ring-violet-400/65 dark:ring-violet-400/50 sepia:ring-violet-400/50',
  },
  indigo: {
    id: 'indigo',
    label: 'Indigo',
    detailedLabel: 'Cobalt Indigo',
    dotClass: 'bg-indigo-400',
    popoverPillClass: 'bg-indigo-300 hover:bg-indigo-400 border-indigo-400 text-indigo-950',
    popoverActiveRing: 'ring-2 ring-indigo-500 ring-offset-1 ring-offset-background',
    notebookSwatchClass: 'bg-indigo-300 border-indigo-400 dark:bg-indigo-400/80 sepia:bg-indigo-400/80',
    notebookActiveRing: 'ring-2 ring-offset-2 ring-offset-background ring-indigo-500',
    filterBadgeClass: 'bg-indigo-100 text-indigo-900 border border-indigo-300 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60 sepia:bg-indigo-950/60 sepia:text-indigo-300 sepia:border-indigo-700/60',
    cardBorderClass: 'border-l-indigo-400 dark:border-l-indigo-500 sepia:border-l-indigo-400',
    cardBgClass: 'bg-indigo-100/80 dark:bg-indigo-950/35 sepia:bg-indigo-950/45',
    cardTextClass: 'text-indigo-900 dark:text-indigo-200 sepia:text-indigo-200',
    cardTintHex: '#6366f1',
    drawerCardClass: 'border-l-indigo-400 bg-indigo-500/5',
    surfaceHighlightClass:
      'bg-indigo-300/40 dark:bg-indigo-400/25 sepia:bg-indigo-400/25 border-b-2 border-indigo-400/80 text-inherit cursor-pointer rounded-xs px-0.5 transition-colors hover:bg-indigo-300/60 dark:hover:bg-indigo-400/40 sepia:hover:bg-indigo-400/40 selection:bg-indigo-300/70 dark:selection:bg-indigo-400/50 sepia:selection:bg-indigo-400/50 selection:text-inherit',
    overlapRingClass: 'ring-indigo-400/65 dark:ring-indigo-400/50 sepia:ring-indigo-400/50',
  },
};

export const ANNOTATION_COLOR_LIST: readonly AnnotationColorTheme[] = Object.values(ANNOTATION_COLOR_CONFIG);

export const ALL_COLORS_FILTER_BADGE =
  'bg-stone-200 dark:bg-stone-800 sepia:bg-stone-800 text-stone-700 dark:text-stone-300 sepia:text-stone-200 border border-border';

export interface BookmarkDrawerTheme {
  readonly id: 'bookmark';
  readonly label: string;
  readonly dotClass: string;
  readonly pillActiveClass: string;
  readonly badgeClass: string;
  readonly drawerCardClass: string;
  readonly jumpLinkClass: string;
  readonly quoteHoverUnderlineClass: string;
  readonly surfacePulseRingClass: string;
}

export const BOOKMARK_DRAWER_TOKEN: BookmarkDrawerTheme = {
  id: 'bookmark',
  label: 'Bookmark',
  dotClass: 'bg-primary',
  pillActiveClass:
    'border-primary-700 bg-primary-100/80 text-primary-900 dark:border-primary-400 dark:bg-primary-900/40 dark:text-primary-200 sepia:border-amber-400 sepia:bg-amber-900/40 sepia:text-amber-200',
  badgeClass:
    'bg-primary-100 text-primary-900 border border-primary-300 dark:bg-primary-900/40 dark:text-primary-200 dark:border-primary-700/60 sepia:bg-amber-900/40 sepia:text-amber-200 sepia:border-amber-700/60',
  drawerCardClass:
    'border-l-primary-700 dark:border-l-primary-400 sepia:border-l-amber-400 bg-primary/[0.07] dark:bg-primary/[0.12] sepia:bg-primary/[0.12]',
  jumpLinkClass: 'text-primary',
  quoteHoverUnderlineClass: 'decoration-primary/50',
  surfacePulseRingClass: 'ring-primary/80',
};

export interface FellowNotebookCardTheme {
  readonly borderClass: string;
  readonly cardTintHex: string;
}

export const FELLOW_NOTEBOOK_CARD_TOKEN: FellowNotebookCardTheme = {
  borderClass: 'border-l-amber-600 dark:border-l-amber-500 sepia:border-l-amber-400',
  cardTintHex: '#d97706',
};

