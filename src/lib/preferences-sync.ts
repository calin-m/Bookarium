/**
 * @module src/lib/preferences-sync
 * @scope Cross-store scholar preferences coordinator bundling active display/narration/library-browsing settings (20-key cloud snapshot; keeping `speechVoiceURI` and `offlineStorageLimitMb` strictly device-local), `customDefaults` presets, write-only pre-sign-out flushing (`flushPendingPreferencesCloudSync`), and LWW `public.profiles.preferences` cloud sync.
 * @invariant Sanitize every untrusted local or cloud field through `sanitizePreferencesSnapshot` with clamped numeric bounds and strict enum allowlists (including `pageLayout` defaulting to `'single'` for legacy 19-key cloud payloads, and safely ignoring legacy `speechVoiceURI` keys so OS Web Speech URIs never overwrite across devices), and resolve adaptive baseline font sizing (`resolveDefaultReaderFontSize`) and hardware-tier page transitions (`resolveDefaultPageTransition`) via `getFactoryPreferences`.
 * @invariant Perform Last-Write-Wins reconciliation independently on `updatedAt` (active snapshot) and `customDefaultsUpdatedAt` (saved `"My Default"` preset) in `public.profiles.preferences` JSONB (writing only `preferences`, with non-writing fallback read compatibility for pre-migration legacy payloads), heal unsynced local `useThemeStore` vs. `useReaderStore` theme drift without aborting cloud `customDefaults` / LWW reconciliation, flush any queued debounce edits cleanly via `flushPendingPreferencesCloudSync()` on sign-out without emitting requests when clean or offline, and preserve unauthenticated local customization on sign-out unless explicitly wiped.
 * @rationale Centralizing cross-store capture/application breaks circular dependencies between `useThemeStore`, `useReaderStore`, `usePreferencesStore`, and `useAnnotationStore`, while consolidating settings into `profiles.preferences` removes split-brain legacy column dual-writes.
 * @adr ADR-073, ADR-079, ADR-080, ADR-086, ADR-087, ADR-096
 */

import {
  READER_FONT_CONFIG,
  READER_PAGE_LAYOUT_CONFIG,
  READER_PAGE_TRANSITION_CONFIG,
  resolveDefaultReaderFontSize,
  resolveDefaultPageTransition,
} from '@/config/reader-config';
import { useThemeStore, type AppTheme } from '@/stores/useThemeStore';
import {
  useReaderStore,
  type ReaderFontFamily,
  type ReaderReadingMode,
  type ReaderColumnWidth,
  type ReaderPageLayout,
  type ReaderPageTransition,
} from '@/stores/useReaderStore';
import {
  DEFAULT_BOOKSHELF_VIEW_MODE,
  DEFAULT_CATALOG_PAGE_SIZE,
  DEFAULT_CATALOG_VIEW_MODE,
  DEFAULT_COMPENDIUM_BROWSE_MODE,
  DEFAULT_COMPENDIUM_PAGE_SIZE,
  usePreferencesStore,
  type BookshelfViewMode,
  type CatalogPageSizePref,
  type CatalogViewModePref,
  type CompendiumBrowseModePref,
  type CompendiumPageSizePref,
  type ScholarPreferencesSnapshot,
} from '@/stores/usePreferencesStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import { useAuthStore } from '@/stores/useAuthStore';
import type { Json, Profile } from '@/types/database.types';

export type { ScholarPreferencesSnapshot };

export type ReaderAppearanceSnapshot = Pick<
  ScholarPreferencesSnapshot,
  | 'theme'
  | 'fontFamily'
  | 'fontSize'
  | 'lineHeight'
  | 'brightness'
  | 'readingMode'
  | 'columnWidth'
  | 'pageLayout'
  | 'pageTransition'
>;

export interface ProfilePreferencesPayload {
  active: ScholarPreferencesSnapshot;
  customDefaults: ScholarPreferencesSnapshot | null;
  customDefaultsUpdatedAt?: string | null;
  updatedAt: string;
}

