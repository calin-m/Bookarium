/**
 * @module src/stores/usePreferencesStore
 * @scope Persisted UI/accessibility preferences (`stickyScrollEnabled`, `exitBookmarkReminderEnabled`, Web Speech narration voice/rate settings, device-local `offlineStorageLimitMb`, library browsing defaults `bookshelfViewMode`/`catalogViewMode`/`catalogPageSize`/`compendiumBrowseMode`/`compendiumPageSize`), saved user `customDefaults` snapshot, `customDefaultsUpdatedAt`, and `preferencesUpdatedAt` watermarks.
 * @invariant Keep `FACTORY_PREFERENCES` alignment for sticky scroll, exit bookmark reminder, TTS settings (`speechVoiceURI` kept strictly device-local so OS Web Speech URIs never collide across devices), device-local `singleKeyShortcutsEnabled` (default `true`, WCAG 2.1.4 opt-out for single-key `/`), library browsing defaults (`bookshelfViewMode`, `catalogViewMode`, `catalogPageSize`, `compendiumBrowseMode`, `compendiumPageSize`), and device-local `DEFAULT_OFFLINE_STORAGE_LIMIT_MB` (`250` MiB; presets `100 | 250 | 500 | 1024 | 2048 | null`, legacy `50` preserved in union), and reset every field to factory defaults on `resetAllPreferencesStore()` during account deletion (`Rule 9`).
 * @invariant Coordinate cross-store preset capture/restore and Supabase `profiles.preferences` JSONB sync exclusively through `src/lib/preferences-sync.ts` (keeping `offlineStorageLimitMb`, `speechVoiceURI`, and `singleKeyShortcutsEnabled` strictly device-local and excluded from `ScholarPreferencesSnapshot`).
 * @rationale Separating durable user presets and audio settings from volatile reader positions ensures full `clearLocalUserStores({ wipeDeviceStorage: true })` local erasure parity across all 8 user/preference stores plus auth session state (preserving `useJurisdictionStore`) without cross-store cycles.
 * @adr ADR-009, ADR-018, ADR-072, ADR-080, ADR-089
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { STORAGE_KEYS } from '@/config/site-config';
import { safeLocalStorage } from '@/lib/safe-storage';
import type { AppTheme } from './useThemeStore';
import type {
  ReaderFontFamily,
  ReaderReadingMode,
  ReaderColumnWidth,
  ReaderPageLayout,
  ReaderPageTransition,
} from './useReaderStore';

export type OfflineStorageLimitPreset = 50 | 100 | 250 | 500 | 1024 | 2048 | null;

export const DEFAULT_OFFLINE_STORAGE_LIMIT_MB: OfflineStorageLimitPreset = 250;

export const OFFLINE_STORAGE_LIMIT_PRESETS: readonly OfflineStorageLimitPreset[] = [
  100,
  250,
  500,
  1024,
  2048,
  null,
] as const;

/**
 * Formats an `OfflineStorageLimitPreset` into a human-readable MB / GB / Browser Limit label.
 */
export function formatOfflineStorageLimit(limitMb: OfflineStorageLimitPreset): string {
  if (limitMb === null) {
    return 'Browser Limit';
  }
  if (limitMb >= 1024) {
    const gb = limitMb / 1024;
    return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
  }
  return `${limitMb} MB`;
}

/**
 * Formats a byte count into MB (`X.X MB`) or GB (`X.XX GB` when `>= 1024 MiB`).
 */
