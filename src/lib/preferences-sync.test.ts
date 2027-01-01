import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  FACTORY_PREFERENCES,
  getFactoryPreferences,
  type ScholarPreferencesSnapshot,
  sanitizePreferencesSnapshot,
  arePreferencesEqual,
  areReaderAppearancePreferencesEqual,
  getActivePreferencesSnapshot,
  applyPreferencesSnapshot,
  saveCurrentAsCustomDefaults,
  revertToCustomDefaults,
  resetAllPreferencesToFactoryDefaults,
  resetReaderAppearanceToDefaults,
  buildProfilePreferencesPayload,
  cancelPendingPreferencesCloudSync,
  schedulePreferencesCloudSync,
  flushPendingPreferencesCloudSync,
  reconcileCloudPreferencesWithLocal,
} from './preferences-sync';
import { useThemeStore } from '@/stores/useThemeStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { Profile } from '@/types/database.types';

describe('preferences-sync', () => {
  beforeEach(() => {
    cancelPendingPreferencesCloudSync();
    usePreferencesStore.getState().resetAllPreferencesStore();
    useThemeStore.getState().setTheme('light');
    useReaderStore.setState({
      fontSize: 18,
      lineHeight: 1.75,
      fontFamily: 'serif',
      theme: 'light',
      brightness: 100,
      readingMode: 'paginated',
      columnWidth: 'wide',
    });
    useAnnotationStore.getState().setSpoilerShieldEnabled(true);
    useAuthStore.setState({ user: null, profile: null });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('sanitizePreferencesSnapshot & equality helpers', () => {
    it('returns FACTORY_PREFERENCES clone when input is null, undefined, or non-object', () => {
      expect(sanitizePreferencesSnapshot(null)).toEqual(FACTORY_PREFERENCES);
      expect(sanitizePreferencesSnapshot(undefined)).toEqual(FACTORY_PREFERENCES);
      expect(sanitizePreferencesSnapshot([1, 2, 3])).toEqual(FACTORY_PREFERENCES);
    });

    it('clamps out-of-range numeric values and falls back on invalid enum strings', () => {
      const sanitized = sanitizePreferencesSnapshot({
        theme: 'invalid-theme',
        fontFamily: 'comic-sans',
        fontSize: 99,
        lineHeight: 0.5,
        brightness: 5,
        readingMode: 'diagonal',
        columnWidth: 'ultra-wide',
        speechRate: 9.0,
        speechVoiceURI: '   ',
      });

      expect(sanitized.theme).toBe('light');
      expect(sanitized.fontFamily).toBe('serif');
      expect(sanitized.fontSize).toBe(36);
      expect(sanitized.lineHeight).toBe(1.2);
      expect(sanitized.brightness).toBe(30);
      expect(sanitized.readingMode).toBe('paginated');
      expect(sanitized.columnWidth).toBe('wide');
      expect(sanitized.pageLayout).toBe('single');
      expect(sanitized.pageTransition).toBe('3d');
      expect(sanitized.speechRate).toBe(2.5);
      expect('speechVoiceURI' in sanitized).toBe(false);
      expect(sanitized.bookshelfViewMode).toBe('shelf');
      expect(sanitized.catalogViewMode).toBe('grid');
      expect(sanitized.catalogPageSize).toBe(12);
      expect(sanitized.compendiumBrowseMode).toBe('pagination');
      expect(sanitized.compendiumPageSize).toBe(24);

      expect(
        sanitizePreferencesSnapshot({ pageTransition: 'fade' }).pageTransition
      ).toBe('fade');
      expect(
        sanitizePreferencesSnapshot({ pageTransition: 'off' }).pageTransition
      ).toBe('off');
      expect(
        sanitizePreferencesSnapshot({ pageTransition: 'spin' }).pageTransition
      ).toBe('3d');
      expect(Object.keys(FACTORY_PREFERENCES)).toHaveLength(20);
      expect(
        sanitizePreferencesSnapshot({ pageLayout: 'spread' }).pageLayout
      ).toBe('spread');
      expect(
        sanitizePreferencesSnapshot({ pageLayout: 'invalid' }).pageLayout
      ).toBe('single');
      // Legacy 19-key cloud payload without pageLayout falls back to 'single'
      const legacyPayload = { ...FACTORY_PREFERENCES } as Record<string, unknown>;
      delete legacyPayload.pageLayout;
      expect(sanitizePreferencesSnapshot(legacyPayload).pageLayout).toBe('single');
    });

    it('compares full snapshots and reader appearance subsets accurately', () => {
      expect(arePreferencesEqual(null, FACTORY_PREFERENCES)).toBe(false);
      expect(arePreferencesEqual(FACTORY_PREFERENCES, { ...FACTORY_PREFERENCES })).toBe(true);
      expect(
        arePreferencesEqual(FACTORY_PREFERENCES, {
          ...FACTORY_PREFERENCES,
          fontSize: 22,
        })
      ).toBe(false);

      expect(areReaderAppearancePreferencesEqual(null, FACTORY_PREFERENCES)).toBe(false);
      const modifiedNonAppearance: ScholarPreferencesSnapshot = {
        ...FACTORY_PREFERENCES,
        speechRate: 1.5,
        stickyScrollEnabled: false,
      };
      expect(
        areReaderAppearancePreferencesEqual(FACTORY_PREFERENCES, modifiedNonAppearance)
      ).toBe(true);
      expect(
        areReaderAppearancePreferencesEqual(FACTORY_PREFERENCES, {
          ...FACTORY_PREFERENCES,
          readingMode: 'scroll',
        })
      ).toBe(false);
      expect(
        areReaderAppearancePreferencesEqual(FACTORY_PREFERENCES, {
          ...FACTORY_PREFERENCES,
          pageTransition: 'off',
        })
      ).toBe(false);
      expect(getFactoryPreferences(undefined, 'low').pageTransition).toBe('fade');
      expect(getFactoryPreferences(undefined, 'high').pageTransition).toBe('3d');
    });
  });

  describe('store coordination, custom default preset & factory reset', () => {
    it('applies snapshot across all 4 stores, saves custom defaults, reverts to custom defaults, and resets to factory', () => {
      expect(arePreferencesEqual(getActivePreferencesSnapshot(), FACTORY_PREFERENCES)).toBe(
        true
      );

      // Apply custom preferences
      applyPreferencesSnapshot(
        {
          theme: 'sepia',
          stickyScrollEnabled: false,
          fontFamily: 'mono',
          fontSize: 22,
          lineHeight: 2.0,
          brightness: 80,
          readingMode: 'scroll',
          columnWidth: 'narrow',
          pageTransition: 'fade',
          spoilerShieldEnabled: false,
          speechRate: 1.25,
          speechAutoPageAdvance: false,
          speechHighlightEnabled: false,
          exitBookmarkReminderEnabled: false,
          bookshelfViewMode: 'grid',
          catalogViewMode: 'shelf',
          catalogPageSize: 24,
          compendiumBrowseMode: 'load_more',
          compendiumPageSize: 48,
        },
        { syncCloud: false }
      );

      expect(useThemeStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().fontFamily).toBe('mono');
      expect(useReaderStore.getState().fontSize).toBe(22);
      expect(useReaderStore.getState().lineHeight).toBe(2.0);
      expect(useReaderStore.getState().brightness).toBe(80);
      expect(useReaderStore.getState().readingMode).toBe('scroll');
      expect(useReaderStore.getState().columnWidth).toBe('narrow');
      expect(useReaderStore.getState().pageTransition).toBe('fade');
      expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(false);
      expect(usePreferencesStore.getState().speechRate).toBe(1.25);
      expect(usePreferencesStore.getState().bookshelfViewMode).toBe('grid');
      expect(usePreferencesStore.getState().catalogViewMode).toBe('shelf');
      expect(usePreferencesStore.getState().catalogPageSize).toBe(24);
      expect(usePreferencesStore.getState().compendiumBrowseMode).toBe('load_more');
      expect(usePreferencesStore.getState().compendiumPageSize).toBe(48);
      expect(useAnnotationStore.getState().spoilerShieldEnabled).toBe(false);
      expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(false);

      // Save as custom default preset
      const savedPreset = saveCurrentAsCustomDefaults({ syncCloud: false });
      expect(usePreferencesStore.getState().customDefaults).toEqual(savedPreset);

      // Temporarily tweak reader settings in a book
      applyPreferencesSnapshot(
        {
          theme: 'dark',
          fontSize: 28,
          brightness: 50,
          readingMode: 'paginated',
          pageTransition: 'off',
        },
        { syncCloud: false }
      );
      expect(useReaderStore.getState().fontSize).toBe(28);
      expect(useReaderStore.getState().pageTransition).toBe('off');
      expect(arePreferencesEqual(getActivePreferencesSnapshot(), savedPreset)).toBe(false);

      // Revert reader appearance only to custom defaults
      resetReaderAppearanceToDefaults('custom', { syncCloud: false });
      expect(useReaderStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().fontSize).toBe(22);
      expect(useReaderStore.getState().brightness).toBe(80);
      expect(useReaderStore.getState().readingMode).toBe('scroll');
      expect(useReaderStore.getState().pageTransition).toBe('fade');

      // Tweak sticky scroll & speech rate, then revert all to custom defaults
      applyPreferencesSnapshot({ stickyScrollEnabled: true, speechRate: 1.75 }, { syncCloud: false });
      const reverted = revertToCustomDefaults({ syncCloud: false });
      expect(reverted).toEqual(savedPreset);
      expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(false);
      expect(usePreferencesStore.getState().speechRate).toBe(1.25);

      // Reset reader appearance to factory defaults
      resetReaderAppearanceToDefaults('factory', { syncCloud: false });
      expect(useReaderStore.getState().theme).toBe('light');
      expect(useReaderStore.getState().fontSize).toBe(18);
      expect(useReaderStore.getState().readingMode).toBe('paginated');
      expect(useReaderStore.getState().pageTransition).toBe('3d');
      expect(useReaderStore.getState().isPageTransitionCustomized).toBe(false);

      // Reset all to factory defaults and clear custom preset (clears device-local speechVoiceURI too)
      usePreferencesStore.getState().setSpeechVoiceURI('Local OS Voice');
      resetAllPreferencesToFactoryDefaults({ clearCustomPreset: true, syncCloud: false });
      expect(getActivePreferencesSnapshot()).toEqual(FACTORY_PREFERENCES);
      expect('speechVoiceURI' in FACTORY_PREFERENCES).toBe(false);
      expect(usePreferencesStore.getState().speechVoiceURI).toBeNull();
      expect(FACTORY_PREFERENCES.bookshelfViewMode).toBe('shelf');
      expect(FACTORY_PREFERENCES.catalogViewMode).toBe('grid');
      expect(FACTORY_PREFERENCES.catalogPageSize).toBe(12);
      expect(FACTORY_PREFERENCES.compendiumBrowseMode).toBe('pagination');
      expect(FACTORY_PREFERENCES.compendiumPageSize).toBe(24);
      expect(useReaderStore.getState().isPageTransitionCustomized).toBe(false);
      expect(usePreferencesStore.getState().exitBookmarkReminderEnabled).toBe(true);
      expect(usePreferencesStore.getState().customDefaults).toBeNull();
      expect(revertToCustomDefaults({ syncCloud: false })).toBeNull();

      // Verify device-adaptive factory reset on mobile viewport (< 640px -> 15px)
      const originalInnerWidth = window.innerWidth;
      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: 375,
      });
      resetReaderAppearanceToDefaults('factory', { syncCloud: false });
      expect(useReaderStore.getState().fontSize).toBe(15);
      expect(useReaderStore.getState().isFontSizeCustomized).toBe(false);
      expect(getActivePreferencesSnapshot().fontSize).toBe(15);

      Object.defineProperty(window, 'innerWidth', {
        configurable: true,
        writable: true,
        value: originalInnerWidth,
      });
    });
  });

  describe('cloud synchronization & LWW reconciliation', () => {
    it('schedules debounced cloud sync and pushes preferences payload to updateProfile', () => {
      vi.useFakeTimers();
      try {
        const mockUpdateProfile = vi
          .spyOn(useAuthStore.getState(), 'updateProfile')
          .mockResolvedValue({ error: null });
        useAuthStore.setState({
          user: { id: 'user-123' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
        });

        applyPreferencesSnapshot({ theme: 'dark', fontSize: 20 }, { syncDelayMs: 300 });
        expect(mockUpdateProfile).not.toHaveBeenCalled();

        vi.advanceTimersByTime(300);
        expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
        expect(mockUpdateProfile).toHaveBeenCalledWith({
          preferences: expect.objectContaining({
            active: expect.objectContaining({ theme: 'dark', fontSize: 20 }),
          }),
        });
      } finally {
        vi.useRealTimers();
      }
    });

    it('hydrates local stores from structured cloud profile.preferences when remote is newer', () => {
      const remotePreset = {
        ...FACTORY_PREFERENCES,
        theme: 'sepia' as const,
        fontSize: 20,
        readingMode: 'scroll' as const,
        columnWidth: 'normal' as const,
      };
      const profile: Profile = {
        id: 'u1',
        display_name: 'Scholar',
        username: 'scholar',
        bio: null,
        is_public: false,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        preferences: {
          active: remotePreset,
          customDefaults: remotePreset,
          updatedAt: '2026-10-31T20:00:00.000Z',
        },
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-10-31T20:00:00.000Z',
      };

      reconcileCloudPreferencesWithLocal(profile);

      expect(useThemeStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().fontSize).toBe(20);
      expect(useReaderStore.getState().readingMode).toBe('scroll');
      expect(useReaderStore.getState().columnWidth).toBe('normal');
      expect(usePreferencesStore.getState().customDefaults).toEqual(remotePreset);
      expect(usePreferencesStore.getState().preferencesUpdatedAt).toBe(
        '2026-10-31T20:00:00.000Z'
      );
    });

    it('pushes newer local preferences to cloud when local preferencesUpdatedAt is newer than remote', () => {
      const mockUpdateProfile = vi
        .spyOn(useAuthStore.getState(), 'updateProfile')
        .mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'u1' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
      });

      applyPreferencesSnapshot({ theme: 'dark', fontSize: 24 }, { syncCloud: false });
      usePreferencesStore.getState().setPreferencesUpdatedAt('2026-10-31T22:00:00.000Z');

      const staleRemoteProfile: Profile = {
        id: 'u1',
        display_name: 'Scholar',
        username: 'scholar',
        bio: null,
        is_public: false,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        preferences: {
          active: FACTORY_PREFERENCES,
          customDefaults: null,
          updatedAt: '2026-10-31T10:00:00.000Z',
        },
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-10-31T10:00:00.000Z',
      };

      reconcileCloudPreferencesWithLocal(staleRemoteProfile);

      expect(useThemeStore.getState().theme).toBe('dark');
      expect(useReaderStore.getState().fontSize).toBe(24);
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ theme: 'dark', fontSize: 24 }),
        }),
      });
    });

    it('supports non-writing fallback reads on pre-migration legacy profile payloads and emits preferences-only updates', () => {
      const legacyProfile = {
        id: 'u1',
        display_name: 'Scholar',
        username: 'scholar',
        bio: null,
        is_public: false,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        preferred_theme: 'sepia',
        font_size: 22,
        preferences: {},
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-10-31T10:00:00.000Z',
      } as unknown as Profile;

      reconcileCloudPreferencesWithLocal(legacyProfile);
      expect(useThemeStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().fontSize).toBe(22);
      expect(usePreferencesStore.getState().preferencesUpdatedAt).toBe('2026-10-31T10:00:00.000Z');

      const payload = buildProfilePreferencesPayload('2026-10-31T12:00:00.000Z');
      expect(payload).toEqual({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ theme: 'sepia', fontSize: 22 }),
          updatedAt: '2026-10-31T12:00:00.000Z',
        }),
      });
      expect(payload).not.toHaveProperty('preferred_theme');
      expect(payload).not.toHaveProperty('font_size');
    });

    it('self-heals divergent useThemeStore vs useReaderStore theme and preserves local dark/sepia over empty cloud preferences on refresh', () => {
      const mockUpdateProfile = vi
        .spyOn(useAuthStore.getState(), 'updateProfile')
        .mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'u1' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
      });

      // 1. Divergent state: useThemeStore is dark while useReaderStore is light
      useThemeStore.getState().setTheme('dark');
      useReaderStore.setState({ theme: 'light' });

      const staleStructuredProfile: Profile = {
        id: 'u1',
        display_name: 'Scholar',
        username: 'scholar',
        bio: null,
        is_public: false,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        preferences: {
          active: FACTORY_PREFERENCES,
          customDefaults: null,
          updatedAt: '2026-10-31T10:00:00.000Z',
        },
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-10-31T10:00:00.000Z',
      };

      reconcileCloudPreferencesWithLocal(staleStructuredProfile);
      expect(useThemeStore.getState().theme).toBe('dark');
      expect(useReaderStore.getState().theme).toBe('dark');
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ theme: 'dark' }),
        }),
      });

      // 2. Empty cloud preferences with null localUpdatedAt while local theme is sepia
      mockUpdateProfile.mockClear();
      usePreferencesStore.getState().setPreferencesUpdatedAt(null);
      useThemeStore.getState().setTheme('sepia');
      useReaderStore.setState({ theme: 'sepia' });

      const uninitializedProfile: Profile = {
        ...staleStructuredProfile,
        preferences: {},
      };

      reconcileCloudPreferencesWithLocal(uninitializedProfile);
      expect(useThemeStore.getState().theme).toBe('sepia');
      expect(useReaderStore.getState().theme).toBe('sepia');
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ theme: 'sepia' }),
        }),
      });
    });

    it('reconciles newer cloud customDefaults and non-theme preferences even when self-healing globalTheme !== readerTheme drift', () => {
      const mockUpdateProfile = vi
        .spyOn(useAuthStore.getState(), 'updateProfile')
        .mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'u1' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
      });

      usePreferencesStore.getState().setPreferencesUpdatedAt('2026-10-01T00:00:00.000Z');
      useThemeStore.getState().setTheme('light');
      useReaderStore.setState({ theme: 'dark', fontSize: 16 });

      const newerCloudProfile: Profile = {
        id: 'u1',
        display_name: 'Scholar',
        username: 'scholar',
        bio: null,
        is_public: false,
        show_streak: true,
        show_challenge: true,
        show_bookshelves: true,
        preferences: {
          active: {
            ...FACTORY_PREFERENCES,
            theme: 'sepia',
            fontSize: 22,
          },
          customDefaults: {
            ...FACTORY_PREFERENCES,
            theme: 'sepia',
            fontSize: 20,
          },
          updatedAt: '2026-11-15T12:00:00.000Z',
        },
        created_at: '2026-01-01T00:00:00.000Z',
        updated_at: '2026-11-15T12:00:00.000Z',
      };

      reconcileCloudPreferencesWithLocal(newerCloudProfile);

      // Theme drift heals to globalTheme ('light') while preserving cloud customDefaults & fontSize
      expect(useThemeStore.getState().theme).toBe('light');
      expect(useReaderStore.getState().theme).toBe('light');
      expect(useReaderStore.getState().fontSize).toBe(22);
      expect(usePreferencesStore.getState().customDefaults?.fontSize).toBe(20);
      expect(mockUpdateProfile).toHaveBeenCalledWith({
        preferences: expect.objectContaining({
          active: expect.objectContaining({ theme: 'light', fontSize: 22 }),
          customDefaults: expect.objectContaining({ fontSize: 20 }),
        }),
      });
    });

    it('flushPendingPreferencesCloudSync short-circuits when clean or offline and flushes scheduled updates immediately', async () => {
      const mockUpdateProfile = vi
        .spyOn(useAuthStore.getState(), 'updateProfile')
        .mockResolvedValue({ error: null });
      useAuthStore.setState({
        user: { id: 'u1' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
      });

      // 1. Clean state triggers zero updateProfile calls
      await flushPendingPreferencesCloudSync();
      expect(mockUpdateProfile).not.toHaveBeenCalled();

      // 2. Schedule debounced update, verify offline skips updateProfile cleanly
      vi.useFakeTimers();
      try {
        schedulePreferencesCloudSync(500);
        expect(mockUpdateProfile).not.toHaveBeenCalled();

        Object.defineProperty(navigator, 'onLine', { value: false, configurable: true, writable: true });
        await flushPendingPreferencesCloudSync();
        expect(mockUpdateProfile).not.toHaveBeenCalled();

        // 3. Re-schedule while online and flush immediately before timer fires
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
        schedulePreferencesCloudSync(500);
        await flushPendingPreferencesCloudSync();
        expect(mockUpdateProfile).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(600);
        expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
      } finally {
        Object.defineProperty(navigator, 'onLine', { value: true, configurable: true, writable: true });
        cancelPendingPreferencesCloudSync();
        vi.useRealTimers();
      }
    });

    it('applies legacy cloud fields without clobbering healed theme drift and schedules only one consolidated upload', () => {
      vi.useFakeTimers();
      try {
        const mockUpdateProfile = vi
          .spyOn(useAuthStore.getState(), 'updateProfile')
          .mockResolvedValue({ error: null });
        useAuthStore.setState({
          user: { id: 'u1' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
        });

        usePreferencesStore.getState().setPreferencesUpdatedAt(null);
        useThemeStore.getState().setTheme('light');
        useReaderStore.setState({ theme: 'dark', fontSize: 16 });

        const legacyProfile = {
          id: 'u1',
          display_name: 'Scholar',
          username: 'scholar',
          bio: null,
          is_public: false,
          show_streak: true,
          show_challenge: true,
          show_bookshelves: true,
          preferences: null,
          preferred_theme: 'sepia',
          font_size: 22,
          created_at: '2026-01-01T00:00:00.000Z',
          updated_at: '2026-12-01T00:00:00.000Z',
        } as unknown as Profile;

        reconcileCloudPreferencesWithLocal(legacyProfile);

        // Non-theme legacy settings apply while healed globalTheme ('light') is preserved over legacy 'sepia'
        expect(useThemeStore.getState().theme).toBe('light');
        expect(useReaderStore.getState().theme).toBe('light');
        expect(useReaderStore.getState().fontSize).toBe(22);

        vi.runAllTimers();
        expect(mockUpdateProfile).toHaveBeenCalledTimes(1);
        expect(mockUpdateProfile).toHaveBeenCalledWith({
          preferences: expect.objectContaining({
            active: expect.objectContaining({ theme: 'light', fontSize: 22 }),
          }),
        });
      } finally {
        cancelPendingPreferencesCloudSync();
        vi.useRealTimers();
      }
    });

    it('Batch B (F-03.3): reconciles customDefaultsUpdatedAt independently from active updatedAt', () => {
      vi.useFakeTimers();
      try {
        const mockUpdateProfile = vi
          .spyOn(useAuthStore.getState(), 'updateProfile')
          .mockResolvedValue({ error: null });
        useAuthStore.setState({
          user: { id: 'u-custom-lww' } as unknown as NonNullable<ReturnType<typeof useAuthStore.getState>['user']>,
        });

        const localCustomPreset = {
          ...FACTORY_PREFERENCES,
          fontFamily: 'mono' as const,
          fontSize: 21,
        };
        usePreferencesStore.setState({
          preferencesUpdatedAt: '2026-12-20T00:00:00.000Z',
          customDefaults: localCustomPreset,
          customDefaultsUpdatedAt: '2026-12-25T12:00:00.000Z', // Newer than remote customDefaults
        });

        const remoteProfile = {
          id: 'u-custom-lww',
          preferences: {
            active: { ...FACTORY_PREFERENCES, fontSize: 24 },
            customDefaults: { ...FACTORY_PREFERENCES, fontFamily: 'sans' },
            customDefaultsUpdatedAt: '2026-12-21T00:00:00.000Z',
            updatedAt: '2026-12-26T00:00:00.000Z', // Newer than local active
          },
          updated_at: '2026-12-26T00:00:00.000Z',
        } as unknown as Profile;

        reconcileCloudPreferencesWithLocal(remoteProfile);

        // Active typography adopts newer remote fontSize=24 while customDefaults retains newer local mono preset!
        expect(useReaderStore.getState().fontSize).toBe(24);
        expect(usePreferencesStore.getState().customDefaults?.fontFamily).toBe('mono');

        vi.runAllTimers();
        expect(mockUpdateProfile).toHaveBeenCalledWith({
          preferences: expect.objectContaining({
            active: expect.objectContaining({ fontSize: 24 }),
            customDefaults: expect.objectContaining({ fontFamily: 'mono' }),
            customDefaultsUpdatedAt: '2026-12-25T12:00:00.000Z',
          }),
        });
      } finally {
        cancelPendingPreferencesCloudSync();
        vi.useRealTimers();
      }
    });
  });
});