export const FACTORY_PREFERENCES: Readonly<ScholarPreferencesSnapshot> = Object.freeze({
  theme: 'light',
  stickyScrollEnabled: true,
  fontFamily: 'serif',
  fontSize: READER_FONT_CONFIG.DEFAULT_SIZE,
  lineHeight: READER_FONT_CONFIG.DEFAULT_LINE_HEIGHT,
  brightness: READER_FONT_CONFIG.DEFAULT_BRIGHTNESS,
  readingMode: 'paginated',
  columnWidth: 'wide',
  pageLayout: READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
  pageTransition: READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  spoilerShieldEnabled: true,
  speechRate: 1.0,
  speechAutoPageAdvance: true,
  speechHighlightEnabled: true,
  exitBookmarkReminderEnabled: true,
  bookshelfViewMode: DEFAULT_BOOKSHELF_VIEW_MODE,
  catalogViewMode: DEFAULT_CATALOG_VIEW_MODE,
  catalogPageSize: DEFAULT_CATALOG_PAGE_SIZE,
  compendiumBrowseMode: DEFAULT_COMPENDIUM_BROWSE_MODE,
  compendiumPageSize: DEFAULT_COMPENDIUM_PAGE_SIZE,
});

/**
 * Resolves the factory preferences snapshot with device-adaptive default font size
 * and optional hardware-tier-aware default page-turn animation (`'3d'` on medium/high, `'fade'` on low).
 */
export function getFactoryPreferences(
  viewportWidth?: number,
  tier?: 'high' | 'medium' | 'low'
): ScholarPreferencesSnapshot {
  return {
    ...FACTORY_PREFERENCES,
    fontSize: resolveDefaultReaderFontSize(viewportWidth),
    pageTransition: resolveDefaultPageTransition(tier),
  };
}

function isValidTheme(val: unknown): val is AppTheme {
  return val === 'light' || val === 'sepia' || val === 'dark';
}

function isValidFontFamily(val: unknown): val is ReaderFontFamily {
  return val === 'serif' || val === 'sans' || val === 'mono';
}

function isValidReadingMode(val: unknown): val is ReaderReadingMode {
  return val === 'paginated' || val === 'scroll';
}

function isValidColumnWidth(val: unknown): val is ReaderColumnWidth {
  return val === 'narrow' || val === 'normal' || val === 'wide';
}

function isValidPageLayout(val: unknown): val is ReaderPageLayout {
  return val === 'single' || val === 'spread';
}

function isValidPageTransition(val: unknown): val is ReaderPageTransition {
  return val === '3d' || val === 'fade' || val === 'off';
}

function isValidBookshelfViewMode(val: unknown): val is BookshelfViewMode {
  return val === 'shelf' || val === 'grid';
}

function isValidCatalogViewMode(val: unknown): val is CatalogViewModePref {
  return val === 'grid' || val === 'shelf';
}

function isValidCatalogPageSize(val: unknown): val is CatalogPageSizePref {
  return val === 6 || val === 12 || val === 24;
}

function isValidCompendiumBrowseMode(val: unknown): val is CompendiumBrowseModePref {
  return val === 'pagination' || val === 'load_more';
}

function isValidCompendiumPageSize(val: unknown): val is CompendiumPageSizePref {
  return val === 12 || val === 24 || val === 48;
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(Math.max(val, min), max);
}

/**
 * Normalizes and validates an untrusted or partial preferences object against a fallback snapshot.
 */
