'use client';

/**
 * @module src/hooks/reader/useGutenbergParserWorker
 * @scope Reader AST segmentation and pagination hook offloading `gutenberg.worker.ts` parsing off the main thread with two-stage memoized synchronous fallback.
 * @invariant Dispatch `{ id, contentText, fontSize }` payloads to `gutenberg.worker.ts`, discard stale out-of-order responses whose `id` mismatches the latest request, terminate workers cleanly on unmount, and fall back synchronously via two decoupled `useMemo` stages (`syncRawChapters` keyed on `[contentText, workerFailed]` feeding `calculateVolumePageSpread` keyed on `[syncRawChapters, fontSize]`) so font-size adjustments avoid re-segmenting raw book prose when Web Workers are unavailable.
 * @rationale Request-ID gating and two-stage synchronous memoization ensure rapid font-size ticks never apply stale pagination spreads or re-parse megabyte volumes unnecessarily in restricted/jsdom environments.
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
      return;
    }

    // Terminate and respawn only if the book content text changed
    const bookChanged = prevBookIdentityRef.current !== bookIdentity;
    prevBookIdentityRef.current = bookIdentity;

    if (bookChanged && workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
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
        queueMicrotask(() => {
          setWorkerFailed((prev) => (prev ? prev : true));
        });
        return;
      }
      workerRef.current = worker;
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
          setWorkerFailed(true);
          return;
        }
        setWorkerResult({
          bookHash: currentContentHash,
          rawChapters: data.rawChapters,
          chaptersWithPagination: data.chaptersWithPagination,
          totalVolumePages: data.totalVolumePages,
        });
        setWorkerFailed(false);
      }
    };

    worker.onerror = () => {
      if (isSubscribed) {
        setWorkerFailed(true);
      }
    };

    try {
      worker.postMessage({
        id: requestId,
        contentText,
        fontSize,
      });
    } catch {
      if (isSubscribed) {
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
    };
  }, []);

  const hasMatchingResult = workerResult && workerResult.bookHash === currentContentHash;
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

  // Graceful fallback for SSR, initial async load, or worker error
  return {
    rawChapters: syncFallback.rawChapters,
    chaptersWithPagination: syncFallback.chaptersWithPagination,
    totalVolumePages: syncFallback.totalVolumePages,
    isProcessing,
  };
}
