/**
 * @module src/hooks/useCoverPalette
 * @scope Shared client-side React hook (`useCoverPalette`) binding `cover-palette.ts` offscreen `16x16` pixel extraction, synchronous `BoundedLruCache` hits, cached-image `requestAnimationFrame` extraction, restriction/offline/error suppression, and theme-adaptive `--bookmark-cover-{light,dark}-{primary,secondary}` CSS variables across `BookmarkCard`, `BookCard`, and `ShelfBookCoverPreview`.
 * @invariant Normalize cache keys cleanly across `blob:` and same-origin URLs (`${bookId}:blob|url`), always invoke `onImageLoadComplete` synchronously inside `handleCoverImageLoad`, defer already-complete cached `<img>` scans via cancelable `requestAnimationFrame`, and clear emitted palette tokens to `transparent` whenever `imageError`, `isRestricted`, or `isUnavailableOffline` is active.
 * @rationale Centralizing cover-aura extraction state eliminates duplicated `requestAnimationFrame`/LRU plumbing between `BookmarkCard`, `BookCard`, and lazy shelf cover previews while sharing one bounded `200`-entry memory cache across Catalog, Favorites, Bookshelf, Bookmarks, and `BookPreviewModal`.
 * @adr ADR-060, ADR-080
 */

import { useState, useRef, useEffect, useCallback, useMemo, type CSSProperties, type RefObject, type SyntheticEvent } from 'react';
import {
  extractCoverPaletteFromImage,
  getCachedCoverPalette,
  type CoverAuraPalette,
} from '@/lib/cover-palette';

export interface UseCoverPaletteOptions {
  bookId: number;
  activeCoverUrl: string | null;
  imageError: boolean;
  isRestricted: boolean;
  isUnavailableOffline: boolean;
  onImageLoadComplete?: () => void;
}

export interface UseCoverPaletteResult {
  coverImgRef: RefObject<HTMLImageElement | null>;
  resolvedCoverPalette: CoverAuraPalette | null;
  auraCssVars: CSSProperties;
  handleCoverImageLoad: (event: SyntheticEvent<HTMLImageElement>) => void;
}

export function resolveCoverPaletteKey(bookId: number, activeCoverUrl: string | null): string {
  if (!activeCoverUrl) return '';
  return `${bookId}:${activeCoverUrl.startsWith('blob:') ? 'blob' : activeCoverUrl}`;
}

export function useCoverPalette({
  bookId,
  activeCoverUrl,
  imageError,
  isRestricted,
  isUnavailableOffline,
  onImageLoadComplete,
}: UseCoverPaletteOptions): UseCoverPaletteResult {
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const [extractedCoverPalette, setExtractedCoverPalette] = useState<{
    key: string;
    palette: CoverAuraPalette | null;
  }>({ key: '', palette: null });

  const coverPaletteKey = resolveCoverPaletteKey(bookId, activeCoverUrl);
  const cachedCoverPalette = coverPaletteKey
    ? getCachedCoverPalette(coverPaletteKey)
    : undefined;

  useEffect(() => {
    if (!coverPaletteKey || isRestricted || isUnavailableOffline || imageError) {
      return;
    }
    if (getCachedCoverPalette(coverPaletteKey) !== undefined) {
      return;
    }
    const imgEl = coverImgRef.current;
    if (!imgEl || !imgEl.complete || imgEl.naturalWidth <= 0) {
      return;
    }
    const frameId = requestAnimationFrame(() => {
      const palette = extractCoverPaletteFromImage(imgEl, coverPaletteKey);
      setExtractedCoverPalette({ key: coverPaletteKey, palette });
    });
    return () => cancelAnimationFrame(frameId);
  }, [coverPaletteKey, isRestricted, isUnavailableOffline, imageError]);

  const handleCoverImageLoad = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      onImageLoadComplete?.();
      if (coverPaletteKey && !isRestricted && !isUnavailableOffline) {
        const palette = extractCoverPaletteFromImage(event.currentTarget, coverPaletteKey);
        setExtractedCoverPalette({ key: coverPaletteKey, palette });
      }
    },
    [onImageLoadComplete, coverPaletteKey, isRestricted, isUnavailableOffline]
  );

  const resolvedCoverPalette =
    coverPaletteKey && !imageError && !isRestricted && !isUnavailableOffline
      ? cachedCoverPalette !== undefined
        ? cachedCoverPalette
        : extractedCoverPalette.key === coverPaletteKey
          ? extractedCoverPalette.palette
          : null
      : null;

  const auraCssVars = useMemo(
    () =>
      ({
        '--bookmark-cover-light-primary': resolvedCoverPalette?.lightPrimary ?? 'transparent',
        '--bookmark-cover-light-secondary': resolvedCoverPalette?.lightSecondary ?? 'transparent',
        '--bookmark-cover-dark-primary': resolvedCoverPalette?.darkPrimary ?? 'transparent',
        '--bookmark-cover-dark-secondary': resolvedCoverPalette?.darkSecondary ?? 'transparent',
      }) as CSSProperties,
    [resolvedCoverPalette]
  );

  return {
    coverImgRef,
    resolvedCoverPalette,
    auraCssVars,
    handleCoverImageLoad,
  };
}