export function sanitizePreferencesSnapshot(
  raw: unknown,
  fallback: ScholarPreferencesSnapshot = FACTORY_PREFERENCES
): ScholarPreferencesSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...fallback };
  }
  const rec = raw as Record<string, unknown>;
  const rawLineHeight = clampNumber(rec.lineHeight, 1.2, 2.6, fallback.lineHeight);

  return {
    theme: isValidTheme(rec.theme) ? rec.theme : fallback.theme,
    stickyScrollEnabled:
      typeof rec.stickyScrollEnabled === 'boolean'
        ? rec.stickyScrollEnabled
        : fallback.stickyScrollEnabled,
    fontFamily: isValidFontFamily(rec.fontFamily) ? rec.fontFamily : fallback.fontFamily,
    fontSize: Math.round(
      clampNumber(
        rec.fontSize,
        READER_FONT_CONFIG.MIN_SIZE,
        READER_FONT_CONFIG.MAX_SIZE,
        fallback.fontSize
      )
    ),
    lineHeight: Number(rawLineHeight.toFixed(2)),
    brightness: Math.round(
      clampNumber(
        rec.brightness,
        READER_FONT_CONFIG.MIN_BRIGHTNESS,
        READER_FONT_CONFIG.MAX_BRIGHTNESS,
        fallback.brightness
      )
    ),
    readingMode: isValidReadingMode(rec.readingMode) ? rec.readingMode : fallback.readingMode,
    columnWidth: isValidColumnWidth(rec.columnWidth) ? rec.columnWidth : fallback.columnWidth,
    pageLayout: isValidPageLayout(rec.pageLayout)
      ? rec.pageLayout
      : fallback.pageLayout ?? READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT,
    pageTransition: isValidPageTransition(rec.pageTransition)
      ? rec.pageTransition
      : fallback.pageTransition ?? READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
    spoilerShieldEnabled:
      typeof rec.spoilerShieldEnabled === 'boolean'
        ? rec.spoilerShieldEnabled
        : fallback.spoilerShieldEnabled,
    speechRate: Number(clampNumber(rec.speechRate, 0.5, 2.5, fallback.speechRate).toFixed(2)),
    speechAutoPageAdvance:
      typeof rec.speechAutoPageAdvance === 'boolean'
        ? rec.speechAutoPageAdvance
        : fallback.speechAutoPageAdvance,
    speechHighlightEnabled:
      typeof rec.speechHighlightEnabled === 'boolean'
        ? rec.speechHighlightEnabled
        : fallback.speechHighlightEnabled,
    exitBookmarkReminderEnabled:
      typeof rec.exitBookmarkReminderEnabled === 'boolean'
        ? rec.exitBookmarkReminderEnabled
        : fallback.exitBookmarkReminderEnabled ?? true,
    bookshelfViewMode: isValidBookshelfViewMode(rec.bookshelfViewMode)
      ? rec.bookshelfViewMode
      : fallback.bookshelfViewMode ?? DEFAULT_BOOKSHELF_VIEW_MODE,
    catalogViewMode: isValidCatalogViewMode(rec.catalogViewMode)
      ? rec.catalogViewMode
      : fallback.catalogViewMode ?? DEFAULT_CATALOG_VIEW_MODE,
    catalogPageSize: isValidCatalogPageSize(rec.catalogPageSize)
      ? rec.catalogPageSize
      : fallback.catalogPageSize ?? DEFAULT_CATALOG_PAGE_SIZE,
    compendiumBrowseMode: isValidCompendiumBrowseMode(rec.compendiumBrowseMode)
      ? rec.compendiumBrowseMode
      : fallback.compendiumBrowseMode ?? DEFAULT_COMPENDIUM_BROWSE_MODE,
    compendiumPageSize: isValidCompendiumPageSize(rec.compendiumPageSize)
      ? rec.compendiumPageSize
      : fallback.compendiumPageSize ?? DEFAULT_COMPENDIUM_PAGE_SIZE,
  };
}

/**
 * Compares two full ScholarPreferencesSnapshot objects for value equality.
 */
