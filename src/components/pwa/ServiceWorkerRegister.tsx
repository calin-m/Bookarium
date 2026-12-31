'use client';

/**
 * @module src/components/pwa/ServiceWorkerRegister
 * @scope Production client Service Worker registration and loaded-asset precache coordinator for `/sw.js`.
 * @invariant Register `/sw.js` (`scope: '/'`) strictly in browser production environments (`process.env.NODE_ENV === 'production'`), guard against duplicate registrations (`hasRegistered`), and lazily message already-loaded same-origin `/_next/static/` URLs plus the active route shell (`'/compendium'`, `'/account'`, or `/read/<id>`, never eagerly adding unvisited route shells on `'/'`) deduplicated once per route category per session via `CACHE_URLS` (`collectLoadedStaticAssetUrls`, including `pathname` for build-skew detection) without firing eager chunk imports or redundant `registration.update()` calls; export `resetWarmedRouteShells()` so sign-out/device wipes allow re-warming deleted offline shells in the same session.
 * @rationale Relying on natural SW install precaching for `'/'` and lazy per-category visited route shell warming protects offline reading, Compendium, and Account hubs while avoiding repeat `'/'` SSR triggers and eager multi-route JS chunk downloads.
 * @adr ADR-020, ADR-073, ADR-091, ADR-093
 */

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const warmedShellCategories = new Set<string>();

/**
 * Clears session-scoped visited route shell warming state on sign-out, device wipe, or unit tests.
 */
export function resetWarmedRouteShells(): void {
  warmedShellCategories.clear();
}

function getWarmableShellCategory(pathname: string | null): { category: string; path: string } | null {
  if (!pathname) return null;
  if (pathname === '/compendium') return { category: 'compendium', path: '/compendium' };
  if (pathname === '/account') return { category: 'account', path: '/account' };
  if (/^\/read\/\d+$/.test(pathname)) return { category: 'read', path: pathname };
  return null;
}

function collectLoadedStaticAssetUrls(): string[] {
  if (typeof document === 'undefined') return [];
  const urls = new Set<string>();

  const scripts = document.querySelectorAll<HTMLScriptElement>('script[src]');
  scripts.forEach((script) => {
    if (script.src && script.src.includes('/_next/static/')) {
      urls.add(script.src);
    }
  });

  const styles = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]');
  styles.forEach((link) => {
    if (link.href && link.href.includes('/_next/static/')) {
      urls.add(link.href);
    }
  });

  return Array.from(urls);
}

function buildPrecacheUrlsForRoute(pathname: string | null): string[] {
  const urls = collectLoadedStaticAssetUrls();
  const warmable = getWarmableShellCategory(pathname);
  if (warmable && !warmedShellCategories.has(warmable.category)) {
    warmedShellCategories.add(warmable.category);
    urls.push(warmable.path);
  }
  return urls;
}

/**
 * ServiceWorkerRegister
 * Seamlessly registers the Bookarium offline Service Worker in production
 * client environments and forwards already-loaded static JS/CSS chunks plus
 * lazily visited offline route shells cleanly to Cache Storage.
 */
export function ServiceWorkerRegister() {
  const pathname = usePathname();
  const activeWorkerRef = useRef<ServiceWorker | null>(null);
  const latestPathnameRef = useRef<string | null>(pathname ?? null);

  useEffect(() => {
    latestPathnameRef.current = pathname ?? null;
  }, [pathname]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }

    let hasRegistered = false;

    const registerSw = () => {
      if (hasRegistered) return;
      hasRegistered = true;

      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          const targetWorker =
            registration?.active ||
            registration?.waiting ||
            registration?.installing ||
            navigator.serviceWorker?.controller ||
            null;
          activeWorkerRef.current = targetWorker;
          const activePath =
            latestPathnameRef.current || window.location.pathname || '/';
          const urls = buildPrecacheUrlsForRoute(activePath);
          if (targetWorker && typeof targetWorker.postMessage === 'function' && urls.length > 0) {
            targetWorker.postMessage({
              type: 'CACHE_URLS',
              pathname: activePath,
              urls,
            });
          }
        })
        .catch(() => {
          // Non-blocking fallback if Service Worker registration fails
        });
    };

    if (typeof document !== 'undefined' && document.readyState === 'complete') {
      registerSw();
    } else {
      window.addEventListener('load', registerSw);
    }

    return () => {
      window.removeEventListener('load', registerSw);
    };
  }, []);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      process.env.NODE_ENV !== 'production'
    ) {
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return;
    }
    const targetWorker = activeWorkerRef.current || navigator.serviceWorker?.controller || null;
    if (!targetWorker || typeof targetWorker.postMessage !== 'function') {
      return;
    }
    const warmable = getWarmableShellCategory(pathname);
    if (!warmable || warmedShellCategories.has(warmable.category)) {
      return;
    }
    warmedShellCategories.add(warmable.category);
    const urls = [...collectLoadedStaticAssetUrls(), warmable.path];
    targetWorker.postMessage({
      type: 'CACHE_URLS',
      pathname: warmable.path,
      urls,
    });
  }, [pathname]);

  return null;
}
