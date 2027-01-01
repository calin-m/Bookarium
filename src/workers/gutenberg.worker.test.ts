import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as gutenbergParser from '@/lib/gutenberg-parser';
import type { GutenbergWorkerInput, GutenbergWorkerOutput } from './gutenberg.worker';

vi.hoisted(() => {
  if (typeof globalThis.self === 'undefined') {
    (globalThis as unknown as { self: { onmessage: unknown; postMessage: () => void } }).self = {
      onmessage: null,
      postMessage: () => {},
    };
  }
});
import './gutenberg.worker';

describe('gutenberg.worker Web Worker message handler', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ignores malformed messages missing id or contentText', () => {
    const postSpy = vi.spyOn(self, 'postMessage').mockImplementation(() => {});

    self.onmessage?.({ data: {} } as MessageEvent<GutenbergWorkerInput>);
    self.onmessage?.({ data: { id: '1342', contentText: '', fontSize: 18 } } as MessageEvent<GutenbergWorkerInput>);
    self.onmessage?.({ data: { id: '', contentText: 'Chapter I', fontSize: 18 } } as MessageEvent<GutenbergWorkerInput>);

    expect(postSpy).not.toHaveBeenCalled();
  });

  it('parses chapters, calculates volume pagination, and posts GutenbergWorkerOutput without rawChapters duplication', () => {
    let postedPayload: GutenbergWorkerOutput | null = null;
    const postSpy = vi.spyOn(self, 'postMessage').mockImplementation((msg: unknown) => {
      postedPayload = msg as GutenbergWorkerOutput;
    });

    const sampleText = [
      'CHAPTER I.',
      '',
      'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.',
      '',
      'CHAPTER II.',
      '',
      'Mr. Bennet was among the earliest of those who waited on Mr. Bingley.',
    ].join('\n');

    self.onmessage?.({
      data: {
        id: '1342',
        bookIdentity: 'book-1342',
        contentText: sampleText,
        fontSize: 0, // exercises `fontSize || 18` default fallback
      },
    } as MessageEvent<GutenbergWorkerInput>);

    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postedPayload).not.toBeNull();
    expect(postedPayload!.id).toBe('1342');
    expect('rawChapters' in postedPayload!).toBe(false);
    expect(postedPayload!.chaptersWithPagination.length).toBeGreaterThanOrEqual(2);
    expect(postedPayload!.totalVolumePages).toBeGreaterThanOrEqual(2);
  });

  it('posts { id, error: true } on unexpected parser exceptions without crashing the worker thread', () => {
    const postSpy = vi.spyOn(self, 'postMessage').mockImplementation(() => {});
    vi.spyOn(gutenbergParser, 'parseGutenbergChapters').mockImplementation(() => {
      throw new Error('Synthetic parser failure');
    });

    expect(() => {
      self.onmessage?.({
        data: {
          id: '1342',
          contentText: 'CHAPTER I.\n\nContent',
          fontSize: 18,
        },
      } as MessageEvent<GutenbergWorkerInput>);
    }).not.toThrow();

    expect(postSpy).toHaveBeenCalledWith({ id: '1342', error: true });
  });

  it('caches parsed rawChapters across fontSize updates, allows bookIdentity-only requests, and posts error on cold cache miss', () => {
    const postSpy = vi.spyOn(self, 'postMessage').mockImplementation(() => {});
    const parseSpy = vi.spyOn(gutenbergParser, 'parseGutenbergChapters');
    const spreadSpy = vi.spyOn(gutenbergParser, 'calculateVolumePageSpread');

    const bookText = 'CHAPTER I.\n\nCached text body for font resize.\n\nCHAPTER II.\n\nSecond chapter.';

    self.onmessage?.({
      data: { id: 'req-1', bookIdentity: 'cached-id-1', contentText: bookText, fontSize: 18 },
    } as MessageEvent<GutenbergWorkerInput>);
    self.onmessage?.({
      data: { id: 'req-2', bookIdentity: 'cached-id-1', contentText: bookText, fontSize: 22 },
    } as MessageEvent<GutenbergWorkerInput>);
    self.onmessage?.({
      data: { id: 'req-3', bookIdentity: 'cached-id-1', fontSize: 24 },
    } as MessageEvent<GutenbergWorkerInput>);
    self.onmessage?.({
      data: { id: 'req-miss', bookIdentity: 'uncached-id', fontSize: 24 },
    } as MessageEvent<GutenbergWorkerInput>);

    expect(parseSpy).toHaveBeenCalledTimes(1);
    expect(spreadSpy).toHaveBeenCalledTimes(3);
    expect(postSpy).toHaveBeenCalledTimes(4);
    expect(postSpy).toHaveBeenLastCalledWith({ id: 'req-miss', error: true });
  });
});

