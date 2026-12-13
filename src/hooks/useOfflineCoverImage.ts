/**
 * @module src/hooks/useOfflineCoverImage
 * @scope Local-first book cover image resolution (`coverObjectUrlCache` -> IndexedDB `offline_books`/`cover_cache` -> same-origin `/api/books/content?type=cover`) and background cache warming.
 * @invariant Preserve SSR/client hydration parity via `useSyncExternalStore` (`isHydrated`) and `ssrInitialSourceKey` so SSR HTML and initial hydration render matching cover markup without post-hydration skeleton flicker while still checking IndexedDB (`getOfflineBookCover`) in the background and pre-checking IndexedDB (`coverObjectUrlCache` -> `getOfflineBookCover`) before network cover fetches on client-mounted cards; delegate cover URL resolution to `resolveBookCoverUrl` so both Project Gutenberg / mirror URLs (`GUTENBERG_COVER_HOSTS`) and empty/`null` inputs (`bookId > 0`) map strictly to same-origin `/api/books/content?id=<bookId>&type=cover` without client-side mirror hotlinking.
 * @invariant Trigger `warmCoverCache` on successful online `handleImageLoad` (`!blob:`), self-heal failed/revoked `blob:` cover URLs via `getOfflineBookCover(bookId)` or non-blob `buildR2CoverUrl(bookId)` fallback before collapsing to `imageError: true`, and revoke only `isOwned` fallback `blob:` URLs via `URL.revokeObjectURL` on unmount while leaving shared pooled `getOrCreateMemoryCoverUrl` URLs intact.
 * @rationale Routing all online cover reads through the same-origin R2-backed endpoint eliminates external Gutenberg `<img>` hotlinking, fixes empty `cover_url: null` synced `BookmarkCard` gaps, tightens CSP `img-src` to `'self' data: blob:`, and makes missing R2 covers visibly fall back to typographic card artwork.
 * @adr ADR-070, ADR-080, ADR-082, ADR-087
 */

import { useState, useEffect, useCallback, useMemo, useSyncExternalStore } from 'react';
import { buildR2CoverUrl, resolveBookCoverUrl } from '@/lib/utils';
import {
  getOfflineBookCover,
  getMemoryCachedCoverUrl,
  getOrCreateMemoryCoverUrl,
  warmCoverCache,
} from '@/lib/offline-storage';

export { resolveBookCoverUrl };

const subscribeHydration = () => () => {};
const getClientHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

export interface OfflineCoverImageState {
  imageError: boolean;
  offlineCoverUrl: string | null;
  activeCoverUrl: string | null;
  isCheckingLocalCache: boolean;
  handleImageError: () => Promise<void>;
  handleImageLoad: () => void;
}

/**
 * Shared hook coordinating local cover cache hydration (`coverObjectUrlCache` -> IndexedDB
 * `offline_books`/`cover_cache`), same-origin R2-backed cover routing (`/api/books/content?type=cover`),
 * background cache warming on successful online loads, direct fallback-cover signaling on error,
 * and owned `URL.revokeObjectURL` cleanup on unmount. Used by `BookCard` and `BookmarkCard`.
 */