export function arePreferencesEqual(
  a: ScholarPreferencesSnapshot | null | undefined,
  b: ScholarPreferencesSnapshot | null | undefined
): boolean {
  if (!a || !b) return false;
  return (
    a.theme === b.theme &&
    a.stickyScrollEnabled === b.stickyScrollEnabled &&
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    Math.abs(a.lineHeight - b.lineHeight) < 0.005 &&
    a.brightness === b.brightness &&
    a.readingMode === b.readingMode &&
    a.columnWidth === b.columnWidth &&
    (a.pageLayout ?? READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT) ===
      (b.pageLayout ?? READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT) &&
    (a.pageTransition ?? READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION) ===
      (b.pageTransition ?? READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION) &&
    a.spoilerShieldEnabled === b.spoilerShieldEnabled &&
    Math.abs(a.speechRate - b.speechRate) < 0.005 &&
    a.speechAutoPageAdvance === b.speechAutoPageAdvance &&
    a.speechHighlightEnabled === b.speechHighlightEnabled &&
    (a.exitBookmarkReminderEnabled ?? true) === (b.exitBookmarkReminderEnabled ?? true) &&
    (a.bookshelfViewMode ?? DEFAULT_BOOKSHELF_VIEW_MODE) ===
      (b.bookshelfViewMode ?? DEFAULT_BOOKSHELF_VIEW_MODE) &&
    (a.catalogViewMode ?? DEFAULT_CATALOG_VIEW_MODE) ===
      (b.catalogViewMode ?? DEFAULT_CATALOG_VIEW_MODE) &&
    (a.catalogPageSize ?? DEFAULT_CATALOG_PAGE_SIZE) ===
      (b.catalogPageSize ?? DEFAULT_CATALOG_PAGE_SIZE) &&
    (a.compendiumBrowseMode ?? DEFAULT_COMPENDIUM_BROWSE_MODE) ===
      (b.compendiumBrowseMode ?? DEFAULT_COMPENDIUM_BROWSE_MODE) &&
    (a.compendiumPageSize ?? DEFAULT_COMPENDIUM_PAGE_SIZE) ===
      (b.compendiumPageSize ?? DEFAULT_COMPENDIUM_PAGE_SIZE)
  );
}

/**
 * Compares two reader appearance subsets (used in the Focus Reader `ReaderControls` drawer).
 */
export function areReaderAppearancePreferencesEqual(
  a: ReaderAppearanceSnapshot | null | undefined,
  b: ReaderAppearanceSnapshot | null | undefined
): boolean {
  if (!a || !b) return false;
  return (
    a.theme === b.theme &&
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    Math.abs(a.lineHeight - b.lineHeight) < 0.005 &&
    a.brightness === b.brightness &&
    a.readingMode === b.readingMode &&
    a.columnWidth === b.columnWidth &&
    (a.pageLayout ?? READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT) ===
      (b.pageLayout ?? READER_PAGE_LAYOUT_CONFIG.DEFAULT_LAYOUT) &&
    (a.pageTransition ?? READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION) ===
      (b.pageTransition ?? READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION)
  );
}

/**
 * Reads the current live preferences across all 4 client stores.
 */
export function getActivePreferencesSnapshot(
  tier?: 'high' | 'medium' | 'low'
): ScholarPreferencesSnapshot {
  const themeState = useThemeStore.getState();
  const readerState = useReaderStore.getState();
  const prefState = usePreferencesStore.getState();
  const annotState = useAnnotationStore.getState();

  return sanitizePreferencesSnapshot({
    theme: themeState.theme || readerState.theme || FACTORY_PREFERENCES.theme,
    stickyScrollEnabled: prefState.stickyScrollEnabled,
    fontFamily: readerState.fontFamily,
    fontSize: !readerState.isFontSizeCustomized
      ? resolveDefaultReaderFontSize()
      : readerState.fontSize,
    lineHeight: readerState.lineHeight,
    brightness: readerState.brightness,
    readingMode: readerState.readingMode,
    columnWidth: readerState.columnWidth,
    pageLayout: readerState.pageLayout,
    pageTransition:
      !readerState.isPageTransitionCustomized &&
      readerState.pageTransition === READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION
        ? resolveDefaultPageTransition(tier)
        : readerState.pageTransition,
    spoilerShieldEnabled: annotState.spoilerShieldEnabled,
    speechRate: prefState.speechRate,
    speechAutoPageAdvance: prefState.speechAutoPageAdvance,
    speechHighlightEnabled: prefState.speechHighlightEnabled,
    exitBookmarkReminderEnabled: prefState.exitBookmarkReminderEnabled,
    bookshelfViewMode: prefState.bookshelfViewMode,
    catalogViewMode: prefState.catalogViewMode,
    catalogPageSize: prefState.catalogPageSize,
    compendiumBrowseMode: prefState.compendiumBrowseMode,
    compendiumPageSize: prefState.compendiumPageSize,
  });
}

let preferencesSyncDebounceTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Cancels any pending debounced preferences cloud sync (called on signOut or account deletion).
 */
export function cancelPendingPreferencesCloudSync(): void {
  if (preferencesSyncDebounceTimer !== null) {
    clearTimeout(preferencesSyncDebounceTimer);
    preferencesSyncDebounceTimer = null;
  }
}

