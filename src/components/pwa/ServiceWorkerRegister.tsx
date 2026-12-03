'use client';

/**
 * @module src/components/pwa/ServiceWorkerRegister
 * @scope Production client Service Worker registration and dynamic bundle pre-warmer for `/sw.js`.
 * @invariant Register `/sw.js` (`scope: '/'`) strictly in browser production environments (`process.env.NODE_ENV === 'production'`), guard against duplicate registrations (`hasRegistered`), keep `registration.update()` non-blocking, and message bounded same-origin `/_next/static/` URLs via `CACHE_URLS` (`collectLoadedStaticAssetUrls`).
 * @rationale Warming core routes and dynamic Reader/Account/Preview chunks right after registration prevents offline `ChunkLoadError` failures without polling `/sw.js` in dev or test JSDOM environments.
 * @adr ADR-020, ADR-073
 */

import { useEffect } from 'react';

function collectLoadedStaticAssetUrls(): string[] {
  if (typeof document === 'undefined') return [];
  const urls = new Set<string>(['/', '/account', '/read/1342']);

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
 * client environments, warms initial static JS/CSS chunks, and preloads
 * dynamic Reader/Modal bundles so offline navigation never hits ChunkLoadError.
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
          // Immediately check for updated Service Worker on registration
          if (registration && typeof registration.update === 'function') {
            void registration.update().catch(() => {});
          }

          // Warm dynamic chunks so Reader, Account, and Modals are available offline
          void Promise.allSettled([
            import('@/components/reader/BookReaderClient'),
            import('@/app/account/page'),
            import('@/components/presentation/BookPreviewModal'),
            import('@/components/presentation/DownloadDrawer'),
          ]).then(() => {
            const targetWorker =
              registration?.active ||
              registration?.waiting ||
              registration?.installing ||
              navigator.serviceWorker?.controller;
            if (targetWorker && typeof targetWorker.postMessage === 'function') {
              targetWorker.postMessage({
                type: 'CACHE_URLS',
                urls: collectLoadedStaticAssetUrls(),
              });
            }
          });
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