export function useOfflineCoverImage(
  bookId: number,
  isOffline?: boolean,
  primaryCoverUrl?: string | null
): OfflineCoverImageState {
  const sourceKey = `${bookId}:${primaryCoverUrl ?? ''}`;
  const resolvedRemoteUrl = useMemo(
    () => resolveBookCoverUrl(bookId, primaryCoverUrl),
    [bookId, primaryCoverUrl]
  );

  const isHydrated = useSyncExternalStore(
    subscribeHydration,
    getClientHydratedSnapshot,
    getServerHydratedSnapshot
  );
  const [ssrInitialSourceKey] = useState<string | null>(() => (isHydrated ? null : sourceKey));

  const canCheckIndexedDb =
    isHydrated &&
    typeof window !== 'undefined' &&
    typeof (window as { indexedDB?: unknown }).indexedDB !== 'undefined';
  const memoryCachedUrl =
    isHydrated && typeof getMemoryCachedCoverUrl === 'function'
      ? getMemoryCachedCoverUrl(bookId)
      : null;
  const isBlobPrimaryUrl = Boolean(primaryCoverUrl && primaryCoverUrl.trim().startsWith('blob:'));

  const [errorState, setErrorState] = useState<{
    key: string;
    error: boolean;
  }>({ key: sourceKey, error: false });
  const [offlineState, setOfflineState] = useState<{
    bookId: number;
    url: string;
    isOwned: boolean;
  } | null>(null);
  const [localLookupState, setLocalLookupState] = useState<{
    key: string;
    url: string | null;
    isOwned: boolean;
  }>({ key: '', url: null, isOwned: false });
  const [offlineLookupTriedKey, setOfflineLookupTriedKey] = useState<string | null>(null);
  const [blobRecoveryTriedKey, setBlobRecoveryTriedKey] = useState<string | null>(null);
  const [forceRemoteFallbackKey, setForceRemoteFallbackKey] = useState<string | null>(null);
  const isRemoteFallbackForced = forceRemoteFallbackKey === sourceKey;

  useEffect(() => {
    if (
      !canCheckIndexedDb ||
      memoryCachedUrl ||
      isBlobPrimaryUrl ||
      localLookupState.key === sourceKey ||
      typeof getOfflineBookCover !== 'function'
    ) {
      return;
    }

    let cancelled = false;

    void Promise.resolve(getOfflineBookCover(bookId))
      .then((blob) => {
        if (cancelled) return;
        if (
          blob &&
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
        ) {
          const sharedUrl =
            typeof getOrCreateMemoryCoverUrl === 'function'
              ? getOrCreateMemoryCoverUrl(bookId, blob)
              : null;
          if (sharedUrl) {
            setLocalLookupState({ key: sourceKey, url: sharedUrl, isOwned: false });
            return;
          }
          const ownedUrl = URL.createObjectURL(blob);
          setLocalLookupState({ key: sourceKey, url: ownedUrl, isOwned: true });
          return;
        }
        setLocalLookupState({ key: sourceKey, url: null, isOwned: false });
      })
      .catch(() => {
        if (!cancelled) {
          setLocalLookupState({ key: sourceKey, url: null, isOwned: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bookId, canCheckIndexedDb, memoryCachedUrl, isBlobPrimaryUrl, localLookupState.key, sourceKey]);

  const imageError = errorState.key === sourceKey ? errorState.error : false;
  const matchedLocalUrl =
    localLookupState.key === sourceKey ? localLookupState.url : null;
  const offlineCoverUrl = isRemoteFallbackForced
    ? null
    : (offlineState && offlineState.bookId === bookId ? offlineState.url : null) ||
      memoryCachedUrl ||
      matchedLocalUrl;

  const isCheckingLocalCache =
    !isRemoteFallbackForced &&
    !offlineCoverUrl &&
    !isBlobPrimaryUrl &&
    canCheckIndexedDb &&
    sourceKey !== ssrInitialSourceKey &&
    localLookupState.key !== sourceKey;

  const onlineCoverUrl = isCheckingLocalCache
    ? null
    : isRemoteFallbackForced
      ? buildR2CoverUrl(bookId)
      : resolvedRemoteUrl;
  const activeCoverUrl = offlineCoverUrl || onlineCoverUrl;

  useEffect(() => {
    const ownedOfflineUrl =
      offlineState && offlineState.bookId === bookId && offlineState.isOwned
        ? offlineState.url
        : null;
    const ownedLocalUrl =
      localLookupState.key === sourceKey && localLookupState.isOwned
        ? localLookupState.url
        : null;

    return () => {
      if (ownedOfflineUrl && ownedOfflineUrl.startsWith('blob:')) {
        URL.revokeObjectURL(ownedOfflineUrl);
      }
      if (ownedLocalUrl && ownedLocalUrl !== ownedOfflineUrl && ownedLocalUrl.startsWith('blob:')) {
        URL.revokeObjectURL(ownedLocalUrl);
      }
    };
  }, [bookId, offlineState, localLookupState, sourceKey]);

  const handleImageLoad = useCallback(() => {
    if (
      activeCoverUrl &&
      !activeCoverUrl.startsWith('blob:') &&
      typeof warmCoverCache === 'function'
    ) {
      warmCoverCache(bookId);
    }
  }, [activeCoverUrl, bookId]);

  const handleImageError = useCallback(async () => {
    const isBlobActive = Boolean(activeCoverUrl && activeCoverUrl.startsWith('blob:'));
    if (isBlobActive && blobRecoveryTriedKey !== sourceKey) {
      setBlobRecoveryTriedKey(sourceKey);
      if (typeof getOfflineBookCover === 'function') {
        try {
          const blob = await getOfflineBookCover(bookId);
          if (
            blob &&
            typeof URL !== 'undefined' &&
            typeof URL.createObjectURL === 'function'
          ) {
            const blobUrl = URL.createObjectURL(blob);
            setOfflineState({ bookId, url: blobUrl, isOwned: true });
            return;
          }
        } catch {
          // Non-blocking fallback to same-origin R2 cover when online
        }
      }
    }

    if (isBlobActive && !isOffline) {
      const remoteFallback = buildR2CoverUrl(bookId);
      if (remoteFallback && remoteFallback !== activeCoverUrl) {
        setForceRemoteFallbackKey(sourceKey);
        return;
      }
    }

    if (
      !offlineCoverUrl &&
      isOffline &&
      offlineLookupTriedKey !== sourceKey &&
      typeof getOfflineBookCover === 'function'
    ) {
      setOfflineLookupTriedKey(sourceKey);
      try {
        const blob = await getOfflineBookCover(bookId);
        if (
          blob &&
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function'
        ) {
          const blobUrl = URL.createObjectURL(blob);
          setOfflineState({ bookId, url: blobUrl, isOwned: true });
          return;
        }
      } catch {
        // Non-blocking fallback to typographic placeholder cover
      }
    }

    setErrorState({
      key: sourceKey,
      error: true,
    });
  }, [
    activeCoverUrl,
    blobRecoveryTriedKey,
    bookId,
    isOffline,
    offlineCoverUrl,
    offlineLookupTriedKey,
    sourceKey,
  ]);

  return {
    imageError,
    offlineCoverUrl,
    activeCoverUrl,
    isCheckingLocalCache,
    handleImageError,
    handleImageLoad,
  };
}
