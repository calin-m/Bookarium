'use client';

import React from 'react';
import { Type, AlignLeft, Columns, Undo2, RotateCcw } from 'lucide-react';
import type {
  ReaderTheme,
  ReaderFontFamily,
  ReaderPageLayout,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import { getReaderTheme, READER_FONT_FAMILY_CLASS } from '@/config/reader-themes';
import {
  READER_FONT_CONFIG,
  READER_PAGE_LAYOUT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
} from '@/config/reader-config';
import { ReaderDrawerShell } from './ReaderDrawerShell';
import { ReaderSliderWithPresets } from './ReaderSliderWithPresets';
import { ThemeIcon } from '@/components/ui/ThemeIcon';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Switch } from '@/components/ui/Switch';

export interface ReaderControlsProps {
  isOpen: boolean;
  onClose: () => void;
  fontSize: number;
  onFontSizeChange: (size: number) => void;
  lineHeight: number;
  onLineHeightChange: (height: number) => void;
  fontFamily: ReaderFontFamily;
  onFontFamilyChange: (family: ReaderFontFamily) => void;
  theme: ReaderTheme;
  onThemeChange: (theme: ReaderTheme) => void;
  brightness?: number;
  onBrightnessChange?: (brightness: number) => void;
  readingMode: 'paginated' | 'scroll';
  onReadingModeChange: (mode: 'paginated' | 'scroll') => void;
  columnWidth: 'narrow' | 'normal' | 'wide';
  onColumnWidthChange: (width: 'narrow' | 'normal' | 'wide') => void;
  pageTransition?: ReaderPageTransition;
  onPageTransitionChange?: (mode: ReaderPageTransition) => void;
  pageLayout?: ReaderPageLayout;
  onPageLayoutChange?: (layout: ReaderPageLayout) => void;
  isSpreadViewport?: boolean;
  isSpreadActive?: boolean;
  isRichMode?: boolean;
  hasCustomDefaults?: boolean;
  isAtCustomDefaults?: boolean;
  isAtFactoryDefaults?: boolean;
  onRevertToCustomDefaults?: () => void;
  onResetToFactoryDefaults?: () => void;
  exitBookmarkReminderEnabled?: boolean;
  onExitBookmarkReminderChange?: (enabled: boolean) => void;
  singleKeyShortcutsEnabled?: boolean;
  onSingleKeyShortcutsChange?: (enabled: boolean) => void;
}

