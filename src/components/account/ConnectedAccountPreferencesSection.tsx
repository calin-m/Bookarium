'use client';

/**
 * @module src/components/account/ConnectedAccountPreferencesSection
 * @scope Store-connected Account Preferences adapter synchronizing reader/speech/library-browsing preferences (`schedulePreferencesCloudSync`), custom preset snapshots, device-local `speechVoiceURI`, and device-local `offlineStorageLimitMb` quota telemetry.
 * @invariant Keep persisted cloud-synced reader, narration, and library-browsing preferences (20-key snapshot) aligned with `schedulePreferencesCloudSync()`, keep `speechVoiceURI` and `offlineStorageLimitMb` strictly device-local without scheduling cloud writes, derive effective `fontSize`/`pageTransition` fallbacks against `usePerformanceTier` before explicit customization, and bind `useOfflineBooks().storageQuota` directly.
 * @rationale Isolating granular Zustand `useShallow` store subscriptions inside this connector prevents preference adjustments from triggering full Account Hub re-renders.
 * @adr ADR-018, ADR-020, ADR-072, ADR-086, ADR-089, ADR-096
 */

import React, { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useHasMounted } from '@/hooks/useHasMounted';
import { useReaderStore } from '@/stores/useReaderStore';
import { useThemeStore, type AppTheme } from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { resolveDefaultPageTransition } from '@/config/reader-config';
import {
  arePreferencesEqual,
  getFactoryPreferences,
  resetAllPreferencesToFactoryDefaults,
  revertToCustomDefaults,
  saveCurrentAsCustomDefaults,
  schedulePreferencesCloudSync,
} from '@/lib/preferences-sync';
import { AccountPreferencesSection } from '@/components/account/AccountPreferencesSection';

export interface ConnectedAccountPreferencesSectionProps {
  onThemeChange?: (newTheme: AppTheme) => void;
}

/**
 * Self-contained Account Preferences connector isolating ~25 typography, reader,
 * and speech store subscriptions away from the root Account Hub shell.
 */
export const ConnectedAccountPreferencesSection: React.FC<
  ConnectedAccountPreferencesSectionProps
