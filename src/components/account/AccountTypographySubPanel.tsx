'use client';

/**
 * @module src/components/account/AccountTypographySubPanel
 * @scope Account Hub Reader Typography, Layout (`Single Page` | `2-Page Spread`), Spoiler Shield, Exit Bookmark Reminder, and 3-mode `Default Page Turn Animation` (`3D Flip` | `Fade` | `Off`) panel with live Specimen Preview (`Test Flip`).
 * @invariant Keep `Test Flip` aligned with `ReaderSurface` by reusing `ReaderPageCurlOverlay` (`variant="specimen"`), leave `[data-testid="preferences-typography-preview"]` untransformed in `'3d'` mode, render a compact 2-column open-book preview when `pageLayout === 'spread' && readingMode === 'paginated'`, apply `'fade'` / `'off'` classes declaratively, and honor OS `prefers-reduced-motion: reduce` on interactive preview turns.
 * @rationale Sharing `ReaderPageCurlOverlay` across Reader and Account Studio prevents preview/reader drift and duplicates zero animation logic.
 * @adr ADR-080, ADR-087, ADR-096
 */

import React, { useState, useEffect } from 'react';
import {
  Type,
  Sun,
  AlignLeft,
  Columns,
  Shield,
  Bookmark,
  Check,
  BookOpen,
} from 'lucide-react';
import {
  READER_FONT_CONFIG,
  READER_PAGE_LAYOUT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
} from '@/config/reader-config';
import { getReaderTheme, READER_FONT_FAMILY_CLASS } from '@/config/reader-themes';
import type { AppTheme } from '@/stores/useThemeStore';
import type {
  ReaderFontFamily,
  ReaderReadingMode,
  ReaderColumnWidth,
  ReaderPageLayout,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ReaderPageCurlOverlay } from '@/components/reader/ReaderPageCurlOverlay';

export interface AccountTypographySubPanelProps {
  theme: AppTheme;
  fontFamily: ReaderFontFamily;
  onFontFamilyChange: (family: ReaderFontFamily) => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  lineHeight: number;
  onLineHeightChange: (height: number) => void;
  brightness: number;
  onBrightnessChange: (brightness: number) => void;
  readingMode: ReaderReadingMode;
  onReadingModeChange: (mode: ReaderReadingMode) => void;
  columnWidth: ReaderColumnWidth;
  onColumnWidthChange: (width: ReaderColumnWidth) => void;
  pageTransition?: ReaderPageTransition;
  onPageTransitionChange?: (transition: ReaderPageTransition) => void;
  pageLayout?: ReaderPageLayout;
  onPageLayoutChange?: (layout: ReaderPageLayout) => void;
  spoilerShieldEnabled: boolean;
  onSpoilerShieldChange: (enabled: boolean) => void;
  exitBookmarkReminderEnabled?: boolean;
  onExitBookmarkReminderChange?: (enabled: boolean) => void;
}

const LINE_HEIGHT_PRESETS = [1.4, 1.75, 2.1] as const;

const SPECIMEN_QUOTES = [
  '\u201CIt is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\u201D',
  '\u201CCall me Ishmael. Some years ago\u2014never mind how long precisely\u2014having little or no money in my purse, I thought I would sail about a little.\u201D',
] as const;

