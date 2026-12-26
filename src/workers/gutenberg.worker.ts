/**
 * @module
 * @scope Background Web Worker off-loading `parseGutenbergChapters` and `calculateVolumePageSpread` off the UI main thread.
 * @invariant Guard `typeof self !== 'undefined'` cleanly for SSR/test compatibility, ignore malformed messages missing `id` or `contentText`, cache the latest parsed `rawChapters` by exact `contentText` so font-size ticks only recalculate `calculateVolumePageSpread`, and post `{ id, error: true }` on non-fatal parse exceptions rather than crashing the worker loop or deadlocking the main thread.
 * @rationale Parsing multi-megabyte classics like War and Peace off-thread preserves 60fps scrolling and zero main-thread jank when opening the Reader.
 * @adr ADR-014, ADR-017
 */

import { parseGutenbergChapters, calculateVolumePageSpread } from '@/lib/gutenberg-parser';

export interface GutenbergWorkerInput {
  id: string;
  contentText: string;
  fontSize: number;
}

export interface GutenbergWorkerOutput {
  id: string;
  rawChapters: ReturnType<typeof parseGutenbergChapters>;
  chaptersWithPagination: ReturnType<typeof calculateVolumePageSpread>['chaptersWithPagination'];
  totalVolumePages: number;
}

export interface GutenbergWorkerErrorOutput {
  id: string;
  error: true;
}

export type GutenbergWorkerMessage = GutenbergWorkerOutput | GutenbergWorkerErrorOutput;

let cachedContentText: string | null = null;
let cachedRawChapters: ReturnType<typeof parseGutenbergChapters> | null = null;

if (typeof self !== 'undefined') {
  self.onmessage = (event: MessageEvent<GutenbergWorkerInput>) => {
    const { id, contentText, fontSize } = event.data || {};
    if (!id || !contentText) return;

    try {
      let rawChapters: ReturnType<typeof parseGutenbergChapters>;
      if (cachedContentText === contentText && cachedRawChapters) {
        rawChapters = cachedRawChapters;
      } else {
        rawChapters = parseGutenbergChapters(contentText);
        cachedContentText = contentText;
        cachedRawChapters = rawChapters;
      }
      const { chaptersWithPagination, totalVolumePages } = calculateVolumePageSpread(
        rawChapters,
        fontSize || 18
      );

      const response: GutenbergWorkerOutput = {
        id,
        rawChapters,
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

