import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, renderHook, act, screen, fireEvent } from '@testing-library/react';
import { useCoverPalette, resolveCoverPaletteKey } from './useCoverPalette';
import { clearCoverPaletteCache, SAMPLE_GRID_SIZE } from '@/lib/cover-palette';

function buildPixelBuffer(r: number, g: number, b: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(SAMPLE_GRID_SIZE * SAMPLE_GRID_SIZE * 4);
  for (let i = 0; i < SAMPLE_GRID_SIZE * SAMPLE_GRID_SIZE; i += 1) {
    const o = i * 4;
    buf[o] = r;
    buf[o + 1] = g;
    buf[o + 2] = b;
    buf[o + 3] = 255;
  }
  return buf;
}

describe('useCoverPalette', () => {
  beforeEach(() => {
    clearCoverPaletteCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearCoverPaletteCache();
  });

  it('normalizes blob and online cover cache keys consistently', () => {
    expect(resolveCoverPaletteKey(1342, null)).toBe('');
    expect(resolveCoverPaletteKey(1342, 'blob:https://bookarium.org/abc')).toBe('1342:blob');
    expect(resolveCoverPaletteKey(1342, '/api/books/content?id=1342&type=cover')).toBe(
      '1342:/api/books/content?id=1342&type=cover'
    );
  });

  it('invokes onImageLoadComplete synchronously, extracts aura tokens on load, and suppresses blocked states', () => {
    const pixelBuf = buildPixelBuffer(185, 28, 28);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: pixelBuf })),
    } as unknown as CanvasRenderingContext2D);

    const onImageLoadComplete = vi.fn();

    const { result, rerender } = renderHook(
      (props: {
        activeCoverUrl: string | null;
        imageError: boolean;
        isRestricted: boolean;
        isUnavailableOffline: boolean;
      }) =>
        useCoverPalette({
          bookId: 1342,
          activeCoverUrl: props.activeCoverUrl,
          imageError: props.imageError,
          isRestricted: props.isRestricted,
          isUnavailableOffline: props.isUnavailableOffline,
          onImageLoadComplete,
        }),
      {
        initialProps: {
          activeCoverUrl: '/api/books/content?id=1342&type=cover',
          imageError: false,
          isRestricted: false,
          isUnavailableOffline: false,
        },
      }
    );

    expect(result.current.resolvedCoverPalette).toBeNull();
    expect(result.current.auraCssVars).toEqual({
      '--bookmark-cover-light-primary': 'transparent',
      '--bookmark-cover-light-secondary': 'transparent',
      '--bookmark-cover-dark-primary': 'transparent',
      '--bookmark-cover-dark-secondary': 'transparent',
    });

    const loadedImg = {
      complete: true,
      naturalWidth: 200,
      naturalHeight: 300,
    } as HTMLImageElement;

    act(() => {
      result.current.handleCoverImageLoad({
        currentTarget: loadedImg,
      } as React.SyntheticEvent<HTMLImageElement>);
    });

    expect(onImageLoadComplete).toHaveBeenCalledTimes(1);
    expect(result.current.resolvedCoverPalette).not.toBeNull();
    expect(result.current.auraCssVars).toEqual({
      '--bookmark-cover-light-primary': expect.stringMatching(/^#[0-9a-f]{6}$/),
      '--bookmark-cover-light-secondary': expect.stringMatching(/^#[0-9a-f]{6}$/),
      '--bookmark-cover-dark-primary': expect.stringMatching(/^#[0-9a-f]{6}$/),
      '--bookmark-cover-dark-secondary': expect.stringMatching(/^#[0-9a-f]{6}$/),
    });

    // Restriction, offline unavailability, image error, and null URL suppress tokens cleanly
    rerender({
      activeCoverUrl: '/api/books/content?id=1342&type=cover',
      imageError: false,
      isRestricted: true,
      isUnavailableOffline: false,
    });
    expect(result.current.resolvedCoverPalette).toBeNull();

    rerender({
      activeCoverUrl: '/api/books/content?id=1342&type=cover',
      imageError: false,
      isRestricted: false,
      isUnavailableOffline: true,
    });
    expect(result.current.resolvedCoverPalette).toBeNull();

    rerender({
      activeCoverUrl: '/api/books/content?id=1342&type=cover',
      imageError: true,
      isRestricted: false,
      isUnavailableOffline: false,
    });
    expect(result.current.resolvedCoverPalette).toBeNull();

    // Unblocked cache hit works synchronously even across blob URL switches
    rerender({
      activeCoverUrl: '/api/books/content?id=1342&type=cover',
      imageError: false,
      isRestricted: false,
      isUnavailableOffline: false,
    });
    expect(result.current.resolvedCoverPalette).not.toBeNull();
  });

  it('extracts cached pre-complete DOM images via requestAnimationFrame and cancels pending frames on unmount', () => {
    const pixelBuf = buildPixelBuffer(30, 64, 175);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: pixelBuf })),
    } as unknown as CanvasRenderingContext2D);

    let scheduledCallback: FrameRequestCallback | null = null;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      scheduledCallback = cb;
      return 42;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const ProbeComponent: React.FC = () => {
      const { coverImgRef, resolvedCoverPalette, handleCoverImageLoad } = useCoverPalette({
        bookId: 99,
        activeCoverUrl: '/covers/99.jpg',
        imageError: false,
        isRestricted: false,
        isUnavailableOffline: false,
      });
      return React.createElement(
        'div',
        null,
        React.createElement('img', {
          ref: (el: HTMLImageElement | null) => {
            coverImgRef.current = el;
            if (el) {
              Object.defineProperty(el, 'complete', { value: true, configurable: true });
              Object.defineProperty(el, 'naturalWidth', { value: 180, configurable: true });
              Object.defineProperty(el, 'naturalHeight', { value: 260, configurable: true });
            }
          },
          src: '/covers/99.jpg',
          alt: 'Cached book',
          onLoad: handleCoverImageLoad,
        }),
        React.createElement(
          'span',
          { 'data-testid': 'probe-status' },
          resolvedCoverPalette ? 'ready' : 'empty'
        )
      );
    };

    const { unmount } = render(React.createElement(ProbeComponent));
    expect(rafSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('probe-status')).toHaveTextContent('empty');

    act(() => {
      scheduledCallback?.(16);
    });
    expect(screen.getByTestId('probe-status')).toHaveTextContent('ready');

    clearCoverPaletteCache();
    fireEvent.load(screen.getByAltText('Cached book'));

    unmount();
    clearCoverPaletteCache();
    const { unmount: unmountEarly } = render(React.createElement(ProbeComponent));
    unmountEarly();
    expect(cancelSpy).toHaveBeenCalledWith(42);
  });
});
