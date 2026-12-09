'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Check,
  BookmarkCheck,
  RotateCcw,
  Undo2,
} from 'lucide-react';
import { ThemeIcon } from '@/components/ui/ThemeIcon';
import {
  READER_FONT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
} from '@/config/reader-config';
import type { AppTheme } from '@/stores/useThemeStore';
import type { OfflineStorageLimitPreset } from '@/stores/usePreferencesStore';
import type {
  ReaderFontFamily,
  ReaderReadingMode,
  ReaderColumnWidth,
  ReaderPageTransition,
} from '@/stores/useReaderStore';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { AccountNarrationSubPanel } from './AccountNarrationSubPanel';
import { AccountTypographySubPanel } from './AccountTypographySubPanel';

export interface AccountPreferencesSectionProps {
  theme: AppTheme;
  onThemeChange: (theme: AppTheme) => void;
  stickyScrollEnabled: boolean;
  onStickyScrollChange: (enabled: boolean) => void;

  // Reader Typography, Layout & Marginalia Defaults
  fontFamily?: ReaderFontFamily;
  onFontFamilyChange?: (family: ReaderFontFamily) => void;
  fontSize?: number;
  onFontSizeChange?: (size: number) => void;
  lineHeight?: number;
  onLineHeightChange?: (height: number) => void;
  brightness?: number;
  onBrightnessChange?: (brightness: number) => void;
  readingMode?: ReaderReadingMode;
  onReadingModeChange?: (mode: ReaderReadingMode) => void;
  columnWidth?: ReaderColumnWidth;
  onColumnWidthChange?: (width: ReaderColumnWidth) => void;
  pageTransition?: ReaderPageTransition;
  onPageTransitionChange?: (transition: ReaderPageTransition) => void;
  spoilerShieldEnabled?: boolean;
  onSpoilerShieldChange?: (enabled: boolean) => void;
  exitBookmarkReminderEnabled?: boolean;
  onExitBookmarkReminderChange?: (enabled: boolean) => void;

  // Read-Aloud & Audio Narration Preferences
  speechRate: number;
  onSpeechRateChange: (rate: number) => void;
  speechVoiceURI: string | null;
  onSpeechVoiceChange: (voiceURI: string | null) => void;
  speechAutoPageAdvance: boolean;
  onSpeechAutoPageAdvanceChange: (enabled: boolean) => void;
  speechHighlightEnabled: boolean;
  onSpeechHighlightEnabledChange: (enabled: boolean) => void;
  onResetSpeechPreferences?: () => void;

  // Device-Local Offline Storage Cap
  offlineStorageLimitMb?: OfflineStorageLimitPreset;
  onOfflineStorageLimitChange?: (limit: OfflineStorageLimitPreset) => void;
  offlineUsageBytes?: number;
  offlineBookCount?: number;

  // Custom Default Preset & Factory Reset Controls
  hasCustomDefaults?: boolean;
  isAtCustomDefaults?: boolean;
  isAtFactoryDefaults?: boolean;
  onSaveCustomDefaults?: () => void;
  onRevertToCustomDefaults?: () => void;
  onResetToFactoryDefaults?: () => void;
}

