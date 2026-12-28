/**
 * @module
 * @scope Background Web Worker off-loading `parseGutenbergChapters` and `calculateVolumePageSpread` off the UI main thread.
 * @invariant Guard `typeof self !== 'undefined'` cleanly for SSR/test compatibility, ignore malformed messages missing `id` or missing both `contentText` and `bookIdentity`, cache the latest parsed `rawChapters` by `bookIdentity` and exact `contentText` so font-size ticks omit re-cloning multi-MB `contentText` and only recalculate `calculateVolumePageSpread`, omit redundant `rawChapters` from `GutenbergWorkerOutput` replies, and post `{ id, error: true }` on cache misses or non-fatal parse exceptions rather than crashing the worker loop or deadlocking the main thread.
 * @rationale Parsing multi-megabyte classics like War and Peace off-thread without cloning raw chapter arrays across every `fontSize` tick preserves 60fps scrolling and minimizes peak memory pressure.
 * @adr ADR-014, ADR-017
 */

import { parseGutenbergChapters, calculateVolumePageSpread } from '@/lib/gutenberg-parser';

export interface GutenbergWorkerInput {
  id: string;
  bookIdentity?: string;
  contentText?: string;
  fontSize: number;
}

export interface GutenbergWorkerOutput {
  id: string;
  chaptersWithPagination: ReturnType<typeof calculateVolumePageSpread>['chaptersWithPagination'];
  totalVolumePages: number;
}

export interface GutenbergWorkerErrorOutput {
  id: string;
  error: true;
}

export type GutenbergWorkerMessage = GutenbergWorkerOutput | GutenbergWorkerErrorOutput;

let cachedBookIdentity: string | null = null;
let cachedContentText: string | null = null;
let cachedRawChapters: ReturnType<typeof parseGutenbergChapters> | null = null;

if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<GutenbergWorkerInput>) => {
    const { id, bookIdentity, contentText, fontSize } = event.data || {};
    const hasContentText = typeof contentText === 'string' && contentText.length > 0;
    const hasBookIdentity = typeof bookIdentity === 'string' && bookIdentity.length > 0;
    if (!id || (!hasContentText && !hasBookIdentity)) return;

    try {
      let rawChapters: ReturnType<typeof parseGutenbergChapters>;
      if (hasContentText) {
        if (
          cachedRawChapters &&
          ((hasBookIdentity && cachedBookIdentity === bookIdentity) ||
            cachedContentText === contentText)
        ) {
          rawChapters = cachedRawChapters;
          if (hasBookIdentity) cachedBookIdentity = bookIdentity;
          cachedContentText = contentText;
        } else {
          rawChapters = parseGutenbergChapters(contentText);
          cachedBookIdentity = hasBookIdentity ? bookIdentity : null;
          cachedContentText = contentText;
          cachedRawChapters = rawChapters;
        }
      } else if (hasBookIdentity && cachedBookIdentity === bookIdentity && cachedRawChapters) {
        rawChapters = cachedRawChapters;
      } else {
        const errorResponse: GutenbergWorkerErrorOutput = { id, error: true };
        self.postMessage(errorResponse);
        return;
      }

      const { chaptersWithPagination, totalVolumePages } = calculateVolumePageSpread(
        rawChapters,
        fontSize || 18
      );

      const response: GutenbergWorkerOutput = {
        id,
        chaptersWithPagination,
        totalVolumePages,
      };

      self.postMessage(response);
    } catch {
      const errorResponse: GutenbergWorkerErrorOutput = { id, error: true };
      self.postMessage(errorResponse);
    }
  };
}

