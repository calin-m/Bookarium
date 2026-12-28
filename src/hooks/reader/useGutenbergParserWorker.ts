'use client';

/**
 * @module src/hooks/reader/useGutenbergParserWorker
 * @scope Reader AST segmentation and pagination hook offloading `gutenberg.worker.ts` parsing off the main thread with two-stage memoized synchronous fallback.
 * @invariant Dispatch `{ id, bookIdentity, contentText?, fontSize }` payloads to `gutenberg.worker.ts` (omitting `contentText` on subsequent `fontSize` ticks once the persistent worker confirms caching `bookIdentity`), retain stale same-book pagination with `isProcessing: true` while re-paginating so font-size sliders never flash empty sections, derive `rawChapters` locally from `chaptersWithPagination` to eliminate duplicate structured cloning, discard stale out-of-order responses whose `id` mismatches the latest request, terminate workers cleanly on unmount, and fall back synchronously via two decoupled `useMemo` stages (`syncRawChapters` keyed on `[contentText, workerFailed]` feeding `calculateVolumePageSpread` keyed on `[syncRawChapters, fontSize]`).
 * @rationale Request-ID gating, `bookIdentity`-keyed worker caching, and stale same-book retention eliminate multi-MB cloning churn and blank-page flicker across rapid font-size adjustments while preserving safe synchronous degradation in restricted/jsdom environments.
 * @adr ADR-014, ADR-017, ADR-086
 */

import { useState, useEffect, useRef, useMemo } from 'react';
import {
  parseGutenbergChapters,
  calculateVolumePageSpread,
  type ChapterSection,
} from '@/lib/gutenberg-parser';

export interface UseGutenbergParserWorkerReturn {
  rawChapters: ChapterSection[];
  chaptersWithPagination: ChapterSection[];
  totalVolumePages: number;
  isProcessing: boolean;
}

export function createGutenbergWorker(): Worker | null {
  if (typeof window === 'undefined' || typeof window.Worker === 'undefined') {
    return null;
  }
  try {
    return new window.Worker(new URL('../../workers/gutenberg.worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    return null;
  }
}

function deriveRawChaptersFromPaginated(chapters: ChapterSection[]): ChapterSection[] {
  return chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    displayTitle: ch.displayTitle,
    content: ch.content,
    startPageNumber: ch.startPageNumber,
    pageCount: ch.pageCount,
  }));
}

/**
 * Offloads heavy chapter segmentation and pagination calculations to a background Web Worker.
 * Automatically and seamlessly degrades to synchronous execution during SSR or in test environments.
 */