/**
 * Immediately flushes any pending debounced preferences update before sign-out without
 * emitting redundant requests when no debounced change is queued.
 */
export async function flushPendingPreferencesCloudSync(): Promise<void> {
  if (preferencesSyncDebounceTimer === null) return;
  cancelPendingPreferencesCloudSync();
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const currentUser = useAuthStore.getState().user;
  if (!currentUser) return;
  const updatePayload = buildProfilePreferencesPayload();
  try {
    await useAuthStore.getState().updateProfile(updatePayload);
  } catch {
    // Non-blocking fallback
  }
}

/**
 * Constructs the Supabase `public.profiles` update payload for current preferences and custom preset.
 */
export function buildProfilePreferencesPayload(
  updatedAtOverride?: string
): {
  preferences: Json;
} {
  const active = getActivePreferencesSnapshot();
  const { customDefaults, customDefaultsUpdatedAt, preferencesUpdatedAt } =
    usePreferencesStore.getState();
  const updatedAt = updatedAtOverride || preferencesUpdatedAt || new Date().toISOString();

  const payload: ProfilePreferencesPayload = {
    active,
    customDefaults: customDefaults ? sanitizePreferencesSnapshot(customDefaults) : null,
    ...(customDefaultsUpdatedAt ? { customDefaultsUpdatedAt } : {}),
    updatedAt,
  };

  return {
    preferences: payload as unknown as Json,
  };
}

/**
 * Records a local modification timestamp and schedules a debounced sync to `public.profiles` when signed in.
 */
export function schedulePreferencesCloudSync(delayMs = 500): void {
  const nowIso = new Date().toISOString();
  usePreferencesStore.getState().setPreferencesUpdatedAt(nowIso);

  const user = useAuthStore.getState().user;
  if (!user) return;

  cancelPendingPreferencesCloudSync();

  if (delayMs <= 0) {
    const updatePayload = buildProfilePreferencesPayload(nowIso);
    void useAuthStore.getState().updateProfile(updatePayload)?.catch?.(() => {});
    return;
  }

  preferencesSyncDebounceTimer = setTimeout(() => {
    preferencesSyncDebounceTimer = null;
    const currentUser = useAuthStore.getState().user;
    if (!currentUser) return;
    const updatePayload = buildProfilePreferencesPayload();
    void useAuthStore.getState().updateProfile(updatePayload)?.catch?.(() => {});
  }, delayMs);
}

/**
 * Atomically applies a partial or complete preferences snapshot across all stores.
 */
export function applyPreferencesSnapshot(
  partialSnapshot: Partial<ScholarPreferencesSnapshot>,
  options: { syncCloud?: boolean; syncDelayMs?: number } = {}
): ScholarPreferencesSnapshot {
  const current = getActivePreferencesSnapshot();
  const next = sanitizePreferencesSnapshot({ ...current, ...partialSnapshot }, current);

  // 1. Theme Store & Reader Store Theme
  useReaderStore.getState().setTheme(next.theme);
  useReaderStore.getState().setFontFamily(next.fontFamily);
  useReaderStore.getState().setFontSize(next.fontSize);
  useReaderStore.getState().setLineHeight(next.lineHeight);
  useReaderStore.getState().setBrightness(next.brightness);
  useReaderStore.getState().setReadingMode(next.readingMode);
  useReaderStore.getState().setColumnWidth(next.columnWidth);
  if ('pageLayout' in partialSnapshot && next.pageLayout) {
    useReaderStore.getState().setPageLayout(next.pageLayout);
  }
  if ('pageTransition' in partialSnapshot && next.pageTransition) {
    useReaderStore.getState().setPageTransition(next.pageTransition);
  }

  // 2. Preferences Store (speechVoiceURI remains strictly device-local and is untouched by cloud sync)
  const prefStore = usePreferencesStore.getState();
  prefStore.setStickyScrollEnabled(next.stickyScrollEnabled);
  prefStore.setSpeechRate(next.speechRate);
  prefStore.setSpeechAutoPageAdvance(next.speechAutoPageAdvance);
  prefStore.setSpeechHighlightEnabled(next.speechHighlightEnabled);
  if (typeof next.exitBookmarkReminderEnabled === 'boolean') {
    prefStore.setExitBookmarkReminderEnabled(next.exitBookmarkReminderEnabled);
  }
  if ('bookshelfViewMode' in partialSnapshot) {
    prefStore.setBookshelfViewMode(next.bookshelfViewMode);
  }
  if ('catalogViewMode' in partialSnapshot) {
    prefStore.setCatalogViewMode(next.catalogViewMode);
  }
  if ('catalogPageSize' in partialSnapshot) {
    prefStore.setCatalogPageSize(next.catalogPageSize);
  }
  if ('compendiumBrowseMode' in partialSnapshot) {
    prefStore.setCompendiumBrowseMode(next.compendiumBrowseMode);
  }
  if ('compendiumPageSize' in partialSnapshot) {
    prefStore.setCompendiumPageSize(next.compendiumPageSize);
  }

  // 3. Annotation Store (Symposium Spoiler Shield)
  useAnnotationStore.getState().setSpoilerShieldEnabled(next.spoilerShieldEnabled);

  if (options.syncCloud !== false) {
    schedulePreferencesCloudSync(options.syncDelayMs);
  }

  return next;
}