export function formatOfflineStorageBytes(bytes: number): string {
  const safeBytes = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  const mib = safeBytes / (1024 * 1024);
  if (mib >= 1024) {
    return `${(safeBytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${mib.toFixed(1)} MB`;
}

export type BookshelfViewMode = 'shelf' | 'grid';
export type CatalogViewModePref = 'grid' | 'shelf';
export type CatalogPageSizePref = 6 | 12 | 24;
export type CompendiumBrowseModePref = 'pagination' | 'load_more';
export type CompendiumPageSizePref = 12 | 24 | 48;

export const DEFAULT_BOOKSHELF_VIEW_MODE: BookshelfViewMode = 'shelf';
export const DEFAULT_CATALOG_VIEW_MODE: CatalogViewModePref = 'grid';
export const DEFAULT_CATALOG_PAGE_SIZE: CatalogPageSizePref = 12;
export const DEFAULT_COMPENDIUM_BROWSE_MODE: CompendiumBrowseModePref = 'pagination';
export const DEFAULT_COMPENDIUM_PAGE_SIZE: CompendiumPageSizePref = 24;

export interface ScholarPreferencesSnapshot {
  theme: AppTheme;
  stickyScrollEnabled: boolean;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  brightness: number;
  readingMode: ReaderReadingMode;
  columnWidth: ReaderColumnWidth;
  pageLayout?: ReaderPageLayout;
  pageTransition?: ReaderPageTransition;
  spoilerShieldEnabled: boolean;
  speechRate: number;
  speechAutoPageAdvance: boolean;
  speechHighlightEnabled: boolean;
  exitBookmarkReminderEnabled?: boolean;
  bookshelfViewMode: BookshelfViewMode;
  catalogViewMode: CatalogViewModePref;
  catalogPageSize: CatalogPageSizePref;
  compendiumBrowseMode: CompendiumBrowseModePref;
  compendiumPageSize: CompendiumPageSizePref;
}

export interface PreferencesState {
  stickyScrollEnabled: boolean;
  setStickyScrollEnabled: (enabled: boolean) => void;
  toggleStickyScroll: () => void;

  // Reader Exit Bookmark Prompt Preference
  exitBookmarkReminderEnabled: boolean;
  setExitBookmarkReminderEnabled: (enabled: boolean) => void;
  toggleExitBookmarkReminder: () => void;

  // Device-Local Accessibility Shortcut Toggle (WCAG 2.1.4; never cloud-synced)
  singleKeyShortcutsEnabled: boolean;
  setSingleKeyShortcutsEnabled: (enabled: boolean) => void;

  // Read-Aloud & Audio Narration Preferences
  speechRate: number;
  speechVoiceURI: string | null;
  speechAutoPageAdvance: boolean;
  speechHighlightEnabled: boolean;
  setSpeechRate: (rate: number) => void;
  setSpeechVoiceURI: (voiceURI: string | null) => void;
  setSpeechAutoPageAdvance: (enabled: boolean) => void;
  setSpeechHighlightEnabled: (enabled: boolean) => void;
  resetSpeechPreferences: () => void;

  // Device-Local Offline Cache Cap (MiB, or null = browser origin limit; never cloud-synced)
  offlineStorageLimitMb: OfflineStorageLimitPreset;
  setOfflineStorageLimitMb: (limit: OfflineStorageLimitPreset) => void;

  // Library & Browsing Presentation Defaults (cloud-synced via profiles.preferences JSONB)
  bookshelfViewMode: BookshelfViewMode;
  setBookshelfViewMode: (mode: BookshelfViewMode) => void;
  catalogViewMode: CatalogViewModePref;
  setCatalogViewMode: (mode: CatalogViewModePref) => void;
  catalogPageSize: CatalogPageSizePref;
  setCatalogPageSize: (size: CatalogPageSizePref) => void;
  compendiumBrowseMode: CompendiumBrowseModePref;
  setCompendiumBrowseMode: (mode: CompendiumBrowseModePref) => void;
  compendiumPageSize: CompendiumPageSizePref;
  setCompendiumPageSize: (size: CompendiumPageSizePref) => void;

  // User Saved Custom Default Preset & Cloud Sync Timestamps
  customDefaults: ScholarPreferencesSnapshot | null;
  customDefaultsUpdatedAt: string | null;
  preferencesUpdatedAt: string | null;
  setCustomDefaults: (preset: ScholarPreferencesSnapshot | null) => void;
  setCustomDefaultsUpdatedAt: (updatedAt: string | null) => void;
  setPreferencesUpdatedAt: (updatedAt: string | null) => void;
  resetAllPreferencesStore: () => void;
}

export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set, get) => ({
      stickyScrollEnabled: true,
      setStickyScrollEnabled: (enabled: boolean) => set({ stickyScrollEnabled: enabled }),
      toggleStickyScroll: () => set({ stickyScrollEnabled: !get().stickyScrollEnabled }),

      exitBookmarkReminderEnabled: true,
      setExitBookmarkReminderEnabled: (enabled: boolean) => set({ exitBookmarkReminderEnabled: enabled }),
      toggleExitBookmarkReminder: () => set({ exitBookmarkReminderEnabled: !get().exitBookmarkReminderEnabled }),

      singleKeyShortcutsEnabled: true,
      setSingleKeyShortcutsEnabled: (enabled: boolean) =>
        set({ singleKeyShortcutsEnabled: enabled }),

      speechRate: 1.0,
      speechVoiceURI: null,
      speechAutoPageAdvance: true,
      speechHighlightEnabled: true,
      setSpeechRate: (rate: number) => set({ speechRate: rate }),
      setSpeechVoiceURI: (voiceURI: string | null) => set({ speechVoiceURI: voiceURI }),
      setSpeechAutoPageAdvance: (enabled: boolean) => set({ speechAutoPageAdvance: enabled }),
      setSpeechHighlightEnabled: (enabled: boolean) => set({ speechHighlightEnabled: enabled }),
      resetSpeechPreferences: () =>
        set({
          speechRate: 1.0,
          speechVoiceURI: null,
          speechAutoPageAdvance: true,
          speechHighlightEnabled: true,
        }),

      offlineStorageLimitMb: DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
      setOfflineStorageLimitMb: (limit: OfflineStorageLimitPreset) =>
        set({ offlineStorageLimitMb: limit }),

      bookshelfViewMode: DEFAULT_BOOKSHELF_VIEW_MODE,
      setBookshelfViewMode: (mode: BookshelfViewMode) =>
        set({ bookshelfViewMode: mode }),
      catalogViewMode: DEFAULT_CATALOG_VIEW_MODE,
      setCatalogViewMode: (mode: CatalogViewModePref) =>
        set({ catalogViewMode: mode }),
      catalogPageSize: DEFAULT_CATALOG_PAGE_SIZE,
      setCatalogPageSize: (size: CatalogPageSizePref) =>
        set({ catalogPageSize: size }),
      compendiumBrowseMode: DEFAULT_COMPENDIUM_BROWSE_MODE,
      setCompendiumBrowseMode: (mode: CompendiumBrowseModePref) =>
        set({ compendiumBrowseMode: mode }),
      compendiumPageSize: DEFAULT_COMPENDIUM_PAGE_SIZE,
      setCompendiumPageSize: (size: CompendiumPageSizePref) =>
        set({ compendiumPageSize: size }),

      customDefaults: null,
      customDefaultsUpdatedAt: null,
      preferencesUpdatedAt: null,
      setCustomDefaults: (customDefaults) => set({ customDefaults }),
      setCustomDefaultsUpdatedAt: (customDefaultsUpdatedAt) => set({ customDefaultsUpdatedAt }),
      setPreferencesUpdatedAt: (preferencesUpdatedAt) => set({ preferencesUpdatedAt }),
      resetAllPreferencesStore: () =>
        set({
          stickyScrollEnabled: true,
          exitBookmarkReminderEnabled: true,
          singleKeyShortcutsEnabled: true,
          speechRate: 1.0,
          speechVoiceURI: null,
          speechAutoPageAdvance: true,
          speechHighlightEnabled: true,
          offlineStorageLimitMb: DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
          bookshelfViewMode: DEFAULT_BOOKSHELF_VIEW_MODE,
          catalogViewMode: DEFAULT_CATALOG_VIEW_MODE,
          catalogPageSize: DEFAULT_CATALOG_PAGE_SIZE,
          compendiumBrowseMode: DEFAULT_COMPENDIUM_BROWSE_MODE,
          compendiumPageSize: DEFAULT_COMPENDIUM_PAGE_SIZE,
          customDefaults: null,
          customDefaultsUpdatedAt: null,
          preferencesUpdatedAt: null,
        }),
    }),
    {
      name: STORAGE_KEYS.PREFERENCES,
      storage: createJSONStorage(() => safeLocalStorage),
    }
  )
);