export const AccountTypographySubPanel: React.FC<AccountTypographySubPanelProps> = ({
  theme,
  fontFamily,
  onFontFamilyChange,
  fontSize,
  onFontSizeChange,
  lineHeight,
  onLineHeightChange,
  brightness,
  onBrightnessChange,
  readingMode,
  onReadingModeChange,
  columnWidth,
  onColumnWidthChange,
  pageTransition = READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  onPageTransitionChange = () => {},
  pageLayout = READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
  onPageLayoutChange,
  spoilerShieldEnabled,
  onSpoilerShieldChange,
  exitBookmarkReminderEnabled = true,
  onExitBookmarkReminderChange,
}) => {
  const [specimenIndex, setSpecimenIndex] = useState<0 | 1>(0);
  const [specimenFlip, setSpecimenFlip] = useState<{
    id: number;
    direction: 1 | -1;
    outgoingQuote: string;
  } | null>(null);

  useEffect(() => {
    if (!specimenFlip) return;
    const timer = setTimeout(() => {
      setSpecimenFlip((cur) => (cur?.id === specimenFlip.id ? null : cur));
    }, READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 100);
    return () => clearTimeout(timer);
  }, [specimenFlip]);

  const handleTestFlip = () => {
    const nextIndex: 0 | 1 = specimenIndex === 0 ? 1 : 0;
    const direction: 1 | -1 = specimenIndex === 0 ? 1 : -1;
    const outgoingQuote = SPECIMEN_QUOTES[specimenIndex];
    const reducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    setSpecimenIndex(nextIndex);
    if (pageTransition === '3d' && !reducedMotion) {
      setSpecimenFlip((prev) => ({
        id: (prev?.id ?? 0) + 1,
        direction,
        outgoingQuote,
      }));
    } else {
      setSpecimenFlip(null);
    }
  };

  const fontClass = READER_FONT_FAMILY_CLASS[fontFamily] ?? 'font-serif';
  const previewTheme = getReaderTheme(theme);

  const previewSurfaceClass = `${previewTheme.surface} ${previewTheme.border}`;

  const specimenTransitionClass =
    pageTransition === 'fade' ? 'animate-page-turn' : '';

  return (
    <div className="space-y-6 pt-4 border-t border-border">
      {/* Section Header & Live Editorial Specimen Preview */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Reader Typography & Layout Defaults</span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="preferences-typography-summary"
              className="text-[11px] font-mono text-muted-foreground"
            >
              {fontFamily.toUpperCase()} • {fontSize}px • {lineHeight.toFixed(2)}x • {brightness}%
            </span>
            <button
              type="button"
              data-testid="preferences-test-page-flip-btn"
              onClick={handleTestFlip}
              className="px-2 py-0.5 rounded-md border border-border bg-muted/50 hover:bg-muted text-[10px] font-mono font-bold text-foreground inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3 h-3 text-primary shrink-0" />
              <span>Test Flip</span>
            </button>
          </div>
        </div>

        {/* Live Specimen Preview */}
        <div className="relative overflow-hidden rounded-xl">
          {pageTransition === '3d' && specimenFlip && (
            <ReaderPageCurlOverlay
              key={`specimen-curl-${specimenFlip.id}`}
              direction={specimenFlip.direction}
              theme={theme}
              fontFamily={fontFamily}
              fontSize={fontSize}
              lineHeight={lineHeight}
              brightness={brightness}
              surfaceClassName={previewSurfaceClass}
              variant="specimen"
              onComplete={() =>
                setSpecimenFlip((cur) => (cur?.id === specimenFlip.id ? null : cur))
              }
            >
              <p className="select-none">{specimenFlip.outgoingQuote}</p>
            </ReaderPageCurlOverlay>
          )}
          <div
            key={pageTransition === 'off' ? 'specimen-static' : `specimen-${specimenIndex}`}
            data-testid="preferences-typography-preview"
            data-page-transition={pageTransition}
            style={{
              fontSize: `${fontSize}px`,
              lineHeight,
              filter: brightness < 100 ? `brightness(${brightness / 100})` : undefined,
            }}
            className={`relative z-10 p-4 rounded-xl border transition-colors duration-150 ${previewSurfaceClass} ${fontClass} ${specimenTransitionClass}`.trim()}
          >
            {pageLayout === 'spread' && readingMode === 'paginated' ? (
              <div
                data-testid="preferences-spread-preview"
                className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 relative select-none"
              >
                <div
                  aria-hidden="true"
                  className={`hidden sm:block pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-px opacity-45 border-r ${previewTheme.border}`}
                />
                <p className="min-w-0 sm:pr-1">{SPECIMEN_QUOTES[0]}</p>
                <p className="min-w-0 sm:pl-1 pt-3 border-t sm:border-t-0 sm:pt-0 border-border/50">{SPECIMEN_QUOTES[1]}</p>
              </div>
            ) : (
              <p className="select-none">{SPECIMEN_QUOTES[specimenIndex]}</p>
            )}
          </div>
        </div>
      </div>

      {/* Typeface Family */}
      <div className="space-y-2">
        <span className="text-xs font-mono text-foreground font-bold block">
          Default Typeface
        </span>
        <SegmentedControl<ReaderFontFamily>
          value={fontFamily}
          onChange={onFontFamilyChange}
          ariaLabel="Default Typeface"
          className="grid grid-cols-3 gap-3"
          optionClassName="flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          activeClassName="bg-primary/10 border-primary text-primary shadow-xs"
          inactiveClassName="bg-muted/30 border-border hover:bg-muted text-muted-foreground"
          options={[
            { value: 'serif', label: <span>Serif</span>, className: 'font-serif' },
            { value: 'sans', label: <span>Sans</span>, className: 'font-sans' },
            { value: 'mono', label: <span>Mono</span>, className: 'font-mono' },
          ]}
        />
      </div>

      {/* Font Size & Line Spacing Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Font Size */}
        <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-foreground">Font Size</span>
            <span
              data-testid="preferences-font-size-value"
              className="text-[11px] font-mono font-bold text-primary"
            >
              {fontSize}px
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onFontSizeChange(Math.max(READER_FONT_CONFIG.MIN_SIZE, fontSize - 2))
              }
              disabled={fontSize <= READER_FONT_CONFIG.MIN_SIZE}
              aria-label="Decrease default font size"
              className="flex-1 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-mono font-bold text-foreground disabled:opacity-40 cursor-pointer transition-colors"
            >
              A-
            </button>
            <button
              type="button"
              onClick={() =>
                onFontSizeChange(Math.min(READER_FONT_CONFIG.MAX_SIZE, fontSize + 2))
              }
              disabled={fontSize >= READER_FONT_CONFIG.MAX_SIZE}
              aria-label="Increase default font size"
              className="flex-1 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-mono font-bold text-foreground disabled:opacity-40 cursor-pointer transition-colors"
            >
              A+
            </button>
          </div>
          <SegmentedControl<number>
            value={fontSize}
            onChange={onFontSizeChange}
            ariaLabel="Preset font sizes"
            className="grid grid-cols-3 gap-1.5"
            optionClassName="py-1 rounded-md border text-[10px] font-mono transition-colors cursor-pointer"
            activeClassName="bg-primary/10 border-primary text-primary font-bold"
            inactiveClassName="bg-card border-border text-muted-foreground hover:text-foreground"
            options={READER_FONT_CONFIG.PRESET_SIZES.map((preset) => ({
              value: preset,
              label: `${preset}px`,
            }))}
          />
        </div>

        {/* Line Spacing */}
        <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono font-bold text-foreground">Line Spacing</span>
            <span
              data-testid="preferences-line-height-value"
              className="text-[11px] font-mono font-bold text-primary"
            >
              {lineHeight.toFixed(2)}x
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onLineHeightChange(Math.max(1.2, Number((lineHeight - 0.1).toFixed(2))))
              }
              disabled={lineHeight <= 1.2}
              aria-label="Decrease default line spacing"
              className="flex-1 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-mono font-bold text-foreground disabled:opacity-40 cursor-pointer transition-colors"
            >
              Tighter
            </button>
            <button
              type="button"
              onClick={() =>
                onLineHeightChange(Math.min(2.6, Number((lineHeight + 0.1).toFixed(2))))
              }
              disabled={lineHeight >= 2.6}
              aria-label="Increase default line spacing"
              className="flex-1 py-1.5 rounded-lg border border-border bg-card hover:bg-muted text-xs font-mono font-bold text-foreground disabled:opacity-40 cursor-pointer transition-colors"
            >
              Wider
            </button>
          </div>
          <SegmentedControl<number>
            value={lineHeight}
            onChange={onLineHeightChange}
            ariaLabel="Preset line spacing"
            isSelected={(preset) => Math.abs(lineHeight - preset) < 0.03}
            className="grid grid-cols-3 gap-1.5"
            optionClassName="py-1 rounded-md border text-[10px] font-mono transition-colors cursor-pointer"
            activeClassName="bg-primary/10 border-primary text-primary font-bold"
            inactiveClassName="bg-card border-border text-muted-foreground hover:text-foreground"
            options={LINE_HEIGHT_PRESETS.map((preset) => ({
              value: preset,
              label: `${preset}x`,
            }))}
          />
        </div>
      </div>

      {/* Page Brightness */}
      <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="preferences-brightness-slider"
            className="text-xs font-mono font-bold text-foreground flex items-center gap-1.5"
          >
            <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Default Page Brightness</span>
          </label>
          <span
            data-testid="preferences-brightness-value"
            className="text-[11px] font-mono font-bold text-primary"
          >
            {brightness}%
          </span>
        </div>
        <input
          id="preferences-brightness-slider"
          type="range"
          min={READER_FONT_CONFIG.MIN_BRIGHTNESS}
          max={READER_FONT_CONFIG.MAX_BRIGHTNESS}
          step={5}
          value={brightness}
          onChange={(e) => onBrightnessChange(Number(e.target.value))}
          aria-label="Default Page Brightness"
          className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-amber-500 bg-border"
        />
        <SegmentedControl<number>
          value={brightness}
          onChange={onBrightnessChange}
          ariaLabel="Preset page brightness"
          className="grid grid-cols-3 gap-1.5"
          optionClassName="py-1 rounded-md border text-[10px] font-mono transition-colors cursor-pointer"
          activeClassName="bg-primary/10 border-primary text-primary font-bold"
          inactiveClassName="bg-card border-border text-muted-foreground hover:text-foreground"
          options={READER_FONT_CONFIG.PRESET_BRIGHTNESS.map((preset) => ({
            value: preset,
            label: `${preset}%`,
          }))}
        />
      </div>

      {/* Reading Flow Mode & Page Column Width */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Reading Mode */}
        <div className="space-y-2">
          <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
            <AlignLeft className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Default Reading Flow</span>
          </span>
          <SegmentedControl<ReaderReadingMode>
            value={readingMode}
            onChange={onReadingModeChange}
            ariaLabel="Default Reading Flow"
            className="grid grid-cols-2 gap-2.5"
            optionClassName="p-2.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer"
            activeClassName="bg-primary/10 border-primary text-primary shadow-xs"
            inactiveClassName="bg-muted/30 border-border hover:bg-muted text-muted-foreground"
            options={[
              { value: 'paginated', label: 'Paged' },
              { value: 'scroll', label: 'Scroll' },
            ]}
          />
        </div>

        {/* Column Width */}
        <div className="space-y-2">
          <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
            <Columns className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Default Page Width</span>
          </span>
          <SegmentedControl<ReaderColumnWidth>
            value={columnWidth}
            onChange={onColumnWidthChange}
            ariaLabel="Default Page Width"
            className="grid grid-cols-3 gap-2"
            optionClassName="p-2.5 rounded-xl border text-xs font-mono font-bold capitalize transition-colors cursor-pointer"
            activeClassName="bg-primary/10 border-primary text-primary shadow-xs"
            inactiveClassName="bg-muted/30 border-border hover:bg-muted text-muted-foreground"
            options={(['narrow', 'normal', 'wide'] as const).map((w) => ({
              value: w,
              label: w,
            }))}
          />
        </div>
      </div>

      {/* Default Page Layout */}
      {onPageLayoutChange && (
        <div className="space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Default Page Layout</span>
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              {pageLayout === 'spread'
                ? 'Open-Book Spread (>= 1024px)'
                : 'Single Column'}
            </span>
          </div>
          <SegmentedControl<ReaderPageLayout>
            value={pageLayout}
            onChange={onPageLayoutChange}
            ariaLabel="Default Page Layout"
            className="grid grid-cols-2 gap-2.5"
            optionClassName="p-2.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer"
            activeClassName="bg-primary/10 border-primary text-primary shadow-xs"
            inactiveClassName="bg-muted/30 border-border hover:bg-muted text-muted-foreground"
            options={[
              { value: 'single', label: 'Single Page' },
              { value: 'spread', label: '2-Page Spread' },
            ]}
          />
          <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
            {readingMode === 'scroll'
              ? 'Applies when reading in Paged flow on wide desktop or landscape tablet screens.'
              : 'Displays two facing pages side by side on screens 1024px and wider. Automatically falls back to single page on smaller screens.'}
          </p>
        </div>
      )}

      {/* Default Page Turn Animation */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Default Page Turn Animation</span>
          </span>
          <span className="text-[11px] font-mono text-muted-foreground">
            {pageTransition === '3d'
              ? '3D Paper Curl'
              : pageTransition === 'fade'
                ? '180ms Crossfade'
                : 'Instant (No Motion)'}
          </span>
        </div>
        <SegmentedControl<ReaderPageTransition>
          value={pageTransition}
          onChange={onPageTransitionChange}
          ariaLabel="Default Page Turn Animation"
          className="grid grid-cols-3 gap-2.5"
          optionClassName="p-2.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer"
          activeClassName="bg-primary/10 border-primary text-primary shadow-xs"
          inactiveClassName="bg-muted/30 border-border hover:bg-muted text-muted-foreground"
          options={[
            { value: '3d', label: '3D Flip' },
            { value: 'fade', label: 'Fade' },
            { value: 'off', label: 'Off' },
          ]}
        />
        <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
          {readingMode === 'scroll'
            ? 'Applies when reading in Paged flow; chapter changes in Scroll flow use subtle fades.'
            : 'Choose tactile 3D page-turning physics, a lightweight opacity fade, or instant zero-motion swaps. OS Reduced Motion is always honored.'}
        </p>
      </div>

      {/* Symposium Spoiler Shield */}
      <div className="space-y-3 pt-4 border-t border-border">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Symposium Spoiler Shield</span>
          </span>
          <span className="text-[11px] font-mono text-muted-foreground">
            {spoilerShieldEnabled ? 'Spoiler Shield Active' : 'All Marginalia Visible'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Symposium Spoiler Shield">
          <button
            type="button"
            aria-pressed={spoilerShieldEnabled}
            onClick={() => onSpoilerShieldChange(true)}
            className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
              spoilerShieldEnabled
                ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-mono font-bold text-foreground">
                Shield Active (Hide Ahead)
              </span>
              {spoilerShieldEnabled && <Check className="w-4 h-4 text-primary" />}
            </div>
            <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
              Conceals Fellow Scholars&apos; shared highlights and notes located beyond your current chapter.
            </p>
          </button>

          <button
            type="button"
            aria-pressed={!spoilerShieldEnabled}
            onClick={() => onSpoilerShieldChange(false)}
            className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
              !spoilerShieldEnabled
                ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-mono font-bold text-foreground">
                Show All Marginalia
              </span>
              {!spoilerShieldEnabled && <Check className="w-4 h-4 text-primary" />}
            </div>
            <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
              Displays all shared Symposium notes throughout the book regardless of your current reading position.
            </p>
          </button>
        </div>
      </div>

      {/* Exit Bookmark Reminder Prompt */}
      {onExitBookmarkReminderChange && (
        <div className="space-y-3 pt-4 border-t border-border">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <span className="text-xs font-mono text-foreground font-bold flex items-center gap-1.5">
              <Bookmark className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Exit Bookmark Prompt</span>
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              {exitBookmarkReminderEnabled ? 'Prompt on Exit Enabled' : 'Silent Immediate Exit'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3" role="group" aria-label="Exit Bookmark Prompt">
            <button
              type="button"
              aria-pressed={exitBookmarkReminderEnabled}
              onClick={() => onExitBookmarkReminderChange(true)}
              data-testid="exit-bookmark-prompt-enabled-btn"
              className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                exitBookmarkReminderEnabled
                  ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                  : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-mono font-bold text-foreground">
                  Ask Before Closing
                </span>
                {exitBookmarkReminderEnabled && <Check className="w-4 h-4 text-primary" />}
              </div>
              <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
                Reminds you to pin a line ribbon bookmark on the left margin, or choose whether to keep exploratory volumes in your Bookmarks ledger.
              </p>
            </button>

            <button
              type="button"
              aria-pressed={!exitBookmarkReminderEnabled}
              onClick={() => onExitBookmarkReminderChange(false)}
              data-testid="exit-bookmark-prompt-disabled-btn"
              className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                !exitBookmarkReminderEnabled
                  ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                  : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
              }`}
            >
              <div className="flex items-center justify-between w-full">
                <span className="text-xs font-mono font-bold text-foreground">
                  Silent Close
                </span>
                {!exitBookmarkReminderEnabled && <Check className="w-4 h-4 text-primary" />}
              </div>
              <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
                Closes the reader immediately without prompting. Automatically keeps bookmarks for sessions reading 3 or more pages.
              </p>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

