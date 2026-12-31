'use client';

/**
 * @module src/components/presentation/AppShellChromeProvider
 * @scope Persistent `(app)` App Shell navigation chrome provider keeping a single `<Navbar />` instance mounted above Next.js route `<Suspense>` / `loading.tsx` boundaries across `/`, `/catalog`, `/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`, `/compendium`, and `/account`.
 * @invariant Never mount `<PersistentAppNavbar />` (which invokes `useRouter()` and `useQueryClient()`) unless `isPrimaryShellPath(pathname)` is `true` (returning `null` when `chromeState.hidden` is `true`), (keeping non-shell routes like `/read/[id]` and router-less `layout.test.tsx` renders safe), apply `0 ms` optimistic underline gliding via `optimisticView` automatically cleared once `pathname` changes (zero `setState`-in-`useEffect` cascades), preserve clean `<Link href="/compendium">` URLs by carrying directional slide intent through `pendingDirectionRef`, remember the latest Catalog filter query URL (`lastCatalogUrlRef`) when returning from `/compendium` or `/account`, pre-warm `['catalog-taxonomies']` on Compendium hover/focus when online, and degrade gracefully to `hasPersistentShell: false` outside `<AppShellChromeProvider>` so standalone page unit tests keep rendering their fallback `<Navbar />`.
 * @rationale Keeping one `<Navbar />` mounted across separate App Router segments (`/` vs. `/compendium` vs. `/account`) gives every view smooth underline gliding, zero full-screen splash flicker, directional transitions, and full SEO/SSR independence for `/compendium`.
 * @adr ADR-005, ADR-008, ADR-022, ADR-080, ADR-090, ADR-092, ADR-093
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Navbar } from '@/components/presentation/Navbar';
import { ROUTES } from '@/config/routes';
import { HEADER_VIEW_ORDER, type NavViewId, type ViewId } from '@/config/views.config';
import { prefetchCatalogTaxonomies } from '@/hooks/queries/useCatalogTaxonomies';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';

export type ShellSwipeDirection = 'forward' | 'backward' | null;

export interface AppShellChromeConfig {
  activeView?: ViewId;
  isVisible?: boolean;
  hasShadow?: boolean;
  hidden?: boolean;
  onViewChange?: (view: NavViewId) => void;
  onBrandReset?: () => void;
  onCompendiumSameTabReset?: () => void;
}

export interface AppShellChromeContextValue {
  hasPersistentShell: boolean;
  setPendingNavigationDirection: (direction: ShellSwipeDirection) => void;
  consumePendingNavigationDirection: () => ShellSwipeDirection;
  setLastCatalogUrl: (url: string | null) => void;
  getLastCatalogUrl: () => string | null;
  registerChromeConfig: (config: AppShellChromeConfig) => void;
  clearChromeConfig: () => void;
}

const PRIMARY_SHELL_PATHS = new Set<string>([
  '/',
  '/catalog',
  '/bookshelf',
  '/favorites',
  '/notebook',
  '/bookmarks',
  '/compendium',
  '/account',
]);

function normalizeShellPath(pathname: string | null | undefined): string {
  if (!pathname || typeof pathname !== 'string') return '';
  const stripped = pathname.split('?')[0].split('#')[0].trim().replace(/\/+$/, '').toLowerCase();
  return stripped || '/';
}

export function isPrimaryShellPath(pathname: string | null | undefined): boolean {
  if (!pathname || typeof pathname !== 'string') return false;
  return PRIMARY_SHELL_PATHS.has(normalizeShellPath(pathname));
}

export function resolveViewFromPathname(pathname: string | null | undefined): ViewId {
  const normalized = normalizeShellPath(pathname);
  switch (normalized) {
    case '/bookshelf':
    case '/favorites':
      return 'bookshelf';
    case '/notebook':
      return 'notebook';
    case '/bookmarks':
      return 'bookmarks';
    case '/compendium':
      return 'compendium';
    case '/account':
      return 'account';
    default:
      return 'catalog';
  }
}

export function resolveHeaderSlideDirection(
  fromView: ViewId,
  toView: ViewId
): ShellSwipeDirection {
  if (toView === 'catalog' || fromView === toView) return null;
  const fromIdx = HEADER_VIEW_ORDER.indexOf(fromView);
  const toIdx = HEADER_VIEW_ORDER.indexOf(toView);
  if (fromIdx === -1 || toIdx === -1) return null;
  return toIdx > fromIdx ? 'forward' : 'backward';
}

const DEFAULT_CONTEXT_VALUE: AppShellChromeContextValue = {
  hasPersistentShell: false,
  setPendingNavigationDirection: () => {},
  consumePendingNavigationDirection: () => null,
  setLastCatalogUrl: () => {},
  getLastCatalogUrl: () => null,
  registerChromeConfig: () => {},
  clearChromeConfig: () => {},
};

const AppShellChromeContext = createContext<AppShellChromeContextValue>(DEFAULT_CONTEXT_VALUE);

interface OptimisticViewState {
  target: ViewId;
  fromPath: string;
}

interface PersistentAppNavbarProps {
  pathname: string;
  chromeState: AppShellChromeConfig;
  optimisticView: OptimisticViewState | null;
  setOptimisticView: React.Dispatch<React.SetStateAction<OptimisticViewState | null>>;
  setPendingNavigationDirection: (direction: ShellSwipeDirection) => void;
  getLastCatalogUrl: () => string | null;
  setLastCatalogUrl: (url: string | null) => void;
}

const PersistentAppNavbar: React.FC<PersistentAppNavbarProps> = ({
  pathname,
  chromeState,
  optimisticView,
  setOptimisticView,
  setPendingNavigationDirection,
  getLastCatalogUrl,
  setLastCatalogUrl,
}) => {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { isOffline } = useNetworkStatus();
  const normalizedPath = normalizeShellPath(pathname);

  const routeActiveView = chromeState.activeView ?? resolveViewFromPathname(pathname);
  const effectiveActiveView =
    optimisticView && optimisticView.fromPath === normalizedPath
      ? optimisticView.target
      : routeActiveView;

  const isOnHomeShell =
    normalizedPath === '/' ||
    normalizedPath === '/catalog' ||
    normalizedPath === '/bookshelf' ||
    normalizedPath === '/favorites' ||
    normalizedPath === '/notebook' ||
    normalizedPath === '/bookmarks';

  const handleViewChange = useCallback(
    (view: NavViewId) => {
      if (isOnHomeShell && chromeState.onViewChange) {
        setOptimisticView(null);
        chromeState.onViewChange(view);
        return;
      }

      const direction = resolveHeaderSlideDirection(routeActiveView, view);
      setPendingNavigationDirection(direction);
      setOptimisticView({ target: view, fromPath: normalizedPath });
      const targetUrl =
        view === 'catalog' ? getLastCatalogUrl() || ROUTES.HOME : ROUTES.VIEW(view);
      router.push(targetUrl);
    },
    [
      isOnHomeShell,
      chromeState,
      routeActiveView,
      normalizedPath,
      setPendingNavigationDirection,
      setOptimisticView,
      getLastCatalogUrl,
      router,
    ]
  );

  const handleBrandReset = useCallback(() => {
    setLastCatalogUrl(null);
    chromeState.onBrandReset?.();
  }, [chromeState, setLastCatalogUrl]);

  const handleCompendiumClick = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (normalizedPath === '/compendium') {
        e.preventDefault();
        chromeState.onCompendiumSameTabReset?.();
        return;
      }
      const direction = resolveHeaderSlideDirection(routeActiveView, 'compendium');
      setPendingNavigationDirection(direction);
      setOptimisticView({ target: 'compendium', fromPath: normalizedPath });
    },
    [
      normalizedPath,
      chromeState,
      routeActiveView,
      setPendingNavigationDirection,
      setOptimisticView,
    ]
  );

  const handleAccountNavigate = useCallback(() => {
    if (normalizedPath === '/account') return;
    const direction = resolveHeaderSlideDirection(routeActiveView, 'account');
    setPendingNavigationDirection(direction);
    setOptimisticView({ target: 'account', fromPath: normalizedPath });
  }, [normalizedPath, routeActiveView, setPendingNavigationDirection, setOptimisticView]);

  const handlePrefetchCompendium = useCallback(() => {
    if (isOffline) return;
    void prefetchCatalogTaxonomies(queryClient);
  }, [isOffline, queryClient]);

  if (chromeState.hidden) {
    return null;
  }

  return (
    <Navbar
      activeView={effectiveActiveView}
      isVisible={chromeState.isVisible ?? true}
      hasShadow={chromeState.hasShadow ?? true}
      onViewChange={handleViewChange}
      onBrandReset={handleBrandReset}
      onCompendiumClick={handleCompendiumClick}
      onAccountNavigate={handleAccountNavigate}
      onPrefetchCompendium={handlePrefetchCompendium}
    />
  );
};

export interface AppShellChromeProviderProps {
  children: React.ReactNode;
}

export const AppShellChromeProvider: React.FC<AppShellChromeProviderProps> = ({ children }) => {
  const pathname = usePathname();
  const normalizedPath = normalizeShellPath(pathname);
  const [prevNormalizedPath, setPrevNormalizedPath] = useState(normalizedPath);
  const [chromeState, setChromeState] = useState<AppShellChromeConfig>({});
  const [optimisticView, setOptimisticView] = useState<OptimisticViewState | null>(null);

  if (prevNormalizedPath !== normalizedPath) {
    setPrevNormalizedPath(normalizedPath);
    if (optimisticView !== null) {
      setOptimisticView(null);
    }
  }
  const pendingDirectionRef = useRef<ShellSwipeDirection>(null);
  const lastCatalogUrlRef = useRef<string | null>(null);
  const callbacksRef = useRef<{
    onViewChange?: (view: NavViewId) => void;
    onBrandReset?: () => void;
    onCompendiumSameTabReset?: () => void;
  }>({});

  const setPendingNavigationDirection = useCallback((direction: ShellSwipeDirection) => {
    pendingDirectionRef.current = direction;
  }, []);

  const consumePendingNavigationDirection = useCallback((): ShellSwipeDirection => {
    const dir = pendingDirectionRef.current;
    pendingDirectionRef.current = null;
    return dir;
  }, []);

  const setLastCatalogUrl = useCallback((url: string | null) => {
    lastCatalogUrlRef.current = url && url.startsWith('/?') ? url : null;
  }, []);

  const getLastCatalogUrl = useCallback(() => lastCatalogUrlRef.current, []);

  const stableOnViewChange = useCallback((view: NavViewId) => {
    callbacksRef.current.onViewChange?.(view);
  }, []);

  const stableOnBrandReset = useCallback(() => {
    callbacksRef.current.onBrandReset?.();
  }, []);

  const stableOnCompendiumSameTabReset = useCallback(() => {
    callbacksRef.current.onCompendiumSameTabReset?.();
  }, []);

  const registerChromeConfig = useCallback((config: AppShellChromeConfig) => {
    callbacksRef.current = {
      onViewChange: config.onViewChange,
      onBrandReset: config.onBrandReset,
      onCompendiumSameTabReset: config.onCompendiumSameTabReset,
    };
    setChromeState((prev) => {
      if (
        prev.activeView === config.activeView &&
        prev.isVisible === config.isVisible &&
        prev.hasShadow === config.hasShadow &&
        prev.hidden === config.hidden
      ) {
        return prev;
      }
      return {
        activeView: config.activeView,
        isVisible: config.isVisible,
        hasShadow: config.hasShadow,
        hidden: config.hidden,
      };
    });
  }, []);

  const clearChromeConfig = useCallback(() => {
    callbacksRef.current = {};
    setChromeState({});
  }, []);

  const resolvedChromeState = useMemo<AppShellChromeConfig>(
    () => ({
      ...chromeState,
      onViewChange: stableOnViewChange,
      onBrandReset: stableOnBrandReset,
      onCompendiumSameTabReset: stableOnCompendiumSameTabReset,
    }),
    [chromeState, stableOnViewChange, stableOnBrandReset, stableOnCompendiumSameTabReset]
  );

  const contextValue = useMemo<AppShellChromeContextValue>(
    () => ({
      hasPersistentShell: true,
      setPendingNavigationDirection,
      consumePendingNavigationDirection,
      setLastCatalogUrl,
      getLastCatalogUrl,
      registerChromeConfig,
      clearChromeConfig,
    }),
    [
      setPendingNavigationDirection,
      consumePendingNavigationDirection,
      setLastCatalogUrl,
      getLastCatalogUrl,
      registerChromeConfig,
      clearChromeConfig,
    ]
  );

  const showPersistentNavbar = isPrimaryShellPath(pathname);

  return (
    <AppShellChromeContext.Provider value={contextValue}>
      {showPersistentNavbar && pathname ? (
        <PersistentAppNavbar
          pathname={pathname}
          chromeState={resolvedChromeState}
          optimisticView={optimisticView}
          setOptimisticView={setOptimisticView}
          setPendingNavigationDirection={setPendingNavigationDirection}
          getLastCatalogUrl={getLastCatalogUrl}
          setLastCatalogUrl={setLastCatalogUrl}
        />
      ) : null}
      {children}
    </AppShellChromeContext.Provider>
  );
};

export function useAppShellChrome(): AppShellChromeContextValue {
  return useContext(AppShellChromeContext);
}

export function useRegisterAppShellChrome(config: AppShellChromeConfig): void {
  const { hasPersistentShell, registerChromeConfig, clearChromeConfig } = useAppShellChrome();
  const latestConfigRef = useRef(config);

  useEffect(() => {
    latestConfigRef.current = config;
  });

  useEffect(() => {
    if (!hasPersistentShell) return;
    registerChromeConfig({
      activeView: config.activeView,
      isVisible: config.isVisible,
      hasShadow: config.hasShadow,
      hidden: config.hidden,
      onViewChange: (view) => latestConfigRef.current.onViewChange?.(view),
      onBrandReset: () => latestConfigRef.current.onBrandReset?.(),
      onCompendiumSameTabReset: () => latestConfigRef.current.onCompendiumSameTabReset?.(),
    });
  }, [
    hasPersistentShell,
    registerChromeConfig,
    config.activeView,
    config.isVisible,
    config.hasShadow,
    config.hidden,
  ]);

  useEffect(() => {
    if (!hasPersistentShell) return;
    return () => {
      clearChromeConfig();
    };
  }, [hasPersistentShell, clearChromeConfig]);
}
