/**
 * @module src/stores/usePreferencesStore
 * @scope Persisted UI/accessibility preferences (`stickyScrollEnabled`, `exitBookmarkReminderEnabled`, Web Speech narration voice/rate settings, device-local `offlineStorageLimitMb`), saved user `customDefaults` snapshot, and `preferencesUpdatedAt` watermark.
 * @invariant Keep `FACTORY_PREFERENCES` alignment for sticky scroll, exit bookmark reminder, TTS settings, and device-local `DEFAULT_OFFLINE_STORAGE_LIMIT_MB`, and reset every field to factory defaults on `resetAllPreferencesStore()` during account deletion (`Rule 9`).
 * @invariant Coordinate cross-store preset capture/restore and Supabase `profiles.preferences` JSONB sync exclusively through `src/lib/preferences-sync.ts` (keeping `offlineStorageLimitMb` strictly device-local and excluded from `ScholarPreferencesSnapshot`).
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
  ReaderPageTransition,
} from './useReaderStore';

export type OfflineStorageLimitPreset = 50 | 100 | 250 | 500 | null;

export const DEFAULT_OFFLINE_STORAGE_LIMIT_MB: OfflineStorageLimitPreset = 100;

export interface ScholarPreferencesSnapshot {
  theme: AppTheme;
  stickyScrollEnabled: boolean;
  fontFamily: ReaderFontFamily;
  fontSize: number;
  lineHeight: number;
  brightness: number;
  readingMode: ReaderReadingMode;
  columnWidth: ReaderColumnWidth;
  pageTransition?: ReaderPageTransition;
  spoilerShieldEnabled: boolean;
  speechRate: number;
  speechVoiceURI: string | null;
  speechAutoPageAdvance: boolean;
  speechHighlightEnabled: boolean;
  exitBookmarkReminderEnabled?: boolean;
}

export interface PreferencesState {
  stickyScrollEnabled: boolean;
  setStickyScrollEnabled: (enabled: boolean) => void;
  toggleStickyScroll: () => void;

  // Reader Exit Bookmark Prompt Preference
  exitBookmarkReminderEnabled: boolean;
  setExitBookmarkReminderEnabled: (enabled: boolean) => void;
  toggleExitBookmarkReminder: () => void;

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

  // User Saved Custom Default Preset & Cloud Sync Timestamp
  customDefaults: ScholarPreferencesSnapshot | null;
  preferencesUpdatedAt: string | null;
  setCustomDefaults: (preset: ScholarPreferencesSnapshot | null) => void;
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

      customDefaults: null,
      preferencesUpdatedAt: null,
      setCustomDefaults: (customDefaults) => set({ customDefaults }),
      setPreferencesUpdatedAt: (preferencesUpdatedAt) => set({ preferencesUpdatedAt }),
      resetAllPreferencesStore: () =>
        set({
          stickyScrollEnabled: true,
          exitBookmarkReminderEnabled: true,
          speechRate: 1.0,
          speechVoiceURI: null,
          speechAutoPageAdvance: true,
          speechHighlightEnabled: true,
          offlineStorageLimitMb: DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
          customDefaults: null,
          preferencesUpdatedAt: null,
        }),
    }),
    {
      name: STORAGE_KEYS.PREFERENCES,
      storage: createJSONStorage(() => safeLocalStorage),
    }
  )
);
