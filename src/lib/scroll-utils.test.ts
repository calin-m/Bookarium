import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  smartScrollToContent,
  attachHorizontalDragAndWheelScroll,
  attachWindowDragListeners,
  getAccordionTabFlexClass,
  getAccordionTabLabelClass,
  resolveScrubbedTabId,
  createTabScrubberHandlers,
  runPreservingScrollPosition,
} from './scroll-utils';
import * as tabScrubber from './tab-scrubber';

describe('smartScrollToContent', () => {
  let scrollToMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    scrollToMock = vi.fn();
    window.scrollTo = scrollToMock as unknown as typeof window.scrollTo;
    window.innerHeight = 1000;
    window.scrollY = 500;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('returns false when element does not exist in DOM', () => {
    const didScroll = smartScrollToContent('non-existent-id');
    expect(didScroll).toBe(false);
    expect(scrollToMock).not.toHaveBeenCalled();
  });

  it('does not scroll when element top is already comfortably in view', () => {
    const el = document.createElement('div');
    el.id = 'content-test';
    document.body.appendChild(el);

    // rect.top = 100px (between offsetTop - 24 = 56 and innerHeight * 0.45 = 450)
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      bottom: 600,
      left: 0,
      right: 1000,
      width: 1000,
      height: 500,
      x: 0,
      y: 100,
      toJSON: () => {},
    });

    const didScroll = smartScrollToContent('content-test', { offsetTop: 80 });
    expect(didScroll).toBe(false);
    expect(scrollToMock).not.toHaveBeenCalled();
  });

  it('scrolls smoothly to element when top is scrolled off-screen above viewport', () => {
    const el = document.createElement('div');
    el.id = 'content-test';
    document.body.appendChild(el);

    // rect.top = -200px (user scrolled deep down)
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      top: -200,
      bottom: 300,
      left: 0,
      right: 1000,
      width: 1000,
      height: 500,
      x: 0,
      y: -200,
      toJSON: () => {},
    });

    window.scrollY = 800;

    const didScroll = smartScrollToContent('content-test', { offsetTop: 80 });
    expect(didScroll).toBe(true);
    // targetY = scrollY (800) + rect.top (-200) - offsetTop (80) = 520
    expect(scrollToMock).toHaveBeenCalledWith({ top: 520, behavior: 'smooth' });
  });

  it('scrolls smoothly to element when top is far below the threshold ratio', () => {
    const el = document.createElement('div');
    el.id = 'content-test';
    document.body.appendChild(el);

    // rect.top = 700px (below threshold 450px)
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      top: 700,
      bottom: 1200,
      left: 0,
      right: 1000,
      width: 1000,
      height: 500,
      x: 0,
      y: 700,
      toJSON: () => {},
    });

    window.scrollY = 100;

    const didScroll = smartScrollToContent('content-test', { offsetTop: 80 });
    expect(didScroll).toBe(true);
    // targetY = 100 + 700 - 80 = 720
    expect(scrollToMock).toHaveBeenCalledWith({ top: 720, behavior: 'smooth' });
  });

  it('clamps targetY to minimum 0 if target position is negative', () => {
    const el = document.createElement('div');
    el.id = 'content-test';
    document.body.appendChild(el);

    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      top: 20,
      bottom: 500,
      left: 0,
      right: 1000,
      width: 1000,
      height: 480,
      x: 0,
      y: 20,
      toJSON: () => {},
    });

    window.scrollY = 30; // 30 + 20 - 80 = -30 -> clamped to 0

    const didScroll = smartScrollToContent('content-test', { offsetTop: 80 });
    expect(didScroll).toBe(true);
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('uses instant scroll behavior in smartScrollToContent when prefers-reduced-motion matches', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      const el = document.createElement('div');
      el.id = 'content-reduced';
      document.body.appendChild(el);
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({
        top: 600,
        bottom: 1000,
        left: 0,
        right: 1000,
        width: 1000,
        height: 400,
        x: 0,
        y: 600,
        toJSON: () => {},
      });
      window.scrollY = 100;

      expect(smartScrollToContent('content-reduced', { offsetTop: 80 })).toBe(true);
      expect(scrollToMock).toHaveBeenCalledWith({ top: 620, behavior: 'instant' });
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('attachHorizontalDragAndWheelScroll', () => {
  let container: HTMLDivElement;
  let childButton: HTMLButtonElement;

  beforeEach(() => {
    container = document.createElement('div');
    container.scrollLeft = 0;
    container.classList.add('cursor-grab');

    childButton = document.createElement('button');
    childButton.textContent = 'Pill Button';
    container.appendChild(childButton);
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('translates vertical wheel events to horizontal scroll', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container);

    const wheelEvent = new WheelEvent('wheel', {
      deltaY: 75,
      deltaX: 0,
      cancelable: true,
      bubbles: true,
    });

    container.dispatchEvent(wheelEvent);
    expect(container.scrollLeft).toBe(75);
    expect(wheelEvent.defaultPrevented).toBe(true);

    cleanup();
  });

  it('ignores horizontal wheel events with dominant deltaX', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container);

    const wheelEvent = new WheelEvent('wheel', {
      deltaY: 10,
      deltaX: 80,
      cancelable: true,
      bubbles: true,
    });

    container.dispatchEvent(wheelEvent);
    expect(container.scrollLeft).toBe(0);
    expect(wheelEvent.defaultPrevented).toBe(false);

    cleanup();
  });

  it('pans scrollLeft during mouse drag and suppresses click when drag exceeds threshold', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container, { dragThreshold: 5 });
    const buttonClickHandler = vi.fn();
    childButton.addEventListener('click', buttonClickHandler);

    // 1. Mouse down on child button
    const mousedownEvent = new MouseEvent('mousedown', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      button: 0,
    });
    childButton.dispatchEvent(mousedownEvent);

    // 2. Mouse move by 40px (exceeds 5px threshold)
    const mousemoveEvent = new MouseEvent('mousemove', {
      bubbles: true,
      cancelable: true,
      clientX: 160, // dx = -40 -> scrollLeft increases by 40
    });
    window.dispatchEvent(mousemoveEvent);

    expect(container.scrollLeft).toBe(40);
    expect(container.classList.contains('cursor-grabbing')).toBe(true);
    expect(container.classList.contains('cursor-grab')).toBe(false);

    // 3. Mouse up
    const mouseupEvent = new MouseEvent('mouseup', {
      bubbles: true,
      cancelable: true,
      clientX: 160,
    });
    window.dispatchEvent(mouseupEvent);

    expect(container.classList.contains('cursor-grabbing')).toBe(false);
    expect(container.classList.contains('cursor-grab')).toBe(true);

    // 4. Click event fired after drag should be suppressed by capture guard
    const clickEvent = new MouseEvent('click', {
      bubbles: true,
      cancelable: true,
    });
    childButton.dispatchEvent(clickEvent);

    expect(clickEvent.defaultPrevented).toBe(true);
    expect(buttonClickHandler).not.toHaveBeenCalled();

    cleanup();
  });

  it('allows button click to fire when movement is within threshold (stationary click)', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container, { dragThreshold: 5 });
    const buttonClickHandler = vi.fn();
    childButton.addEventListener('click', buttonClickHandler);

    // Mouse down
    childButton.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 200, button: 0 })
    );

    // Micro jitter (2px <= 5px threshold)
    window.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 198 })
    );

    expect(container.scrollLeft).toBe(0);
    expect(container.classList.contains('cursor-grabbing')).toBe(false);

    // Mouse up
    window.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, cancelable: true, clientX: 198 })
    );

    // Click event should fire normally
    const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
    childButton.dispatchEvent(clickEvent);

    expect(clickEvent.defaultPrevented).toBe(false);
    expect(buttonClickHandler).toHaveBeenCalledTimes(1);

    cleanup();
  });

  it('ignores secondary and tertiary mouse buttons', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container);

    // Right-click down (button: 2)
    childButton.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 200, button: 2 })
    );

    window.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 100 })
    );

    expect(container.scrollLeft).toBe(0);

    cleanup();
  });

  it('cleans up listeners on returned cleanup invocation', () => {
    const cleanup = attachHorizontalDragAndWheelScroll(container);
    cleanup();

    // Wheel should no longer scroll
    const wheelEvent = new WheelEvent('wheel', { deltaY: 50, deltaX: 0, cancelable: true, bubbles: true });
    container.dispatchEvent(wheelEvent);
    expect(container.scrollLeft).toBe(0);

    // Mouse drag should no longer scroll
    childButton.dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX: 200, button: 0 })
    );
    window.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, cancelable: true, clientX: 100 })
    );
    expect(container.scrollLeft).toBe(0);
  });
});