/**
 * Saves the current active settings across all stores as the scholar's personal default preset (`customDefaults`).
 */
export function saveCurrentAsCustomDefaults(
  options: { syncCloud?: boolean; syncDelayMs?: number; tier?: 'high' | 'medium' | 'low' } = {}
): ScholarPreferencesSnapshot {
  const snapshot = getActivePreferencesSnapshot(options.tier);
  const prefStore = usePreferencesStore.getState();
  prefStore.setCustomDefaults(snapshot);
  prefStore.setCustomDefaultsUpdatedAt(new Date().toISOString());
  if (options.syncCloud !== false) {
    schedulePreferencesCloudSync(options.syncDelayMs ?? 0);
  }
  return snapshot;
}

/**
 * Reverts all active settings to the scholar's saved `customDefaults` preset (if present).
 */
export function revertToCustomDefaults(
  options: { syncCloud?: boolean; syncDelayMs?: number } = {}
): ScholarPreferencesSnapshot | null {
  const { customDefaults } = usePreferencesStore.getState();
  if (!customDefaults) return null;
  return applyPreferencesSnapshot(customDefaults, {
    syncCloud: options.syncCloud ?? true,
    syncDelayMs: options.syncDelayMs ?? 0,
  });
}

/**
 * Resets all active settings back to Bookarium's factory defaults (`getFactoryPreferences()`).
 */
export function resetAllPreferencesToFactoryDefaults(
  options: {
    clearCustomPreset?: boolean;
    syncCloud?: boolean;
    syncDelayMs?: number;
    tier?: 'high' | 'medium' | 'low';
  } = {}
): ScholarPreferencesSnapshot {
  if (options.clearCustomPreset) {
    const prefStore = usePreferencesStore.getState();
    prefStore.setCustomDefaults(null);
    prefStore.setCustomDefaultsUpdatedAt(new Date().toISOString());
  }
  const factoryTarget = getFactoryPreferences(undefined, options.tier);
  const applied = applyPreferencesSnapshot(factoryTarget, {
    syncCloud: options.syncCloud ?? true,
    syncDelayMs: options.syncDelayMs ?? 0,
  });
  // Factory reset clears the device-local narration voice selection on this browser as well.
  usePreferencesStore.getState().setSpeechVoiceURI(null);
  useReaderStore.setState({
    isFontSizeCustomized: false,
    isPageTransitionCustomized: false,
    pageTransition: READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
  });
  if (options.clearCustomPreset && options.syncCloud === false) {
    const prefStore = usePreferencesStore.getState();
    prefStore.setPreferencesUpdatedAt(null);
    prefStore.setCustomDefaultsUpdatedAt(null);
  }
  return applied;
}

/**
 * Resets only the Focus Reader appearance & layout settings (`theme`, `fontFamily`, `fontSize`,
 * `lineHeight`, `brightness`, `readingMode`, `columnWidth`, `pageTransition`) to either the user's saved preset or factory defaults.
 */