> = ({ onThemeChange }) => {
  const hasMounted = useHasMounted();
  const { spoilerShieldEnabled: rawSpoilerShieldEnabled, setSpoilerShieldEnabled } =
    useAnnotationStore(
      useShallow((s) => ({
        spoilerShieldEnabled: s.spoilerShieldEnabled,
        setSpoilerShieldEnabled: s.setSpoilerShieldEnabled,
      }))
    );
  const spoilerShieldEnabled = hasMounted ? rawSpoilerShieldEnabled : true;
  const {
    fontFamily,
    setFontFamily,
    rawFontSize,
    isFontSizeCustomized,
    setFontSize,
    lineHeight,
    setLineHeight,
    brightness,
    setBrightness,
    readingMode,
    setReadingMode,
    columnWidth,
    setColumnWidth,
    rawPageTransition,
    isPageTransitionCustomized,
    setPageTransition,
    pageLayout,
    setPageLayout,
    setReaderTheme,
  } = useReaderStore(
    useShallow((s) => ({
      fontFamily: s.fontFamily,
      setFontFamily: s.setFontFamily,
      rawFontSize: s.fontSize,
      isFontSizeCustomized: s.isFontSizeCustomized,
      setFontSize: s.setFontSize,
      lineHeight: s.lineHeight,
      setLineHeight: s.setLineHeight,
      brightness: s.brightness,
      setBrightness: s.setBrightness,
      readingMode: s.readingMode,
      setReadingMode: s.setReadingMode,
      columnWidth: s.columnWidth,
      setColumnWidth: s.setColumnWidth,
      rawPageTransition: s.pageTransition,
      isPageTransitionCustomized: s.isPageTransitionCustomized,
      setPageTransition: s.setPageTransition,
      pageLayout: s.pageLayout,
      setPageLayout: s.setPageLayout,
      setReaderTheme: s.setTheme,
    }))
  );

  const { tier: performanceTier } = usePerformanceTier();
  const fontSize = !isFontSizeCustomized ? getFactoryPreferences().fontSize : rawFontSize;
  const pageTransition = !isPageTransitionCustomized
    ? resolveDefaultPageTransition(performanceTier)
    : rawPageTransition;

  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const {
    stickyScrollEnabled,
    setStickyScrollEnabled,
    speechRate,
    setSpeechRate,
    speechVoiceURI,
    setSpeechVoiceURI,
    speechAutoPageAdvance,
    setSpeechAutoPageAdvance,
    speechHighlightEnabled,
    setSpeechHighlightEnabled,
    exitBookmarkReminderEnabled,
    setExitBookmarkReminderEnabled,
    bookshelfViewMode,
    setBookshelfViewMode,
    catalogViewMode,
    setCatalogViewMode,
    catalogPageSize,
    setCatalogPageSize,
    compendiumBrowseMode,
    setCompendiumBrowseMode,
    compendiumPageSize,
    setCompendiumPageSize,
    resetSpeechPreferences,
    offlineStorageLimitMb,
    setOfflineStorageLimitMb,
    customDefaults,
  } = usePreferencesStore(
    useShallow((s) => ({
      stickyScrollEnabled: s.stickyScrollEnabled,
      setStickyScrollEnabled: s.setStickyScrollEnabled,
      speechRate: s.speechRate,
      setSpeechRate: s.setSpeechRate,
      speechVoiceURI: s.speechVoiceURI,
      setSpeechVoiceURI: s.setSpeechVoiceURI,
      speechAutoPageAdvance: s.speechAutoPageAdvance,
      setSpeechAutoPageAdvance: s.setSpeechAutoPageAdvance,
      speechHighlightEnabled: s.speechHighlightEnabled,
      setSpeechHighlightEnabled: s.setSpeechHighlightEnabled,
      exitBookmarkReminderEnabled: s.exitBookmarkReminderEnabled,
      setExitBookmarkReminderEnabled: s.setExitBookmarkReminderEnabled,
      bookshelfViewMode: s.bookshelfViewMode,
      setBookshelfViewMode: s.setBookshelfViewMode,
      catalogViewMode: s.catalogViewMode,
      setCatalogViewMode: s.setCatalogViewMode,
      catalogPageSize: s.catalogPageSize,
      setCatalogPageSize: s.setCatalogPageSize,
      compendiumBrowseMode: s.compendiumBrowseMode,
      setCompendiumBrowseMode: s.setCompendiumBrowseMode,
      compendiumPageSize: s.compendiumPageSize,
      setCompendiumPageSize: s.setCompendiumPageSize,
      resetSpeechPreferences: s.resetSpeechPreferences,
      offlineStorageLimitMb: s.offlineStorageLimitMb,
      setOfflineStorageLimitMb: s.setOfflineStorageLimitMb,
      customDefaults: s.customDefaults,
    }))
  );
  const { offlineBookIds, offlineBooksBytes, storageQuota, requestPersistentStorage } =
    useOfflineBooks();

  const activePreferencesSnapshot = useMemo(
    () => ({
      theme,
      stickyScrollEnabled,
      fontFamily,
      fontSize,
      lineHeight,
      brightness,
      readingMode,
      columnWidth,
      pageLayout,
      pageTransition,
      spoilerShieldEnabled,
      speechRate,
      speechAutoPageAdvance,
      speechHighlightEnabled,
      exitBookmarkReminderEnabled,
      bookshelfViewMode,
      catalogViewMode,
      catalogPageSize,
      compendiumBrowseMode,
      compendiumPageSize,
    }),
    [
      theme,
      stickyScrollEnabled,
      fontFamily,
      fontSize,
      lineHeight,
      brightness,
      readingMode,
      columnWidth,
      pageLayout,
      pageTransition,
      spoilerShieldEnabled,
      speechRate,
      speechAutoPageAdvance,
      speechHighlightEnabled,
      exitBookmarkReminderEnabled,
      bookshelfViewMode,
      catalogViewMode,
      catalogPageSize,
      compendiumBrowseMode,
      compendiumPageSize,
    ]
  );

  const isAtFactoryDefaults = useMemo(
    () =>
      arePreferencesEqual(
        activePreferencesSnapshot,
        getFactoryPreferences(undefined, performanceTier)
      ),
    [activePreferencesSnapshot, performanceTier]
  );

  const isAtCustomDefaults = useMemo(
    () =>
      Boolean(customDefaults) &&
      arePreferencesEqual(activePreferencesSnapshot, customDefaults),
    [activePreferencesSnapshot, customDefaults]
  );

  const handleThemeChange = (newTheme: AppTheme) => {
    if (onThemeChange) {
      onThemeChange(newTheme);
      return;
    }
    setTheme(newTheme);
    setReaderTheme(newTheme);
    schedulePreferencesCloudSync(0);
  };

  return (
    <AccountPreferencesSection
      theme={theme}
      onThemeChange={handleThemeChange}
      stickyScrollEnabled={stickyScrollEnabled}
      onStickyScrollChange={(enabled: boolean) => {
        setStickyScrollEnabled(enabled);
        schedulePreferencesCloudSync();
      }}
      fontFamily={fontFamily}
      onFontFamilyChange={(family) => {
        setFontFamily(family);
        schedulePreferencesCloudSync();
      }}
      fontSize={fontSize}
      onFontSizeChange={(size: number) => {
        setFontSize(size);
        schedulePreferencesCloudSync();
      }}
      lineHeight={lineHeight}
      onLineHeightChange={(height: number) => {
        setLineHeight(height);
        schedulePreferencesCloudSync();
      }}
      brightness={brightness}
      onBrightnessChange={(val: number) => {
        setBrightness(val);
        schedulePreferencesCloudSync();
      }}
      readingMode={readingMode}
      onReadingModeChange={(mode) => {
        setReadingMode(mode);
        schedulePreferencesCloudSync();
      }}
      columnWidth={columnWidth}
      onColumnWidthChange={(width) => {
        setColumnWidth(width);
        schedulePreferencesCloudSync();
      }}
      pageTransition={pageTransition}
      onPageTransitionChange={(transition) => {
        setPageTransition(transition);
        schedulePreferencesCloudSync();
      }}
      pageLayout={pageLayout}
      onPageLayoutChange={(layout) => {
        setPageLayout(layout);
        schedulePreferencesCloudSync();
      }}
      spoilerShieldEnabled={spoilerShieldEnabled}
      onSpoilerShieldChange={(enabled: boolean) => {
        setSpoilerShieldEnabled(enabled);
        schedulePreferencesCloudSync();
      }}
      exitBookmarkReminderEnabled={exitBookmarkReminderEnabled}
      onExitBookmarkReminderChange={(enabled: boolean) => {
        setExitBookmarkReminderEnabled(enabled);
        schedulePreferencesCloudSync();
      }}
      catalogViewMode={catalogViewMode}
      onCatalogViewModeChange={(mode) => {
        setCatalogViewMode(mode);
        schedulePreferencesCloudSync();
      }}
      catalogPageSize={catalogPageSize}
      onCatalogPageSizeChange={(size) => {
        setCatalogPageSize(size);
        schedulePreferencesCloudSync();
      }}
      bookshelfViewMode={bookshelfViewMode}
      onBookshelfViewModeChange={(mode) => {
        setBookshelfViewMode(mode);
        schedulePreferencesCloudSync();
      }}
      compendiumBrowseMode={compendiumBrowseMode}
      onCompendiumBrowseModeChange={(mode) => {
        setCompendiumBrowseMode(mode);
        schedulePreferencesCloudSync();
      }}
      compendiumPageSize={compendiumPageSize}
      onCompendiumPageSizeChange={(size) => {
        setCompendiumPageSize(size);
        schedulePreferencesCloudSync();
      }}
      speechRate={speechRate}
      onSpeechRateChange={(rate: number) => {
        setSpeechRate(rate);
        schedulePreferencesCloudSync();
      }}
      speechVoiceURI={speechVoiceURI}
      onSpeechVoiceChange={(voice: string | null) => {
        // Keep narration voice selection strictly device-local (OS Web Speech URIs vary per platform).
        setSpeechVoiceURI(voice);
      }}
      speechAutoPageAdvance={speechAutoPageAdvance}
      onSpeechAutoPageAdvanceChange={(enabled: boolean) => {
        setSpeechAutoPageAdvance(enabled);
        schedulePreferencesCloudSync();
      }}
      speechHighlightEnabled={speechHighlightEnabled}
      onSpeechHighlightEnabledChange={(enabled: boolean) => {
        setSpeechHighlightEnabled(enabled);
        schedulePreferencesCloudSync();
      }}
      onResetSpeechPreferences={() => {
        resetSpeechPreferences();
        schedulePreferencesCloudSync();
      }}
      offlineStorageLimitMb={offlineStorageLimitMb}
      onOfflineStorageLimitChange={(limit) => {
        setOfflineStorageLimitMb(limit);
        void requestPersistentStorage();
      }}
      offlineUsageBytes={offlineBooksBytes}
      offlineBookCount={offlineBookIds.length}
      browserUsageBytes={storageQuota?.usageBytes ?? null}
      isStoragePersisted={storageQuota?.isPersisted ?? null}
      onRequestPersistentStorage={requestPersistentStorage}
      hasCustomDefaults={Boolean(customDefaults)}
      isAtCustomDefaults={isAtCustomDefaults}
      isAtFactoryDefaults={isAtFactoryDefaults}
      onSaveCustomDefaults={() => {
        saveCurrentAsCustomDefaults({ tier: performanceTier });
      }}
      onRevertToCustomDefaults={() => {
        revertToCustomDefaults();
      }}
      onResetToFactoryDefaults={() => {
        resetAllPreferencesToFactoryDefaults({ tier: performanceTier });
      }}
    />
  );
};
