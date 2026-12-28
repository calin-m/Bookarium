import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useGutenbergParserWorker, createGutenbergWorker } from './useGutenbergParserWorker';

const sampleText = `
*** START OF THE PROJECT GUTENBERG EBOOK TEST ***

CHAPTER I. THE BEGINNING

It was the best of times, it was the worst of times.

CHAPTER II. THE MIDDLE

It was the age of wisdom, it was the age of foolishness.

*** END OF THE PROJECT GUTENBERG EBOOK TEST ***
`;

describe('useGutenbergParserWorker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns empty result when contentText is empty or undefined', () => {
    const { result } = renderHook(() => useGutenbergParserWorker('', 18));
    expect(result.current.rawChapters).toEqual([]);
    expect(result.current.chaptersWithPagination).toEqual([]);
    expect(result.current.totalVolumePages).toBe(0);
    expect(result.current.isProcessing).toBe(false);
  });

  it('parses text synchronously via fallback when workerFactory returns null', async () => {
    const { result } = renderHook(() => useGutenbergParserWorker(sampleText, 18, () => null));

    await waitFor(() => {
      expect(result.current.rawChapters.length).toBeGreaterThanOrEqual(2);
      expect(result.current.chaptersWithPagination.length).toBeGreaterThanOrEqual(2);
      expect(result.current.totalVolumePages).toBeGreaterThanOrEqual(2);
      expect(result.current.isProcessing).toBe(false);
    });
  });

  it('dispatches worker postMessage and handles worker response when Worker is available', async () => {
    let messageHandler: ((e: MessageEvent) => void) | null = null;
    const postMessageMock = vi.fn((data: any) => {
      setTimeout(() => {
        messageHandler?.({
          data: {
            id: data.id,
            rawChapters: [{ title: 'Chapter 1', content: 'Content', pageCount: 1 }],
            chaptersWithPagination: [{ title: 'Chapter 1', content: 'Content', pageCount: 1 }],
            totalVolumePages: 1,
          },
        } as MessageEvent);
      }, 0);
    });

    const terminateMock = vi.fn();

    const mockWorker = {
      set onmessage(handler: (e: MessageEvent) => void) {
        messageHandler = handler;
      },
      postMessage: postMessageMock,
      terminate: terminateMock,
    } as unknown as Worker;

    const { result } = renderHook(() =>
      useGutenbergParserWorker(sampleText, 18, () => mockWorker)
    );

    await waitFor(() => {
      expect(postMessageMock).toHaveBeenCalledWith(
        expect.objectContaining({
          contentText: sampleText,
          fontSize: 18,
        })
      );
      expect(result.current.totalVolumePages).toBe(1);
    });
  });

  it('falls back gracefully when worker encounters an error', async () => {
    let errorHandler: ((e: any) => void) | null = null;
    const postMessageMock = vi.fn(() => {
      setTimeout(() => {
        errorHandler?.(new Error('Worker computation error'));
      }, 0);
    });

    const mockWorker = {
      set onerror(handler: (e: any) => void) {
        errorHandler = handler;
      },
      postMessage: postMessageMock,
      terminate: vi.fn(),
    } as unknown as Worker;

    const { result } = renderHook(() =>
      useGutenbergParserWorker(sampleText, 18, () => mockWorker)
    );

    await waitFor(() => {
      expect(result.current.rawChapters.length).toBeGreaterThanOrEqual(2);
      expect(result.current.isProcessing).toBe(false);
    });
  });

  it('cancels in-flight worker and prevents stale data when switching books', async () => {
    let workerOneInstance: any = null;
    let workerTwoInstance: any = null;
    let factoryCallCount = 0;

    const mockWorkerFactory = () => {
      factoryCallCount++;
      const instance = {
        postMessage: vi.fn(),
        terminate: vi.fn(),
        onmessage: null,
        onerror: null,
      };
      if (factoryCallCount === 1) workerOneInstance = instance;
      else workerTwoInstance = instance;
      return instance as unknown as Worker;
    };

    const { rerender } = renderHook(
      ({ text, size }: { text: string; size: number }) =>
        useGutenbergParserWorker(text, size, mockWorkerFactory),
      { initialProps: { text: sampleText, size: 18 } }
    );

    expect(workerOneInstance).not.toBeNull();
    expect(workerOneInstance.postMessage).toHaveBeenCalled();

    // Fast switch to a different book text before worker 1 finishes
    const newBookText = `
*** START OF THE PROJECT GUTENBERG EBOOK BOOK TWO ***
CHAPTER I. BRAND NEW CHAPTER
Something completely different.
*** END OF THE PROJECT GUTENBERG EBOOK BOOK TWO ***
    `;

    rerender({ text: newBookText, size: 18 });

    // Worker 1 must be terminated
    expect(workerOneInstance.terminate).toHaveBeenCalled();
    expect(workerTwoInstance).not.toBeNull();
    expect(workerTwoInstance.postMessage).toHaveBeenCalled();
  });

  it('preserves persistent worker across font size changes without terminating it', async () => {
    let workerInstance: any = null;
    let factoryCallCount = 0;

    const mockWorkerFactory = () => {
      factoryCallCount++;
      workerInstance = {
        postMessage: vi.fn(),
        terminate: vi.fn(),
        onmessage: null,
        onerror: null,
      };
      return workerInstance as unknown as Worker;
    };

    const { rerender } = renderHook(
      ({ text, size }: { text: string; size: number }) =>
        useGutenbergParserWorker(text, size, mockWorkerFactory),
      { initialProps: { text: sampleText, size: 18 } }
    );

    expect(factoryCallCount).toBe(1);
    expect(workerInstance.postMessage).toHaveBeenCalledTimes(1);
    expect(workerInstance.terminate).not.toHaveBeenCalled();

    // Change font size from 18 to 22 for the same book
    rerender({ text: sampleText, size: 22 });

    // Same worker instance must be kept alive and receive second message
    expect(factoryCallCount).toBe(1);
    expect(workerInstance.terminate).not.toHaveBeenCalled();
    expect(workerInstance.postMessage).toHaveBeenCalledTimes(2);
    expect(workerInstance.postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        contentText: sampleText,
        fontSize: 22,
      })
    );

    // Rerendering with empty contentText terminates the active worker
    rerender({ text: '', size: 22 });
    expect(workerInstance.terminate).toHaveBeenCalledTimes(1);
  });

  it('handles createGutenbergWorker instantiation, constructor exceptions, and synchronous postMessage throws', async () => {
    const originalWorker = window.Worker;

    // 1. window.Worker undefined -> returns null
    Object.defineProperty(window, 'Worker', { value: undefined, configurable: true, writable: true });
    expect(createGutenbergWorker()).toBeNull();

    // 2. window.Worker defined -> executes worker instantiation and catches bundler/CSP error in jsdom
    const workerConstructorSpy = vi.fn(() => {
      throw new Error('CSP Worker blocked');
    });
    Object.defineProperty(window, 'Worker', {
      value: workerConstructorSpy,
      configurable: true,
      writable: true,
    });
    expect(createGutenbergWorker()).toBeNull();

    // 4. Synchronous postMessage throw falls back to synchronous parsing
    const throwingWorker = {
      postMessage: vi.fn(() => {
        throw new Error('DataCloneError');
      }),
      terminate: vi.fn(),
      onmessage: null,
      onerror: null,
    } as unknown as Worker;

    const { result } = renderHook(() =>
      useGutenbergParserWorker(sampleText, 18, () => throwingWorker)
    );

    await waitFor(() => {
      expect(result.current.rawChapters.length).toBeGreaterThanOrEqual(2);
      expect(result.current.isProcessing).toBe(false);
    });

    Object.defineProperty(window, 'Worker', { value: originalWorker, configurable: true, writable: true });
  });

  it('activates sync fallback on worker { id, error: true } and differentiates equal-length texts with identical PG headers', async () => {
    let errorMsgHandler: ((e: MessageEvent) => void) | null = null;
    const errorReplyWorker = {
      set onmessage(handler: (e: MessageEvent) => void) {
        errorMsgHandler = handler;
      },
      postMessage: vi.fn((data: { id: string }) => {
        setTimeout(() => {
          errorMsgHandler?.({ data: { id: data.id, error: true } } as MessageEvent);
        }, 0);
      }),
      terminate: vi.fn(),
    } as unknown as Worker;

    const { result, unmount } = renderHook(() =>
      useGutenbergParserWorker(sampleText, 18, () => errorReplyWorker)
    );
    await waitFor(() => {
      expect(result.current.rawChapters.length).toBeGreaterThanOrEqual(2);
      expect(result.current.isProcessing).toBe(false);
    });
    unmount();

    // Two equal-length books sharing identical >32-char Project Gutenberg header prefix must respawn worker
    const prefix = 'The Project Gutenberg eBook of Classic Shared Preamble Header Text.\n\n';
    const bookA = `${prefix}${'A'.repeat(200)}END_BOOK_ONE`;
    const bookB = `${prefix}${'A'.repeat(200)}END_BOOK_TWO`;
    expect(bookA.length).toBe(bookB.length);

    const terminateSpy = vi.fn();
    const factorySpy = vi.fn(() => ({
      postMessage: vi.fn(),
      terminate: terminateSpy,
      onmessage: null,
      onerror: null,
    } as unknown as Worker));

    const { rerender } = renderHook(
      ({ text }: { text: string }) => useGutenbergParserWorker(text, 18, factorySpy),
      { initialProps: { text: bookA } }
    );
    expect(factorySpy).toHaveBeenCalledTimes(1);
    rerender({ text: bookB });
    expect(terminateSpy).toHaveBeenCalledTimes(1);
    expect(factorySpy).toHaveBeenCalledTimes(2);
  });

  it('omits contentText after worker confirms bookIdentity and retains stale chapters while re-paginating fontSize', async () => {
    const handlerBox: { current: ((e: MessageEvent) => void) | null } = { current: null };
    const postMessageMock = vi.fn();
    const mockWorker = {
      set onmessage(handler: (e: MessageEvent) => void) {
        handlerBox.current = handler;
      },
      postMessage: postMessageMock,
      terminate: vi.fn(),
    } as unknown as Worker;
    const stableFactory = () => mockWorker;

    const { result, rerender } = renderHook(
      ({ size }: { size: number }) => useGutenbergParserWorker(sampleText, size, stableFactory),
      { initialProps: { size: 18 } }
    );

    const firstReq = postMessageMock.mock.calls[0][0];
    expect(firstReq.contentText).toBe(sampleText);
    expect(firstReq.bookIdentity).toBeTruthy();

    handlerBox.current?.({
      data: {
        id: firstReq.id,
        chaptersWithPagination: [
          {
            id: 0,
            title: 'Chapter I',
            displayTitle: 'Chapter I',
            content: 'Opening prose',
            startPageNumber: 1,
            pageCount: 2,
          },
        ],
        totalVolumePages: 2,
      },
    } as MessageEvent);

    await waitFor(() => {
      expect(result.current.totalVolumePages).toBe(2);
      expect(result.current.rawChapters).toHaveLength(1);
      expect(result.current.isProcessing).toBe(false);
    });

    // Resize font: contentText must be omitted and prior spread must stay visible during processing
    rerender({ size: 24 });
    const secondReq = postMessageMock.mock.calls[postMessageMock.mock.calls.length - 1][0];
    expect(secondReq.contentText).toBeUndefined();
    expect(secondReq.bookIdentity).toBe(firstReq.bookIdentity);
    expect(secondReq.fontSize).toBe(24);
    expect(result.current.isProcessing).toBe(true);
    expect(result.current.chaptersWithPagination).toHaveLength(1);
    expect(result.current.totalVolumePages).toBe(2);
  });
});