export function resetReaderAppearanceToDefaults(
  mode: 'custom' | 'factory',
  options: { syncCloud?: boolean; syncDelayMs?: number; tier?: 'high' | 'medium' | 'low' } = {}
): ScholarPreferencesSnapshot {
  const { customDefaults } = usePreferencesStore.getState();
  const targetSource =
    mode === 'custom' && customDefaults ? customDefaults : getFactoryPreferences(undefined, options.tier);

  const applied = applyPreferencesSnapshot(
    {
      theme: targetSource.theme,
      fontFamily: targetSource.fontFamily,
      fontSize: targetSource.fontSize,
      lineHeight: targetSource.lineHeight,
      brightness: targetSource.brightness,
      readingMode: targetSource.readingMode,
      columnWidth: targetSource.columnWidth,
      pageLayout: targetSource.pageLayout,
      pageTransition: targetSource.pageTransition,
    },
    {
      syncCloud: options.syncCloud ?? true,
      syncDelayMs: options.syncDelayMs ?? 0,
    }
  );
  if (mode === 'factory') {
    useReaderStore.setState({
      isFontSizeCustomized: false,
      isPageTransitionCustomized: false,
      pageTransition: READER_PAGE_TRANSITION_CONFIG.DEFAULT_TRANSITION,
    });
  }
  return applied;
}

/**
 * Reconciles `profile.preferences` from Supabase against local preference stores using
 * Last-Write-Wins (LWW) timestamps, with non-writing read fallback for pre-migration rows.
 */