export const AccountPreferencesSection: React.FC<AccountPreferencesSectionProps> = ({
  theme,
  onThemeChange,
  stickyScrollEnabled,
  onStickyScrollChange,
  fontFamily = 'serif',
  onFontFamilyChange = () => {},
  fontSize = READER_FONT_CONFIG.DEFAULT_SIZE,
  onFontSizeChange = () => {},
  lineHeight = READER_FONT_CONFIG.DEFAULT_LINE_HEIGHT,
  onLineHeightChange = () => {},
  brightness = READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
  onBrightnessChange = () => {},
  readingMode = 'paginated',
  onReadingModeChange = () => {},
  columnWidth = 'wide',
  onColumnWidthChange = () => {},
  pageTransition = READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  onPageTransitionChange = () => {},
  spoilerShieldEnabled = true,
  onSpoilerShieldChange = () => {},
  exitBookmarkReminderEnabled = true,
  onExitBookmarkReminderChange,
  speechRate,
  onSpeechRateChange,
  speechVoiceURI,
  onSpeechVoiceChange,
  speechAutoPageAdvance,
  onSpeechAutoPageAdvanceChange,
  speechHighlightEnabled,
  onSpeechHighlightEnabledChange,
  onResetSpeechPreferences,
  offlineStorageLimitMb = 100,
  onOfflineStorageLimitChange,
  offlineUsageBytes = 0,
  offlineBookCount = 0,
  hasCustomDefaults = false,
  isAtCustomDefaults = false,
  isAtFactoryDefaults = false,
  onSaveCustomDefaults,
  onRevertToCustomDefaults,
  onResetToFactoryDefaults,
}) => {
  const [isFactoryResetModalOpen, setIsFactoryResetModalOpen] = useState(false);
  const [savedNoticeVisible, setSavedNoticeVisible] = useState(false);
  const savedNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedNoticeTimerRef.current !== null) {
        clearTimeout(savedNoticeTimerRef.current);
        savedNoticeTimerRef.current = null;
      }
    };
  }, []);

  const handleSaveCustomPreset = () => {
    onSaveCustomDefaults?.();
    setSavedNoticeVisible(true);
    if (savedNoticeTimerRef.current !== null) {
      clearTimeout(savedNoticeTimerRef.current);
    }
    savedNoticeTimerRef.current = setTimeout(() => {
      savedNoticeTimerRef.current = null;
      setSavedNoticeVisible(false);
    }, 2200);
  };

  const presetStatusLabel =
    hasCustomDefaults && isAtCustomDefaults
      ? 'My Default Active'
      : isAtFactoryDefaults
        ? 'Factory Defaults'
        : 'Custom Modified';

  return (
    <div className="space-y-6">
      {/* Unified Studio Header & Custom Preset Toolbar + Appearance & Typography Card */}
      <div
        id="preferences-subpanel-appearance"
        className="bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-6"
      >
        {/* Header & Two-Tier Preset / Factory Reset Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-mono uppercase tracking-wider text-muted-foreground font-bold">
              Reading & Navigation Preferences
            </h2>
            <span
              data-testid="preferences-preset-status"
              className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border border-border bg-muted/50 text-foreground"
            >
              {presetStatusLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onSaveCustomDefaults && (
              <button
                type="button"
                data-testid="save-custom-defaults-btn"
                onClick={handleSaveCustomPreset}
                disabled={hasCustomDefaults && isAtCustomDefaults && !savedNoticeVisible}
                className="px-2.5 py-1.5 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary/20 text-[11px] font-mono font-bold text-primary flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default"
              >
                <BookmarkCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {savedNoticeVisible
                    ? 'Saved as Default!'
                    : hasCustomDefaults && isAtCustomDefaults
                      ? 'Saved as My Default'
                      : 'Save as My Default'}
                </span>
              </button>
            )}

            {hasCustomDefaults && onRevertToCustomDefaults && (
              <button
                type="button"
                data-testid="revert-custom-defaults-btn"
                onClick={onRevertToCustomDefaults}
                disabled={isAtCustomDefaults}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/40 hover:bg-muted text-[11px] font-mono font-bold text-foreground flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                <Undo2 className="w-3.5 h-3.5 shrink-0" />
                <span>Revert to My Default</span>
              </button>
            )}

            {onResetToFactoryDefaults && (
              <button
                type="button"
                data-testid="reset-factory-defaults-btn"
                onClick={() => setIsFactoryResetModalOpen(true)}
                disabled={isAtFactoryDefaults && !hasCustomDefaults}
                className="px-2.5 py-1.5 rounded-lg border border-border bg-muted/30 hover:bg-muted text-[11px] font-mono font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                <RotateCcw className="w-3 h-3 shrink-0" />
                <span>Factory Reset</span>
              </button>
            )}
          </div>
        </div>

        <div className="space-y-6">
          {/* Theme Atmosphere */}
          <div className="space-y-3">
            <label className="text-xs font-mono text-foreground font-bold block">
              Default Reading Atmosphere & Theme
            </label>
            <div className="grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => onThemeChange('light')}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-mono font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  theme === 'light'
                    ? 'bg-primary/10 border-primary text-primary shadow-xs'
                    : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
                }`}
              >
                <ThemeIcon theme="light" className="w-4 h-4 shrink-0" tone="surface" />
                <span>Light</span>
              </button>

              <button
                type="button"
                onClick={() => onThemeChange('sepia')}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-mono font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  theme === 'sepia'
                    ? 'bg-amber-500/15 border-amber-500 text-amber-500 dark:text-amber-400 shadow-xs'
                    : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
                }`}
              >
                <ThemeIcon theme="sepia" className="w-4 h-4 shrink-0" tone="surface" />
                <span>Sepia</span>
              </button>

              <button
                type="button"
                onClick={() => onThemeChange('dark')}
                className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-mono font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  theme === 'dark'
                    ? 'bg-primary/10 border-primary text-primary shadow-xs'
                    : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
                }`}
              >
                <ThemeIcon theme="dark" className="w-4 h-4 shrink-0" tone="surface" />
                <span>Dark</span>
              </button>
            </div>
          </div>

          {/* Navigation Sticky Mode */}
          <div className="space-y-3 pt-4 border-t border-border">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <label className="text-xs font-mono text-foreground font-bold block">
                Navigation & Sticky Scroll
              </label>
              <span className="text-[11px] font-mono text-muted-foreground">
                {stickyScrollEnabled ? 'Smart Auto-Hide Active' : 'Always Fixed Active'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onStickyScrollChange(true)}
                className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  stickyScrollEnabled
                    ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                    : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-mono font-bold text-foreground">
                    Smart Auto-Hide
                  </span>
                  {stickyScrollEnabled && <Check className="w-4 h-4 text-primary" />}
                </div>
                <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
                  Directional scroll auto-hides headers during browsing and navigation to maximize readable space.
                </p>
              </button>

              <button
                type="button"
                onClick={() => onStickyScrollChange(false)}
                className={`flex flex-col items-start gap-1.5 p-4 rounded-xl border text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
                  !stickyScrollEnabled
                    ? 'bg-primary/10 border-primary text-foreground shadow-xs'
                    : 'bg-card border-border hover:bg-muted/60 text-muted-foreground'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-mono font-bold text-foreground">Always Fixed</span>
                  {!stickyScrollEnabled && <Check className="w-4 h-4 text-primary" />}
                </div>
                <p className="text-[11px] font-sans text-muted-foreground leading-relaxed">
                  Keeps navigation headers stationary at the top of your screen at all times.
                </p>
              </button>
            </div>
          </div>

          {/* Reader Typography, Layout & Marginalia Defaults */}
          <AccountTypographySubPanel
            theme={theme}
            fontFamily={fontFamily}
            onFontFamilyChange={onFontFamilyChange}
            fontSize={fontSize}
            onFontSizeChange={onFontSizeChange}
            lineHeight={lineHeight}
            onLineHeightChange={onLineHeightChange}
            brightness={brightness}
            onBrightnessChange={onBrightnessChange}
            readingMode={readingMode}
            onReadingModeChange={onReadingModeChange}
            columnWidth={columnWidth}
            onColumnWidthChange={onColumnWidthChange}
            pageTransition={pageTransition}
            onPageTransitionChange={onPageTransitionChange}
            spoilerShieldEnabled={spoilerShieldEnabled}
            onSpoilerShieldChange={onSpoilerShieldChange}
            exitBookmarkReminderEnabled={exitBookmarkReminderEnabled}
            onExitBookmarkReminderChange={onExitBookmarkReminderChange}
          />
        </div>
      </div>

      {/* Standalone Card: Read-Aloud Studio */}
      <div className="bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs">
        <AccountNarrationSubPanel
          isActive
          speechRate={speechRate}
          onSpeechRateChange={onSpeechRateChange}
          speechVoiceURI={speechVoiceURI}
          onSpeechVoiceChange={onSpeechVoiceChange}
          speechAutoPageAdvance={speechAutoPageAdvance}
          onSpeechAutoPageAdvanceChange={onSpeechAutoPageAdvanceChange}
          speechHighlightEnabled={speechHighlightEnabled}
          onSpeechHighlightEnabledChange={onSpeechHighlightEnabledChange}
          onResetSpeechPreferences={onResetSpeechPreferences}
        />
      </div>

      {/* Standalone Card: Device-Local Offline Cache Cap */}
      {onOfflineStorageLimitChange && (
        <div
          data-testid="offline-storage-limit-panel"
          className="bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-serif font-bold text-foreground">
                Offline Storage Limit (This Device)
              </h4>
              <p className="text-xs font-sans text-muted-foreground mt-0.5">
                Caps how much IndexedDB space offline books and archives may occupy on this browser without affecting other devices.
              </p>
            </div>
            <span className="text-xs font-mono text-muted-foreground shrink-0">
              {(offlineUsageBytes / (1024 * 1024)).toFixed(1)} MB /{' '}
              {offlineStorageLimitMb === null ? 'Browser Limit' : `${offlineStorageLimitMb} MB`} ({offlineBookCount}{' '}
              {offlineBookCount === 1 ? 'volume' : 'volumes'})
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {([50, 100, 250, 500, null] as OfflineStorageLimitPreset[]).map((preset) => {
              const isSelected = offlineStorageLimitMb === preset;
              const label = preset === null ? 'Browser Limit' : `${preset} MB`;
              return (
                <button
                  key={label}
                  type="button"
                  data-testid={`offline-limit-preset-${preset ?? 'unlimited'}`}
                  onClick={() => onOfflineStorageLimitChange(preset)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-primary/10 border-primary text-primary shadow-xs'
                      : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <ConfirmActionModal
        isOpen={isFactoryResetModalOpen}
        onClose={() => setIsFactoryResetModalOpen(false)}
        onConfirm={() => {
          setIsFactoryResetModalOpen(false);
          onResetToFactoryDefaults?.();
        }}
        title="Reset All Preferences"
        heading="Reset all reading & navigation preferences to factory defaults?"
        description="This will restore Bookarium's original defaults (Light theme, Serif 18px, 1.75x line spacing, 100% brightness, Paged flow, Wide column, 3D Flip page turn, Smart Auto-Hide, Spoiler Shield On, and 1x speech settings)."
        confirmLabel="Reset to Factory Defaults"
        icon={<RotateCcw className="w-5 h-5" />}
        modalTestId="reset-factory-preferences-modal"
        dialogTestId="reset-factory-preferences-dialog"
        cancelTestId="cancel-reset-factory-preferences-btn"
        confirmTestId="confirm-reset-factory-preferences-btn"
      />
    </div>
  );
};