export const ReaderControls: React.FC<ReaderControlsProps> = ({
  isOpen,
  onClose,
  fontSize,
  onFontSizeChange,
  lineHeight,
  onLineHeightChange,
  fontFamily,
  onFontFamilyChange,
  theme,
  onThemeChange,
  brightness = READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
  onBrightnessChange,
  readingMode,
  onReadingModeChange,
  columnWidth,
  onColumnWidthChange,
  pageTransition = READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  onPageTransitionChange,
  pageLayout = READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
  onPageLayoutChange,
  isSpreadViewport = false,
  isSpreadActive = false,
  isRichMode = false,
  hasCustomDefaults = false,
  isAtCustomDefaults = false,
  isAtFactoryDefaults = false,
  onRevertToCustomDefaults,
  onResetToFactoryDefaults,
  exitBookmarkReminderEnabled = true,
  onExitBookmarkReminderChange,
  singleKeyShortcutsEnabled = true,
  onSingleKeyShortcutsChange,
}) => {
  const activeTheme = getReaderTheme(theme);

  return (
    <ReaderDrawerShell
      isOpen={isOpen}
      onClose={onClose}
      title="Typography & Reading Mode"
      titleIcon={
        <Type className={`w-4 h-4 ${activeTheme.iconAccent}`} />
      }
      theme={theme}
      ariaLabel="Reading Controls"
      closeAriaLabel="Close Appearance Controls"
      backdropTestId="controls-backdrop"
      role="dialog"
    >

      <div className={`flex-1 min-h-0 overflow-y-auto pr-0.5 space-y-3 text-xs font-mono ${activeTheme.scrollbarClass}`}>
        {/* Surface Theme */}
        <div>
          <span className={`block ${activeTheme.textMuted} mb-1.5 uppercase tracking-wider text-[10px]`}>
            Reading Surface
          </span>
          <SegmentedControl<ReaderTheme>
            value={theme}
            onChange={onThemeChange}
            ariaLabel="Reading surface theme"
            className="grid grid-cols-3 gap-2"
            optionClassName="p-2 rounded-lg border flex items-center justify-center gap-1.5 transition-colors"
            inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
            options={[
              {
                value: 'light',
                icon: <ThemeIcon theme="light" className="w-3.5 h-3.5" tone="surface-light" />,
                label: 'Light',
                activeClassName: `${activeTheme.activePill} border-primary-600 font-bold shadow-xs`,
              },
              {
                value: 'sepia',
                icon: <ThemeIcon theme="sepia" className="w-3.5 h-3.5" tone="surface-light" />,
                label: 'Sepia',
                activeClassName: `${activeTheme.activePill} border-[#f59e0b] font-bold shadow-xs`,
              },
              {
                value: 'dark',
                icon: <ThemeIcon theme="dark" className="w-3.5 h-3.5" tone="surface-light" />,
                label: 'Dark',
                activeClassName: `${activeTheme.activePill} border-primary-500 font-bold shadow-xs`,
              },
            ]}
          />
        </div>

        {/* Page Brightness (Google Play Books Style) */}
        <ReaderSliderWithPresets
          theme={theme}
          activeTheme={activeTheme}
          label="Page Brightness"
          sliderId="reader-brightness-slider"
          labelIcon={<ThemeIcon theme="light" className="w-3 h-3" />}
          valueLabel={`${brightness}%`}
          valueTestId="reader-brightness-value"
          min={READER_FONT_CONFIG.MIN_BRIGHTNESS}
          max={READER_FONT_CONFIG.MAX_BRIGHTNESS}
          step="5"
          value={brightness}
          ariaLabel="Page brightness percentage"
          presets={READER_FONT_CONFIG.PRESET_BRIGHTNESS}
          formatPresetLabel={(b) => `${b}%`}
          onChange={(b) => onBrightnessChange?.(b)}
        />

        {/* Font Family */}
        <div>
          <span className={`block ${activeTheme.textMuted} mb-2 uppercase tracking-wider text-[10px]`}>
            Typeface
          </span>
          <SegmentedControl<ReaderFontFamily>
            value={fontFamily}
            onChange={onFontFamilyChange}
            ariaLabel="Typeface"
            className="grid grid-cols-3 gap-2"
            optionClassName="p-2 rounded-lg border text-sm capitalize transition-colors"
            activeClassName={`${activeTheme.activePill} ${
              theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'
            } font-bold shadow-xs`}
            inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
            options={(['serif', 'sans', 'mono'] as const).map((fam) => ({
              value: fam,
              label: fam.charAt(0).toUpperCase() + fam.slice(1),
              ariaLabel: `Font family ${fam}`,
              className: READER_FONT_FAMILY_CLASS[fam] ?? 'font-sans',
            }))}
          />
        </div>

        {/* Font Size & Line Height Sliders */}
        <div className="grid grid-cols-2 gap-4">
          <ReaderSliderWithPresets
            theme={theme}
            activeTheme={activeTheme}
            label="Size"
            valueLabel={`${fontSize}px`}
            min={READER_FONT_CONFIG.MIN_SIZE}
            max={READER_FONT_CONFIG.MAX_SIZE}
            step="1"
            value={fontSize}
            ariaLabel="Font size in pixels"
            presets={READER_FONT_CONFIG.PRESET_SIZES}
            formatPresetLabel={(s) => `${s}px`}
            emitAriaPressed={false}
            onChange={onFontSizeChange}
          />

          <ReaderSliderWithPresets
            theme={theme}
            activeTheme={activeTheme}
            label="Line Spacing"
            valueLabel={lineHeight}
            min="1.2"
            max="2.6"
            step="0.1"
            value={lineHeight}
            ariaLabel="Line height spacing"
            presets={[1.4, 1.8, 2.2]}
            emitAriaPressed={false}
            onChange={onLineHeightChange}
          />
        </div>

        {/* Reading Mode & Page Width */}
        <div className={`pt-3 border-t ${activeTheme.border} grid grid-cols-2 gap-3`}>
          <div>
            <span className={`block ${activeTheme.textMuted} mb-1.5 uppercase text-[10px]`}>Paging</span>
            <SegmentedControl<'paginated' | 'scroll'>
              value={readingMode}
              onChange={onReadingModeChange}
              ariaLabel="Reading mode"
              className="grid grid-cols-2 gap-1"
              optionClassName="p-1.5 rounded text-[11px] border flex items-center justify-center gap-1 transition-colors"
              activeClassName={`${activeTheme.activePill} ${
                theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'
              } font-bold shadow-xs`}
              inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
              options={[
                { value: 'paginated', icon: <Columns className="w-3 h-3" />, label: 'Page' },
                { value: 'scroll', icon: <AlignLeft className="w-3 h-3" />, label: 'Scroll' },
              ]}
            />
          </div>

          <div>
            <span className={`block ${activeTheme.textMuted} mb-1.5 uppercase text-[10px]`}>Width</span>
            <SegmentedControl<'narrow' | 'normal' | 'wide'>
              value={columnWidth}
              onChange={onColumnWidthChange}
              ariaLabel="Column width"
              className="grid grid-cols-3 gap-1"
              optionClassName="py-1.5 px-1 rounded text-[10px] sm:text-[11px] font-mono border capitalize text-center transition-colors"
              activeClassName={`${activeTheme.activePill} ${
                theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'
              } font-bold shadow-xs`}
              inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
              options={(['narrow', 'normal', 'wide'] as const).map((w) => ({
                value: w,
                label: w.charAt(0).toUpperCase() + w.slice(1),
              }))}
            />
          </div>
        </div>

        {/* Page Layout (Single / 2-Page Spread) */}
        {onPageLayoutChange && (
          <div className={`pt-3 border-t ${activeTheme.border}`}>
            <div className="flex items-center justify-between mb-1.5">
              <span className={`block ${activeTheme.textMuted} uppercase text-[10px]`}>
                Page Layout
              </span>
              {readingMode === 'scroll' ? (
                <span className={`text-[10px] ${activeTheme.textMuted}`}>Paged mode</span>
              ) : !isSpreadViewport ? (
                <span className={`text-[10px] ${activeTheme.textMuted}`}>
                  Active on screens &gt;= 1024px
                </span>
              ) : null}
            </div>
            <div data-testid="reader-layout-control">
              <SegmentedControl<ReaderPageLayout>
                value={pageLayout}
                onChange={onPageLayoutChange}
                ariaLabel="Page layout mode"
                className="grid grid-cols-2 gap-1.5"
                optionClassName="py-1.5 px-2 rounded text-[11px] font-mono border text-center transition-colors"
                activeClassName={`${activeTheme.activePill} ${
                  theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'
                } font-bold shadow-xs`}
                inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
                options={[
                  { value: 'single', label: 'Single' },
                  { value: 'spread', label: '2-Page' },
                ]}
              />
            </div>
          </div>
        )}

        {/* Page Turn Animation */}
        {onPageTransitionChange && (
          <div className={`pt-3 border-t ${activeTheme.border}`}>
            <div className="flex items-center justify-between mb-1.5">
              <span className={`block ${activeTheme.textMuted} uppercase text-[10px]`}>
                Page Turn
              </span>
              {readingMode === 'scroll' ? (
                <span className={`text-[10px] ${activeTheme.textMuted}`}>Paged mode</span>
              ) : isSpreadActive && pageTransition === '3d' ? (
                <span className={`text-[10px] ${activeTheme.textMuted}`}>
                  Fade in 2-page spread
                </span>
              ) : isRichMode && pageTransition === '3d' ? (
                <span className={`text-[10px] ${activeTheme.textMuted}`}>
                  Fade on illustrated editions
                </span>
              ) : null}
            </div>
            <SegmentedControl<ReaderPageTransition>
              value={pageTransition}
              onChange={onPageTransitionChange}
              ariaLabel="Page turn animation"
              className="grid grid-cols-3 gap-1.5"
              optionClassName="py-1.5 px-2 rounded text-[11px] font-mono border text-center transition-colors"
              activeClassName={`${activeTheme.activePill} ${
                theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600 dark:border-primary-500/70'
              } font-bold shadow-xs`}
              inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
              options={[
                { value: '3d', label: '3D Flip' },
                { value: 'fade', label: 'Fade' },
                { value: 'off', label: 'Off' },
              ]}
            />
          </div>
        )}

        {/* Reading Behavior & Exit Reminder */}
        {onExitBookmarkReminderChange && (
          <div className={`pt-3 border-t ${activeTheme.border} flex items-center justify-between gap-3`}>
            <div>
              <span className="block font-medium text-[11px] text-inherit">
                Exit Bookmark Prompt
              </span>
              <span className={`block text-[10px] ${activeTheme.textMuted} leading-tight`}>
                Remind to set line ribbon or keep in Bookmarks when closing
              </span>
            </div>
            <Switch
              mode="button"
              checked={exitBookmarkReminderEnabled}
              onCheckedChange={onExitBookmarkReminderChange}
              ariaLabel="Toggle Exit Bookmark Prompt"
              dataTestId="reader-toggle-exit-bookmark-prompt"
              className={
                exitBookmarkReminderEnabled
                  ? theme === 'sepia'
                    ? 'bg-[#f59e0b]'
                    : 'bg-primary'
                  : 'bg-muted-foreground/30'
              }
            />
          </div>
        )}

        {/* WCAG 2.1.4 Single-Key Shortcut Opt-Out */}
        {onSingleKeyShortcutsChange && (
          <div className={`pt-3 border-t ${activeTheme.border} flex items-center justify-between gap-3`}>
            <div>
              <span className="block font-medium text-[11px] text-inherit">
                Quick / Search Shortcut
              </span>
              <span className={`block text-[10px] ${activeTheme.textMuted} leading-tight`}>
                Allow pressing &ldquo;/&rdquo; to open search (Ctrl/Cmd+F stays active)
              </span>
            </div>
            <Switch
              mode="button"
              checked={singleKeyShortcutsEnabled}
              onCheckedChange={onSingleKeyShortcutsChange}
              ariaLabel="Toggle Quick Slash Search Shortcut"
              dataTestId="reader-toggle-single-key-shortcuts"
              className={
                singleKeyShortcutsEnabled
                  ? theme === 'sepia'
                    ? 'bg-[#f59e0b]'
                    : 'bg-primary'
                  : 'bg-muted-foreground/30'
              }
            />
          </div>
        )}

        {/* Preset & Factory Reset Footer */}
        {(onRevertToCustomDefaults || onResetToFactoryDefaults) && (
          <div className={`pt-3 border-t ${activeTheme.border} flex items-center justify-between gap-2`}>
            {hasCustomDefaults && onRevertToCustomDefaults && (
              <button
                type="button"
                data-testid="reader-revert-custom-defaults-btn"
                onClick={onRevertToCustomDefaults}
                disabled={isAtCustomDefaults}
                className={`flex-1 py-1.5 px-2.5 rounded-lg border text-[10px] font-mono font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${activeTheme.pill} ${activeTheme.inactivePill}`}
              >
                <Undo2 className="w-3 h-3 shrink-0" />
                <span>My Default</span>
              </button>
            )}
            {onResetToFactoryDefaults && (
              <button
                type="button"
                data-testid="reader-reset-factory-defaults-btn"
                onClick={onResetToFactoryDefaults}
                disabled={isAtFactoryDefaults}
                className={`flex-1 py-1.5 px-2.5 rounded-lg border text-[10px] font-mono font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default ${activeTheme.pill} ${activeTheme.inactivePill}`}
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Factory Reset</span>
              </button>
            )}
          </div>
        )}
      </div>
    </ReaderDrawerShell>
  );
};