export function reconcileCloudPreferencesWithLocal(
  profile: Profile | null | undefined
): void {
  if (!profile) return;

  // Self-heal any un-synced local Navbar theme change where useThemeStore diverged from useReaderStore,
  // while continuing full LWW reconciliation so newer cloud active settings / customDefaults are preserved.
  const globalTheme = useThemeStore.getState().theme;
  const readerTheme = useReaderStore.getState().theme;
  const hadThemeDrift = isValidTheme(globalTheme) && globalTheme !== readerTheme;
  if (hadThemeDrift) {
    useReaderStore.getState().setTheme(globalTheme);
  }

  const prefStore = usePreferencesStore.getState();
  const localUpdatedAt = prefStore.preferencesUpdatedAt;
  const localTime = localUpdatedAt ? new Date(localUpdatedAt).getTime() : 0;
  const localCustomDefaults = prefStore.customDefaults;
  const localCustomUpdatedAt = localUpdatedAt
    ? prefStore.customDefaultsUpdatedAt || (localCustomDefaults ? localUpdatedAt : null)
    : null;
  const localCustomTime = localCustomUpdatedAt ? Date.parse(localCustomUpdatedAt) : 0;
  const safeLocalCustomTime = Number.isFinite(localCustomTime) ? localCustomTime : 0;

  const rawPrefs = profile.preferences;
  const hasStructuredCloudPrefs =
    rawPrefs !== null &&
    typeof rawPrefs === 'object' &&
    !Array.isArray(rawPrefs) &&
    ('active' in rawPrefs || 'customDefaults' in rawPrefs || 'updatedAt' in rawPrefs);

  if (hasStructuredCloudPrefs) {
    const cloudRecord = rawPrefs as Record<string, unknown>;
    const remoteUpdatedAt =
      typeof cloudRecord.updatedAt === 'string'
        ? cloudRecord.updatedAt
        : profile.updated_at;
    const remoteTime = remoteUpdatedAt ? new Date(remoteUpdatedAt).getTime() : 0;
    const remoteCustomUpdatedAt =
      typeof cloudRecord.customDefaultsUpdatedAt === 'string' &&
      Number.isFinite(Date.parse(cloudRecord.customDefaultsUpdatedAt))
        ? cloudRecord.customDefaultsUpdatedAt
        : remoteUpdatedAt;
    const remoteCustomTime = remoteCustomUpdatedAt ? Date.parse(remoteCustomUpdatedAt) : 0;
    const safeRemoteCustomTime = Number.isFinite(remoteCustomTime) ? remoteCustomTime : 0;

    let shouldPushMerged = false;

    if (!localUpdatedAt || remoteTime >= localTime) {
      if (cloudRecord.active && typeof cloudRecord.active === 'object') {
        const activeRecord = cloudRecord.active as Record<string, unknown>;
        const hasExplicitCloudPageTransition = 'pageTransition' in activeRecord;
        const sanitizedActive = sanitizePreferencesSnapshot(
          cloudRecord.active,
          getActivePreferencesSnapshot()
        );
        applyPreferencesSnapshot(
          hadThemeDrift ? { ...sanitizedActive, theme: globalTheme } : sanitizedActive,
          { syncCloud: false }
        );
        if (!hasExplicitCloudPageTransition) {
          useReaderStore.setState({ isPageTransitionCustomized: false });
        }
      }
      if (hadThemeDrift) {
        shouldPushMerged = true;
      } else if (remoteUpdatedAt) {
        usePreferencesStore.getState().setPreferencesUpdatedAt(remoteUpdatedAt);
      }
    } else {
      // Local active preferences were modified more recently (e.g. while offline) -> push to cloud
      shouldPushMerged = true;
    }

    // Reconcile customDefaults independently so saving "My Default" on Device A is never
    // clobbered by casual active typography tweaks on Device B.
    const hasExplicitRemoteCustomTimestamp =
      typeof cloudRecord.customDefaultsUpdatedAt === 'string' &&
      Number.isFinite(Date.parse(cloudRecord.customDefaultsUpdatedAt));
    const hasLocalCustomTimestamp = Boolean(
      localUpdatedAt &&
        prefStore.customDefaultsUpdatedAt &&
        Number.isFinite(Date.parse(prefStore.customDefaultsUpdatedAt))
    );
    const shouldReconcileCustomIndependently =
      hasExplicitRemoteCustomTimestamp || hasLocalCustomTimestamp;

    if ('customDefaults' in cloudRecord) {
      const adoptRemoteCustom = shouldReconcileCustomIndependently
        ? !localUpdatedAt || safeRemoteCustomTime >= safeLocalCustomTime
        : !localUpdatedAt || remoteTime >= localTime;
      if (adoptRemoteCustom) {
        const remoteCustom = cloudRecord.customDefaults
          ? sanitizePreferencesSnapshot(cloudRecord.customDefaults, FACTORY_PREFERENCES)
          : null;
        usePreferencesStore.getState().setCustomDefaults(remoteCustom);
        usePreferencesStore
          .getState()
          .setCustomDefaultsUpdatedAt(remoteCustomUpdatedAt || null);
      } else if (shouldReconcileCustomIndependently) {
        // Local customDefaults preset is newer than remote -> merge & push to cloud
        shouldPushMerged = true;
      }
    }

    if (shouldPushMerged) {
      schedulePreferencesCloudSync(0);
    }
    return;
  }

  // Non-writing read fallback for any pre-migration profile row that still carries legacy keys
  const legacyProfile = profile as unknown as {
    preferred_theme?: unknown;
    font_size?: unknown;
  };
  if (!localUpdatedAt) {
    if (
      !hadThemeDrift &&
      isValidTheme(globalTheme) &&
      globalTheme !== 'light' &&
      (legacyProfile.preferred_theme === undefined || legacyProfile.preferred_theme === 'light')
    ) {
      useReaderStore.getState().setTheme(globalTheme);
      schedulePreferencesCloudSync(0);
      return;
    }
    const partialLegacy: Partial<ScholarPreferencesSnapshot> = {};
    if (!hadThemeDrift && isValidTheme(legacyProfile.preferred_theme)) {
      partialLegacy.theme = legacyProfile.preferred_theme;
    }
    if (typeof legacyProfile.font_size === 'number' && !Number.isNaN(legacyProfile.font_size)) {
      partialLegacy.fontSize = legacyProfile.font_size;
    }
    if (Object.keys(partialLegacy).length > 0) {
      applyPreferencesSnapshot(partialLegacy, { syncCloud: false });
      if (!hadThemeDrift && profile.updated_at) {
        usePreferencesStore.getState().setPreferencesUpdatedAt(profile.updated_at);
      }
    }
    if (hadThemeDrift) {
      schedulePreferencesCloudSync(0);
    }
  } else {
    // Seed structured preferences to cloud for the first time
    schedulePreferencesCloudSync(0);
  }
}