export function useGutenbergParserWorker(
  contentText: string | undefined | null,
  fontSize: number,
  workerFactory: () => Worker | null = createGutenbergWorker
): UseGutenbergParserWorkerReturn {
  // Derive stable book content identity (head + tail slices avoid identical PG header collisions)
  const bookIdentity = useMemo(() => {
    if (!contentText) return '';
    return contentText.length <= 128
      ? `${contentText.length}-${contentText}`
      : `${contentText.length}-${contentText.slice(0, 64)}-${contentText.slice(-64)}`;
  }, [contentText]);

  // Derive stable pagination request hash including font size
  const currentContentHash = useMemo(() => {
    if (!contentText) return '';
    return `${bookIdentity}-${fontSize}`;
  }, [bookIdentity, contentText, fontSize]);

  const [workerResult, setWorkerResult] = useState<{
    bookIdentity: string;
    bookHash: string;
    rawChapters: ChapterSection[];
    chaptersWithPagination: ChapterSection[];
    totalVolumePages: number;
  } | null>(null);

  const [workerFailed, setWorkerFailed] = useState(() => {
    if (typeof window === 'undefined') return true;
    return typeof window.Worker === 'undefined';
  });
  const workerRef = useRef<Worker | null>(null);
  const prevBookIdentityRef = useRef<string>('');
  const confirmedWorkerBookIdentityRef = useRef<string>('');

  // Lazy synchronous fallback for SSR, test environments, or when worker fails.
  // Memoize chapter parsing separately from pagination so fontSize ticks skip full re-segmentation.
  const syncRawChapters = useMemo(() => {
    const isUnsupported = typeof window === 'undefined' || typeof window.Worker === 'undefined';
    if (!isUnsupported && !workerFailed) {
      return null;
    }
    if (!contentText) {
      return null;
    }
    return parseGutenbergChapters(contentText);
  }, [contentText, workerFailed]);

  const syncFallback = useMemo(() => {
    if (!syncRawChapters) {
      return { rawChapters: [], chaptersWithPagination: [], totalVolumePages: 0 };
    }
    const spread = calculateVolumePageSpread(syncRawChapters, fontSize);
    return {
      rawChapters: syncRawChapters,
      chaptersWithPagination: spread.chaptersWithPagination,
      totalVolumePages: spread.totalVolumePages,
    };
  }, [syncRawChapters, fontSize]);

  useEffect(() => {
    if (!contentText || !currentContentHash) {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      confirmedWorkerBookIdentityRef.current = '';
      return;
    }

    // Terminate and respawn only if the book content text changed
    const bookChanged = prevBookIdentityRef.current !== bookIdentity;
    prevBookIdentityRef.current = bookIdentity;

    if (bookChanged && workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
      confirmedWorkerBookIdentityRef.current = '';
    }

    let worker = workerRef.current;
    if (!worker) {
      if (
        workerFactory === createGutenbergWorker &&
        (typeof window === 'undefined' || typeof window.Worker === 'undefined')
      ) {
        return;
      }
      worker = workerFactory();
      if (!worker) {
        confirmedWorkerBookIdentityRef.current = '';
        queueMicrotask(() => {
          setWorkerFailed((prev) => (prev ? prev : true));
        });
        return;
      }
      workerRef.current = worker;
      confirmedWorkerBookIdentityRef.current = '';
    }

    let isSubscribed = true;
    const requestId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random()}`;

    worker.onmessage = (event: MessageEvent) => {
      if (!isSubscribed) return;
      const data = event.data;
      if (data && data.id === requestId) {
        if (data.error) {
          confirmedWorkerBookIdentityRef.current = '';
          setWorkerFailed(true);
          return;
        }
        const chaptersWithPagination: ChapterSection[] = Array.isArray(data.chaptersWithPagination)
          ? data.chaptersWithPagination
          : [];
        const rawChapters: ChapterSection[] = Array.isArray(data.rawChapters)
          ? data.rawChapters
          : deriveRawChaptersFromPaginated(chaptersWithPagination);
        confirmedWorkerBookIdentityRef.current = bookIdentity;
        setWorkerResult({
          bookIdentity,
          bookHash: currentContentHash,
          rawChapters,
          chaptersWithPagination,
          totalVolumePages: data.totalVolumePages,
        });
        setWorkerFailed(false);
      }
    };

    worker.onerror = () => {
      if (isSubscribed) {
        confirmedWorkerBookIdentityRef.current = '';
        setWorkerFailed(true);
      }
    };

    try {
      const hasConfirmedCache = confirmedWorkerBookIdentityRef.current === bookIdentity;
      worker.postMessage({
        id: requestId,
        bookIdentity,
        contentText: hasConfirmedCache ? undefined : contentText,
        fontSize,
      });
    } catch {
      if (isSubscribed) {
        confirmedWorkerBookIdentityRef.current = '';
        queueMicrotask(() => {
          setWorkerFailed(true);
        });
      }
    }

    return () => {
      isSubscribed = false;
    };
  }, [bookIdentity, currentContentHash, contentText, fontSize, workerFactory]);

  // Clean up worker on component unmount
  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      confirmedWorkerBookIdentityRef.current = '';
    };
  }, []);

  const hasMatchingResult = workerResult && workerResult.bookHash === currentContentHash;
  const hasSameBookResult =
    !workerFailed && Boolean(workerResult && workerResult.bookIdentity === bookIdentity);
  const isProcessing = Boolean(contentText && !hasMatchingResult && !workerFailed);

  // Return worker result if it precisely matches the active book content hash
  if (hasMatchingResult) {
    return {
      rawChapters: workerResult.rawChapters,
      chaptersWithPagination: workerResult.chaptersWithPagination,
      totalVolumePages: workerResult.totalVolumePages,
      isProcessing: false,
    };
  }

  // Retain previous pagination spread for the same book while re-paginating on font-size ticks
  if (hasSameBookResult && workerResult) {
    return {
      rawChapters: workerResult.rawChapters,
      chaptersWithPagination: workerResult.chaptersWithPagination,
      totalVolumePages: workerResult.totalVolumePages,
      isProcessing: true,
    };
  }

  // Graceful fallback for SSR, initial async load, or worker error
  return {
    rawChapters: syncFallback.rawChapters,
    chaptersWithPagination: syncFallback.chaptersWithPagination,
    totalVolumePages: syncFallback.totalVolumePages,
    isProcessing,
  };
}