describe('attachWindowDragListeners', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('forwards pointermove/mousemove and single-touch events, calls preventDefault when cancelable, and cleans up all listeners symmetrically', () => {
    const onMove = vi.fn();
    const onEnd = vi.fn();

    const cleanup = attachWindowDragListeners({
      onMove,
      onEnd,
      passiveTouchMove: false,
      singleTouchOnly: true,
      includePointerCancel: true,
    });

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 40 }));
    expect(onMove).toHaveBeenCalledTimes(1);

    const ptrMove = new Event('pointermove');
    window.dispatchEvent(ptrMove);
    expect(onMove).toHaveBeenCalledTimes(2);

    // Multi-touch is skipped when singleTouchOnly = true
    const multiTouchEv = new Event('touchmove', { cancelable: true }) as TouchEvent;
    Object.defineProperty(multiTouchEv, 'touches', { value: [{ clientX: 10 }, { clientX: 20 }] });
    window.dispatchEvent(multiTouchEv);
    expect(onMove).toHaveBeenCalledTimes(2);
    expect(multiTouchEv.defaultPrevented).toBe(false);

    // Single touch calls preventDefault and forwards to onMove
    const singleTouchEv = new Event('touchmove', { cancelable: true }) as TouchEvent;
    Object.defineProperty(singleTouchEv, 'touches', { value: [{ clientX: 55 }] });
    window.dispatchEvent(singleTouchEv);
    expect(singleTouchEv.defaultPrevented).toBe(true);
    expect(onMove).toHaveBeenCalledTimes(3);

    window.dispatchEvent(new Event('pointercancel'));
    window.dispatchEvent(new MouseEvent('mouseup'));
    expect(onEnd).toHaveBeenCalledTimes(2);

    cleanup();

    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 70 }));
    window.dispatchEvent(new Event('touchend'));
    expect(onMove).toHaveBeenCalledTimes(3);
    expect(onEnd).toHaveBeenCalledTimes(2);
  });

  it('supports multi-touch forwarding, passive/non-preventing touchmove, pointercancel exclusion, and SSR guard', () => {
    const onMove = vi.fn();
    const onEnd = vi.fn();

    const cleanup = attachWindowDragListeners({
      onMove,
      onEnd,
      passiveTouchMove: true,
      singleTouchOnly: false,
      includePointerCancel: false,
    });

    const emptyTouchEv = new Event('touchmove', { cancelable: true }) as TouchEvent;
    Object.defineProperty(emptyTouchEv, 'touches', { value: [] });
    window.dispatchEvent(emptyTouchEv);
    expect(onMove).not.toHaveBeenCalled();

    const multiTouchEv = new Event('touchmove', { cancelable: true }) as TouchEvent;
    Object.defineProperty(multiTouchEv, 'touches', { value: [{ clientX: 10 }, { clientX: 20 }] });
    window.dispatchEvent(multiTouchEv);
    expect(multiTouchEv.defaultPrevented).toBe(false);
    expect(onMove).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('pointercancel'));
    expect(onEnd).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('touchcancel'));
    expect(onEnd).toHaveBeenCalledTimes(1);

    cleanup();

    const originalWindow = global.window;
    try {
      // @ts-expect-error simulating SSR
      delete global.window;
      const noopCleanup = attachWindowDragListeners({ onMove, onEnd });
      expect(() => noopCleanup()).not.toThrow();
    } finally {
      global.window = originalWindow;
    }
  });
});

