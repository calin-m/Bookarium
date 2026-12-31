/**
 * @module src/lib/preferences-cross-tab
 * @scope Zero-network cross-tab preference synchronization via `window` `storage` events for theme, navigation/library, reader typography, and annotation privacy stores.
 * @invariant Listen strictly to `event.storageArea === window.localStorage` matching `CROSS_TAB_PREFERENCE_STORAGE_KEYS` (or `event.key === null` on storage clear), ignore no-op events where `event.newValue !== null && event.newValue === event.oldValue`, rehydrate affected persisted Zustand stores via `persist.rehydrate()`, mirror hydrated theme changes to `document.documentElement` (`applyThemeToDocument(nextTheme, { writeCookie: false })` to avoid ping-pong writes) and `useReaderStore.setState({ theme })` strictly when changed, and never invoke `schedulePreferencesCloudSync()` from sibling-tab storage events so zero duplicate Supabase writes occur.
 * @rationale Keeping sibling tabs visually synchronized in memory prevents jarring stale theme or typography overrides without incurring any network or BroadcastChannel overhead.
 * @adr ADR-009, ADR-042, ADR-080, ADR-086
 */

import { STORAGE_KEYS } from '@/config/site-config';
import {
  useThemeStore,
  applyThemeToDocument,
  rehydrateThemeFromCrossTab,
} from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';

export const CROSS_TAB_PREFERENCE_STORAGE_KEYS: ReadonlySet<string> = new Set([
  STORAGE_KEYS.THEME,
  STORAGE_KEYS.PREFERENCES,
  STORAGE_KEYS.READER_SETTINGS,
  STORAGE_KEYS.ANNOTATIONS,
]);

function safeRehydrate(store: { persist?: { rehydrate?: () => unknown } }): void {
  try {
    void store.persist?.rehydrate?.();
  } catch {
    // Non-blocking in restricted storage environments
  }
}

/**
 * Subscribes to browser `storage` events to keep preference stores synchronized
 * across sibling tabs with zero network calls or Supabase writes.
 */
export function subscribeCrossTabPreferencesSync(): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handleStorage = (event: StorageEvent) => {
    try {
      if (event.storageArea !== window.localStorage) {
        return;
      }
    } catch {
      return;
    }

    const key = event.key;
    if (key !== null && !CROSS_TAB_PREFERENCE_STORAGE_KEYS.has(key)) {
      return;
    }
    if (key !== null && event.newValue !== null && event.newValue === event.oldValue) {
      return;
    }

    if (key === null || key === STORAGE_KEYS.THEME) {
      rehydrateThemeFromCrossTab();
      const nextTheme = useThemeStore.getState().theme;
      applyThemeToDocument(nextTheme, { writeCookie: false });
      if (useReaderStore.getState().theme !== nextTheme) {
        useReaderStore.setState({ theme: nextTheme });
      }
    }

    if (key === null || key === STORAGE_KEYS.PREFERENCES) {
      safeRehydrate(usePreferencesStore);
    }

    if (key === null || key === STORAGE_KEYS.READER_SETTINGS) {
      safeRehydrate(useReaderStore);
      if (key === STORAGE_KEYS.READER_SETTINGS) {
        const nextTheme = useThemeStore.getState().theme;
        if (useReaderStore.getState().theme !== nextTheme) {
          useReaderStore.setState({ theme: nextTheme });
        }
      }
    }

    if (key === null || key === STORAGE_KEYS.ANNOTATIONS) {
      safeRehydrate(useAnnotationStore);
    }
  };

  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener('storage', handleStorage);
  };
}
