import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { STORAGE_KEYS } from '@/config/site-config';
import {
  CROSS_TAB_PREFERENCE_STORAGE_KEYS,
  subscribeCrossTabPreferencesSync,
} from './preferences-cross-tab';
import * as preferencesSync from '@/lib/preferences-sync';
import { useThemeStore } from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';

describe('subscribeCrossTabPreferencesSync', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    useThemeStore.getState().setTheme('light');
    useReaderStore.setState({ theme: 'light' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('rehydrates theme, updates DOM + reader store without rewriting cookies, and never schedules cloud sync', () => {
    const syncSpy = vi.spyOn(preferencesSync, 'schedulePreferencesCloudSync');
    const cookieSpy = vi.spyOn(document, 'cookie', 'set');
    const readerSetSpy = vi.spyOn(useReaderStore, 'setState');
    const unsubscribe = subscribeCrossTabPreferencesSync();

    try {
      const darkValue = JSON.stringify({ state: { theme: 'dark' }, version: 0 });
      window.localStorage.setItem(STORAGE_KEYS.THEME, darkValue);

      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEYS.THEME,
          newValue: darkValue,
          oldValue: JSON.stringify({ state: { theme: 'light' }, version: 0 }),
          storageArea: window.localStorage,
        })
      );

      expect(useThemeStore.getState().theme).toBe('dark');
      expect(useReaderStore.getState().theme).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
      expect(cookieSpy).not.toHaveBeenCalled();
      expect(syncSpy).not.toHaveBeenCalled();
      expect(readerSetSpy).toHaveBeenCalledTimes(1);

      // No-op identical storage event early-returns cleanly
      readerSetSpy.mockClear();
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: STORAGE_KEYS.THEME,
          newValue: darkValue,
          oldValue: darkValue,
          storageArea: window.localStorage,
        })
      );
      expect(readerSetSpy).not.toHaveBeenCalled();
    } finally {
      unsubscribe();
    }
  });

  it('rehydrates preferences, reader, and annotations stores for matching localStorage keys', () => {
    const prefSpy = vi.spyOn(usePreferencesStore.persist, 'rehydrate');
    const readerSpy = vi.spyOn(useReaderStore.persist, 'rehydrate');
    const annotSpy = vi.spyOn(useAnnotationStore.persist, 'rehydrate');
    const syncSpy = vi.spyOn(preferencesSync, 'schedulePreferencesCloudSync');

    const unsubscribe = subscribeCrossTabPreferencesSync();

    expect(CROSS_TAB_PREFERENCE_STORAGE_KEYS.has(STORAGE_KEYS.PREFERENCES)).toBe(true);

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: STORAGE_KEYS.PREFERENCES,
        storageArea: window.localStorage,
      })
    );
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: STORAGE_KEYS.READER_SETTINGS,
        storageArea: window.localStorage,
      })
    );
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: STORAGE_KEYS.ANNOTATIONS,
        storageArea: window.localStorage,
      })
    );

    expect(prefSpy).toHaveBeenCalledTimes(1);
    expect(readerSpy).toHaveBeenCalledTimes(1);
    expect(annotSpy).toHaveBeenCalledTimes(1);
    expect(syncSpy).not.toHaveBeenCalled();

    unsubscribe();
  });

  it('ignores unrelated keys and non-localStorage storage areas, and rehydrates all on key=null', () => {
    const prefSpy = vi.spyOn(usePreferencesStore.persist, 'rehydrate');
    const readerSpy = vi.spyOn(useReaderStore.persist, 'rehydrate');
    const annotSpy = vi.spyOn(useAnnotationStore.persist, 'rehydrate');
    const unsubscribe = subscribeCrossTabPreferencesSync();

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'unrelated-key',
        storageArea: window.localStorage,
      })
    );
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: STORAGE_KEYS.PREFERENCES,
        storageArea: window.sessionStorage,
      })
    );

    expect(prefSpy).not.toHaveBeenCalled();
    expect(readerSpy).not.toHaveBeenCalled();
    expect(annotSpy).not.toHaveBeenCalled();

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: null,
        storageArea: window.localStorage,
      })
    );

    expect(prefSpy).toHaveBeenCalledTimes(1);
    expect(readerSpy).toHaveBeenCalledTimes(1);
    expect(annotSpy).toHaveBeenCalledTimes(1);

    unsubscribe();
  });
});
