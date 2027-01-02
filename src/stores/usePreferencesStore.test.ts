import { describe, it, expect, beforeEach } from 'vitest';
import {
  usePreferencesStore,
  DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
  OFFLINE_STORAGE_LIMIT_PRESETS,
  formatOfflineStorageLimit,
  formatOfflineStorageBytes,
  type ScholarPreferencesSnapshot,
} from './usePreferencesStore';

describe('usePreferencesStore', () => {
  beforeEach(() => {
    usePreferencesStore.getState().resetAllPreferencesStore();
    localStorage.clear();
  });

  it('initializes with stickyScrollEnabled = true by default', () => {
    const state = usePreferencesStore.getState();
    expect(state.stickyScrollEnabled).toBe(true);
  });

  it('sets stickyScrollEnabled to specified boolean value', () => {
    usePreferencesStore.getState().setStickyScrollEnabled(false);
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(false);

    usePreferencesStore.getState().setStickyScrollEnabled(true);
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(true);
  });

  it('toggles stickyScrollEnabled back and forth', () => {
    usePreferencesStore.getState().toggleStickyScroll();
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(false);

    usePreferencesStore.getState().toggleStickyScroll();
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(true);
  });

  it('initializes with exitBookmarkReminderEnabled = true by default and allows toggling', () => {
    const state = usePreferencesStore.getState();
    expect(state.exitBookmarkReminderEnabled).toBe(true);

    usePreferencesStore.getState().setExitBookmarkReminderEnabled(false);
    expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(false);

    usePreferencesStore.getState().toggleExitBookmarkReminder();
    expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(true);
  });

  it('initializes speech preferences with default values', () => {
    const state = usePreferencesStore.getState();
    expect(state.speechRate).toBe(1.0);
    expect(state.speechVoiceURI).toBeNull();
    expect(state.speechAutoPageAdvance).toBe(true);
    expect(state.speechHighlightEnabled).toBe(true);
    expect(state.bookshelfViewMode).toBe('shelf');
  });

  it('updates bookshelfViewMode locally and resets it to shelf via resetAllPreferencesStore', () => {
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
    usePreferencesStore.getState().setBookshelfViewMode('grid');
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('grid');
    usePreferencesStore.getState().resetAllPreferencesStore();
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
  });

  it('updates speech preferences and resets them correctly', () => {
    usePreferencesStore.getState().setSpeechRate(1.5);
    usePreferencesStore.getState().setSpeechVoiceURI('Jenny');
    usePreferencesStore.getState().setSpeechAutoPageAdvance(false);
    usePreferencesStore.getState().setSpeechHighlightEnabled(false);

    let state = usePreferencesStore.getState();
    expect(state.speechRate).toBe(1.5);
    expect(state.speechVoiceURI).toBe('Jenny');
    expect(state.speechAutoPageAdvance).toBe(false);
    expect(state.speechHighlightEnabled).toBe(false);

    usePreferencesStore.getState().resetSpeechPreferences();
    state = usePreferencesStore.getState();
    expect(state.speechRate).toBe(1.0);
    expect(state.speechVoiceURI).toBeNull();
    expect(state.speechAutoPageAdvance).toBe(true);
    expect(state.speechHighlightEnabled).toBe(true);
    expect(state.bookshelfViewMode).toBe('shelf');
  });

  it('updates bookshelfViewMode locally and resets it to shelf via resetAllPreferencesStore', () => {
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
    usePreferencesStore.getState().setBookshelfViewMode('grid');
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('grid');
    usePreferencesStore.getState().resetAllPreferencesStore();
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
  });

  it('stores customDefaults, preferencesUpdatedAt, and resets all store state via resetAllPreferencesStore', () => {
    const samplePreset: ScholarPreferencesSnapshot = {
      theme: 'sepia',
      stickyScrollEnabled: false,
      fontFamily: 'mono',
      fontSize: 22,
      lineHeight: 2.0,
      brightness: 85,
      readingMode: 'scroll',
      columnWidth: 'narrow',
      spoilerShieldEnabled: false,
      speechRate: 1.25,
      speechAutoPageAdvance: false,
      speechHighlightEnabled: false,
      bookshelfViewMode: 'grid',
      catalogViewMode: 'shelf',
      catalogPageSize: 24,
      compendiumBrowseMode: 'load_more',
      compendiumPageSize: 48,
    };

    usePreferencesStore.getState().setCustomDefaults(samplePreset);
    usePreferencesStore.getState().setCustomDefaultsUpdatedAt('2026-10-31T19:05:00.000Z');
    usePreferencesStore.getState().setPreferencesUpdatedAt('2026-10-31T19:00:00.000Z');
    usePreferencesStore.getState().setStickyScrollEnabled(false);
    usePreferencesStore.getState().setExitBookmarkReminderEnabled(false);
    usePreferencesStore.getState().setSingleKeyShortcutsEnabled(false);
    usePreferencesStore.getState().setOfflineStorageLimitMb(500);
    usePreferencesStore.getState().setBookshelfViewMode('grid');
    usePreferencesStore.getState().setCatalogViewMode('shelf');
    usePreferencesStore.getState().setCatalogPageSize(24);
    usePreferencesStore.getState().setCompendiumBrowseMode('load_more');
    usePreferencesStore.getState().setCompendiumPageSize(48);

    expect(usePreferencesStore.getState().customDefaults).toEqual(samplePreset);
    expect(usePreferencesStore.getState().customDefaultsUpdatedAt).toBe(
      '2026-10-31T19:05:00.000Z'
    );
    expect(usePreferencesStore.getState().preferencesUpdatedAt).toBe(
      '2026-10-31T19:00:00.000Z'
    );
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(500);

    usePreferencesStore.getState().resetAllPreferencesStore();
    expect(usePreferencesStore.getState().customDefaults).toBeNull();
    expect(usePreferencesStore.getState().customDefaultsUpdatedAt).toBeNull();
    expect(usePreferencesStore.getState().preferencesUpdatedAt).toBeNull();
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(true);
    expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(true);
    expect(usePreferencesStore.getState().singleKeyShortcutsEnabled).toBe(true);
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(250);
    expect(usePreferencesStore.getState().bookshelfViewMode).toBe('shelf');
    expect(usePreferencesStore.getState().catalogViewMode).toBe('grid');
    expect(usePreferencesStore.getState().catalogPageSize).toBe(12);
    expect(usePreferencesStore.getState().compendiumBrowseMode).toBe('pagination');
    expect(usePreferencesStore.getState().compendiumPageSize).toBe(24);
  });

  it('supports extended MB/GB/Browser Limit storage presets, legacy 50 MB compatibility, and formatting helpers', () => {
    expect(DEFAULT_OFFLINE_STORAGE_LIMIT_MB).toBe(250);
    expect(OFFLINE_STORAGE_LIMIT_PRESETS).toEqual([100, 250, 500, 1024, 2048, null]);

    expect(formatOfflineStorageLimit(50)).toBe('50 MB');
    expect(formatOfflineStorageLimit(250)).toBe('250 MB');
    expect(formatOfflineStorageLimit(1024)).toBe('1 GB');
    expect(formatOfflineStorageLimit(2048)).toBe('2 GB');
    expect(formatOfflineStorageLimit(null)).toBe('Browser Limit');

    expect(formatOfflineStorageBytes(0)).toBe('0.0 MB');
    expect(formatOfflineStorageBytes(12 * 1024 * 1024)).toBe('12.0 MB');
    expect(formatOfflineStorageBytes(1536 * 1024 * 1024)).toBe('1.50 GB');

    usePreferencesStore.getState().setOfflineStorageLimitMb(1024);
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(1024);
    usePreferencesStore.getState().setOfflineStorageLimitMb(2048);
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(2048);
    usePreferencesStore.getState().setOfflineStorageLimitMb(50);
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(50);
    usePreferencesStore.getState().setOfflineStorageLimitMb(null);
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBeNull();
  });
});
