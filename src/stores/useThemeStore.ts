/**
 * @module src/stores/useThemeStore
 * @scope Global visual theme state (`light` Day Paper, `sepia` Cozy Coffee, `dark` Obsidian) with zero-flash SSR cookie synchronization (`STORAGE_KEYS.THEME`).
 * @invariant Mirror every local theme transition synchronously to `document.documentElement` classes (`dark` / `sepia`), `<meta name="theme-color">` (`#f9f8f6` light, `#0e1117` dark, `#2b1d16` sepia), and the protocol-aware `bookarium-theme-preference` cookie (with `{ writeCookie: false }` opt-out for cross-tab mirror updates) alongside Zustand `persist` storage.
 * @invariant Resolve client-persisted `dark`/`sepia` overrides inside `initializeTheme` without reverting explicit SSR non-light initializations.
 * @rationale Synchronizing the theme cookie lets `src/app/(app)/layout.tsx` server-render the exact theme class on initial HTML response, guaranteeing 0.00 CLS and zero white-flash on dark/sepia loads.
 * @adr ADR-001, ADR-042, ADR-079
 */

import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { STORAGE_KEYS } from '@/config/site-config';
import {
  getCookieValue,
  resolveClientCookieSecureAttribute,
  safeLocalStorage,
} from '@/lib/safe-storage';

export { getCookieValue };

export type AppTheme = 'light' | 'sepia' | 'dark';

export interface ThemeState {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
  cycleTheme: () => void;
}

export function getClientPersistedTheme(): AppTheme | null {
  const cookieVal = getCookieValue(STORAGE_KEYS.THEME);
  if (cookieVal === 'dark' || cookieVal === 'sepia' || cookieVal === 'light') {
    return cookieVal;
  }
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const localVal = window.localStorage.getItem(STORAGE_KEYS.THEME);
      if (localVal) {
        const parsed = JSON.parse(localVal);
        const t = parsed?.state?.theme;
        if (t === 'dark' || t === 'sepia' || t === 'light') return t;
      }
    } catch {
      // Fallback
    }
  }
  return null;
}

export function resolveInitialTheme(): AppTheme {
  return getClientPersistedTheme() ?? 'light';
}

export function initializeTheme(initialTheme?: AppTheme): void {
  if (!initialTheme || (initialTheme !== 'dark' && initialTheme !== 'sepia' && initialTheme !== 'light')) {
    return;
  }
  const clientPersisted = getClientPersistedTheme();
  const effectiveTheme: AppTheme =
    initialTheme === 'light' && (clientPersisted === 'dark' || clientPersisted === 'sepia')
      ? clientPersisted
      : initialTheme;
  const current = useThemeStore.getState().theme;
  if (current !== effectiveTheme) {
    useThemeStore.setState({ theme: effectiveTheme });
  }
  if (typeof useThemeStore.getInitialState === 'function') {
    const initialState = useThemeStore.getInitialState();
    if (initialState) {
      initialState.theme = effectiveTheme;
    }
  }
  applyThemeToDocument(effectiveTheme);
}

const THEME_META_COLORS: Record<AppTheme, string> = {
  light: '#f9f8f6',
  dark: '#0e1117',
  sepia: '#2b1d16',
};

export function applyThemeToDocument(theme: AppTheme, options?: { writeCookie?: boolean }) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.remove('light', 'dark', 'sepia');
  if (theme === 'dark') {
    root.classList.add('dark');
  } else if (theme === 'sepia') {
    root.classList.add('sepia');
  }
  if (document.head) {
    const dynamicMeta = document.head.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"][data-bookarium-theme-color="true"]'
    );
    const firstMeta = dynamicMeta ?? document.head.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (firstMeta) {
      firstMeta.setAttribute('content', THEME_META_COLORS[theme]);
    } else {
      const meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      meta.setAttribute('data-bookarium-theme-color', 'true');
      meta.setAttribute('content', THEME_META_COLORS[theme]);
      document.head.appendChild(meta);
    }
  }
  if (options?.writeCookie === false) return;
  try {
    document.cookie = `${STORAGE_KEYS.THEME}=${theme}; path=/; max-age=31536000; SameSite=Lax${resolveClientCookieSecureAttribute()}`;
  } catch {
    // Non-blocking in environments without document.cookie
  }
}

let suppressNextRehydrateCookieWrite = false;

/**
 * Rehydrates the persisted theme store during cross-tab `storage` events without rewriting `document.cookie`.
 */
export function rehydrateThemeFromCrossTab(): void {
  suppressNextRehydrateCookieWrite = true;
  try {
    void useThemeStore.persist?.rehydrate?.();
  } catch {
    // Non-blocking in restricted storage environments
  } finally {
    suppressNextRehydrateCookieWrite = false;
  }
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      theme: resolveInitialTheme(),
      setTheme: (theme: AppTheme) => {
        set({ theme });
        if (typeof useThemeStore.getInitialState === 'function') {
          const initialState = useThemeStore.getInitialState();
          if (initialState) {
            initialState.theme = theme;
          }
        }
        applyThemeToDocument(theme);
      },
      cycleTheme: () => {
        const current = get().theme;
        const next: AppTheme =
          current === 'light' ? 'sepia' : current === 'sepia' ? 'dark' : 'light';
        set({ theme: next });
        if (typeof useThemeStore.getInitialState === 'function') {
          const initialState = useThemeStore.getInitialState();
          if (initialState) {
            initialState.theme = next;
          }
        }
        applyThemeToDocument(next);
      },
    }),
    {
      name: STORAGE_KEYS.THEME,
      storage: createJSONStorage(() => safeLocalStorage),
      onRehydrateStorage: () => (state) => {
        if (state?.theme) {
          applyThemeToDocument(state.theme, { writeCookie: !suppressNextRehydrateCookieWrite });
        }
      },
    }
  )
);

