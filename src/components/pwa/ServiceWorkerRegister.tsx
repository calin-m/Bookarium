'use client';

/**
 * @module src/components/pwa/ServiceWorkerRegister
 * @scope Production client Service Worker registration and loaded-asset precache coordinator for `/sw.js`.
 * @invariant Register `/sw.js` (`scope: '/'`) strictly in browser production environments (`process.env.NODE_ENV === 'production'`), guard against duplicate registrations (`hasRegistered`), and message already-loaded same-origin `/_next/static/` URLs via `CACHE_URLS` (`collectLoadedStaticAssetUrls`) without firing eager chunk imports or redundant `registration.update()` calls.
 * @rationale Relying on natural SW install precaching for `/` and lazy route navigation warming avoids repeat `'/'` SSR triggers and eager multi-route JS chunk downloads on every page load.
 * @adr ADR-020, ADR-073, ADR-091
 */

import { useEffect } from 'react';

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

/**
 * ServiceWorkerRegister
 * Seamlessly registers the Bookarium offline Service Worker in production
 * client environments and forwards already-loaded static JS/CSS chunks
 * cleanly to Cache Storage without triggering redundant route SSR fetches.
 */
export function ServiceWorkerRegister() {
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
            navigator.serviceWorker?.controller;
          const urls = collectLoadedStaticAssetUrls();
          if (targetWorker && typeof targetWorker.postMessage === 'function' && urls.length > 0) {
            targetWorker.postMessage({
              type: 'CACHE_URLS',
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

  return null;
}