describe('scroll-utils tab-scrubber facade exports', () => {
  it('re-exports exact referential bindings from tab-scrubber for backward compatibility', () => {
    expect(resolveScrubbedTabId).toBe(tabScrubber.resolveScrubbedTabId);
    expect(getAccordionTabLabelClass).toBe(tabScrubber.getAccordionTabLabelClass);
    expect(getAccordionTabFlexClass).toBe(tabScrubber.getAccordionTabFlexClass);
    expect(createTabScrubberHandlers).toBe(tabScrubber.createTabScrubberHandlers);
  });
});

describe('runPreservingScrollPosition', () => {
  let scrollToSpy: ReturnType<typeof vi.fn>;
  let originalScrollY: number;

  beforeEach(() => {
    scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy as unknown as typeof window.scrollTo;
    originalScrollY = window.scrollY;
  });

  afterEach(() => {
    Object.defineProperty(window, 'scrollY', { value: originalScrollY, writable: true, configurable: true });
    vi.restoreAllMocks();
  });

  it('preserves and synchronously restores window.scrollY if a DOM mutation shifts the scroll offset immediately', () => {
    Object.defineProperty(window, 'scrollY', { value: 450, writable: true, configurable: true });

    runPreservingScrollPosition(() => {
      // Simulate browser layout shift jumping to 200 during action
      Object.defineProperty(window, 'scrollY', { value: 200, writable: true, configurable: true });
    });

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 450, behavior: 'instant' });
  });

  it('restores scroll position on requestAnimationFrame if a shift occurs in the next tick', () => {
    let rafCallback: FrameRequestCallback | null = null;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      rafCallback = cb;
      return 1;
    });

    Object.defineProperty(window, 'scrollY', { value: 600, writable: true, configurable: true });

    runPreservingScrollPosition(() => {
      // Action completes without immediate shift
    });

    // In the next tick / React commit phase, simulate browser layout shift
    Object.defineProperty(window, 'scrollY', { value: 150, writable: true, configurable: true });

    expect(rafCallback).not.toBeNull();
    rafCallback!(performance.now());

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 600, behavior: 'instant' });
  });

  it('does not invoke window.scrollTo if scroll position remains completely stable', () => {
    let rafCallback: FrameRequestCallback | null = null;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb: FrameRequestCallback) => {
      rafCallback = cb;
      return 1;
    });

    Object.defineProperty(window, 'scrollY', { value: 350, writable: true, configurable: true });

    runPreservingScrollPosition(() => {
      // Action runs, scrollY stays at 350
    });

    expect(scrollToSpy).not.toHaveBeenCalled();

    // Trigger RAF tick where scrollY is still 350
    rafCallback!(performance.now());
    expect(scrollToSpy).not.toHaveBeenCalled();
  });

  it('safely runs action without error when window is undefined (SSR)', () => {
    const originalWindow = global.window;
    try {
      // @ts-expect-error simulating SSR
      delete global.window;
      const mockAction = vi.fn();
      expect(() => runPreservingScrollPosition(mockAction)).not.toThrow();
      expect(mockAction).toHaveBeenCalledTimes(1);
    } finally {
      global.window = originalWindow;
    }
  });
});


