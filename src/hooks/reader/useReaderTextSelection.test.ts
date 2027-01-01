import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useReaderTextSelection } from './useReaderTextSelection';

describe('useReaderTextSelection', () => {
  let containerEl: HTMLDivElement;
  let containerRef: React.RefObject<HTMLElement | null>;

  beforeEach(() => {
    containerEl = document.createElement('div');
    document.body.appendChild(containerEl);
    containerRef = { current: containerEl };
  });

  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('captures valid selection inside container, strips embedded fellow badge nodes and trailing handle text, and computes position', () => {
    const markEl = document.createElement('mark');
    const textNode = document.createTextNode('Call me Ishmael');
    const badgeEl = document.createElement('sup');
    badgeEl.setAttribute('data-testid', 'fellow-highlight-badge');
    badgeEl.textContent = '@melville';
    markEl.appendChild(textNode);
    markEl.appendChild(badgeEl);
    containerEl.appendChild(markEl);

    const clonedFragment = document.createDocumentFragment();
    const clonedBadge = document.createElement('sup');
    clonedBadge.setAttribute('data-testid', 'fellow-highlight-badge');
    clonedBadge.textContent = '@melville';
    clonedFragment.appendChild(document.createTextNode('Call me Ishmael'));
    clonedFragment.appendChild(clonedBadge);

    const mockRange = {
      cloneContents: vi.fn(() => clonedFragment),
      getClientRects: vi.fn(() => [
        { top: 100, bottom: 120, left: 40, width: 120, height: 20 } as DOMRect,
        { top: 124, bottom: 144, left: 60, width: 80, height: 20 } as DOMRect,
      ]),
      getBoundingClientRect: vi.fn(
        () => ({ top: 100, bottom: 144, left: 40, width: 140, height: 44 }) as DOMRect
      ),
    };

    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: textNode,
      toString: () => 'Call me Ishmael @melville',
      getRangeAt: vi.fn(() => mockRange),
    } as unknown as Selection);

    const onTextSelected = vi.fn();
    const { result } = renderHook(() =>
      useReaderTextSelection({ containerRef, enabled: true, onTextSelected })
    );

    act(() => {
      result.current.handleSelection();
    });

    expect(onTextSelected).toHaveBeenCalledTimes(1);
    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Call me Ishmael',
      position: {
        top: 100,
        bottom: 144,
        left: 100,
      },
    });
  });

  it('captures optional chapterPage from closest [data-chapter-page] spread leaf inside container', () => {
    const leafEl = document.createElement('div');
    leafEl.setAttribute('data-chapter-page', '4');
    const textNode = document.createTextNode('Right page sentence');
    leafEl.appendChild(textNode);
    containerEl.appendChild(leafEl);

    const clonedFragment = document.createDocumentFragment();
    clonedFragment.appendChild(document.createTextNode('Right page sentence'));

    const mockRange = {
      cloneContents: vi.fn(() => clonedFragment),
      getClientRects: vi.fn(() => [
        { top: 80, bottom: 100, left: 500, width: 140, height: 20 } as DOMRect,
      ]),
      getBoundingClientRect: vi.fn(
        () => ({ top: 80, bottom: 100, left: 500, width: 140, height: 20 }) as DOMRect
      ),
    };

    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: textNode,
      toString: () => 'Right page sentence',
      getRangeAt: vi.fn(() => mockRange),
    } as unknown as Selection);

    const onTextSelected = vi.fn();
    const { result } = renderHook(() =>
      useReaderTextSelection({ containerRef, enabled: true, onTextSelected })
    );

    act(() => {
      result.current.handleSelection();
    });

    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Right page sentence',
      position: {
        top: 80,
        bottom: 100,
        left: 570,
      },
      chapterPage: 4,
    });
  });

  it('ignores selections that are disabled, collapsed, too short, or outside the reader container', () => {
    const outsideEl = document.createElement('p');
    const outsideText = document.createTextNode('Outside container text');
    outsideEl.appendChild(outsideText);
    document.body.appendChild(outsideEl);

    const onTextSelected = vi.fn();

    // 1. Disabled
    const { result: disabledResult } = renderHook(() =>
      useReaderTextSelection({ containerRef, enabled: false, onTextSelected })
    );
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: outsideText,
      toString: () => 'Valid text',
      getRangeAt: vi.fn(),
    } as unknown as Selection);
    act(() => {
      disabledResult.current.handleSelection();
    });
    expect(onTextSelected).not.toHaveBeenCalled();

    // 2. Enabled but outside container
    const { result } = renderHook(() =>
      useReaderTextSelection({ containerRef, enabled: true, onTextSelected })
    );
    act(() => {
      result.current.handleSelection();
    });
    expect(onTextSelected).not.toHaveBeenCalled();

    // 3. Collapsed selection or short < 2 chars inside container
    const insideText = document.createTextNode('A');
    containerEl.appendChild(insideText);
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: insideText,
      toString: () => 'A',
      getRangeAt: vi.fn(),
    } as unknown as Selection);
    act(() => {
      result.current.handleSelection();
    });
    expect(onTextSelected).not.toHaveBeenCalled();
  });

  it('debounces document selectionchange events and removes listeners cleanly on unmount', () => {
    vi.useFakeTimers();
    const insideEl = document.createElement('p');
    const textNode = document.createTextNode('Debounced phrase');
    insideEl.appendChild(textNode);
    containerEl.appendChild(insideEl);

    const mockRange = {
      cloneContents: vi.fn(() => document.createDocumentFragment()),
      getClientRects: vi.fn(() => [
        { top: 50, bottom: 70, left: 20, width: 100, height: 20 } as DOMRect,
      ]),
      getBoundingClientRect: vi.fn(
        () => ({ top: 50, bottom: 70, left: 20, width: 100, height: 20 }) as DOMRect
      ),
    };

    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false,
      anchorNode: textNode,
      toString: () => 'Debounced phrase',
      getRangeAt: vi.fn(() => mockRange),
    } as unknown as Selection);

    const onTextSelected = vi.fn();
    const { unmount } = renderHook(() =>
      useReaderTextSelection({ containerRef, enabled: true, onTextSelected })
    );

    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
      vi.advanceTimersByTime(100);
      document.dispatchEvent(new Event('selectionchange'));
      vi.advanceTimersByTime(249);
    });
    expect(onTextSelected).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(onTextSelected).toHaveBeenCalledWith({
      text: 'Debounced phrase',
      position: {
        top: 50,
        bottom: 70,
        left: 70,
      },
    });

    unmount();
    act(() => {
      document.dispatchEvent(new Event('selectionchange'));
      vi.advanceTimersByTime(300);
    });
    expect(onTextSelected).toHaveBeenCalledTimes(1);
  });
});
