import { resolveAccessibleScrollBehavior } from './tab-scrubber';

/**
 * @module src/lib/scroll-utils
 * @scope Viewport-aware smooth scrolling (`smartScrollToContent`), grab/wheel horizontal scrolling (`attachHorizontalDragAndWheelScroll`), window drag listener lifecycle (`attachWindowDragListeners`), facade re-exports for reduced-motion scroll helpers and touch/pointer tab scrubbing (`tab-scrubber.ts`), and zero-drift `runPreservingScrollPosition`.
 * @invariant Guard all DOM APIs cleanly against SSR (`typeof window === 'undefined'`), downgrade `'smooth'` scrolling via `resolveAccessibleScrollBehavior` under `prefers-reduced-motion: reduce`, suppress trailing synthetic clicks after horizontal drag gestures via `hasDragged` inside `handleClickCapture` (while delegating touch/pointer tab scrubbing to `tab-scrubber.ts`), and restore pre-mutation vertical scroll synchronously and on `requestAnimationFrame` inside `runPreservingScrollPosition`.
 * @rationale Standard `scrollIntoView` overshoots collection headers while dynamic card re-sorts trigger browser scroll jumps; preserving exact viewport coordinates keeps browsing and tab scrubbing jitter-free.
 * @adr ADR-079, ADR-081
 */

export interface SmartScrollOptions {
  /** Offset in pixels from top of viewport, typically accounting for sticky navbar height (default: 80) */
  offsetTop?: number;
  /** Viewport height fraction within which the top of content is considered already in view (default: 0.45) */
  thresholdRatio?: number;
  /** Scroll behavior (default: 'smooth') */
  behavior?: ScrollBehavior;
}

/**
 * Smart threshold-based scroll utility for collection and catalog pagination.
 *
 * Why this exists:
 * Standard `element.scrollIntoView({ block: 'start' })` jumps abruptly to the top of outer section headers,
 * overshooting the content and forcing the user to scroll back down to find pagination controls.
 *
 * Behavior:
 * 1. If the content anchor is already comfortably visible below the navbar, zero scroll is performed.
 *    The content cross-fades seamlessly in place without jumping.
 * 2. If the user has scrolled down past the content (e.g. mobile vertical reading), it smoothly scrolls
 *    so the top of the content sits cleanly below the sticky navbar (`offsetTop`), never overshooting into
 *    the outer page headers.
 *
 * @returns boolean indicating whether a scroll action was triggered.
 */
export function smartScrollToContent(
  elementId: string,
  options: SmartScrollOptions = {}
): boolean {
  if (typeof window === 'undefined') return false;

  const {
    offsetTop = 80,
    thresholdRatio = 0.45,
    behavior = 'smooth',
  } = options;

  const el = document.getElementById(elementId);
  if (!el) return false;

  const rect = el.getBoundingClientRect();

  // Check if content top is already comfortably visible in viewport
  const isComfortablyInView =
    rect.top >= offsetTop - 24 &&
    rect.top <= window.innerHeight * thresholdRatio;

  if (isComfortablyInView) {
    return false;
  }

  const targetY = Math.max(0, (window.scrollY || 0) + rect.top - offsetTop);
  window.scrollTo({ top: targetY, behavior: resolveAccessibleScrollBehavior(behavior) });
  return true;
}

export interface HorizontalScrollOptions {
  /** Movement in pixels before pointer down is treated as a drag instead of a click (default: 5) */
  dragThreshold?: number;
}

/**
 * Attaches seamless vertical mouse-wheel and pointer click-and-drag (grab-to-scroll)
 * behavior to a horizontally scrollable container, with automatic click-suppression
 * on child buttons when dragging.
 *
 * @returns Cleanup function removing all registered event listeners.
 */
export function attachHorizontalDragAndWheelScroll(
  el: HTMLElement,
  options: HorizontalScrollOptions = {}
): () => void {
  if (!el || typeof window === 'undefined') return () => {};

  const { dragThreshold = 5 } = options;

  let isPointerDown = false;
  let hasDragged = false;
  let hadGrabCursor = false;
  let startX = 0;
  let startScrollLeft = 0;

  // 1. Mouse wheel translation (vertical deltaY -> horizontal scrollLeft)
  const handleWheel = (e: WheelEvent) => {
    if (Math.abs(e.deltaY) >= Math.abs(e.deltaX) && e.deltaY !== 0) {
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
  };

  // 2. Mouse down initiation
  const handleMouseDown = (e: MouseEvent) => {
    if (e.button !== 0) return;

    isPointerDown = true;
    hasDragged = false;
    hadGrabCursor = el.classList.contains('cursor-grab');
    startX = e.clientX;
    startScrollLeft = el.scrollLeft;
  };

  // 3. Mouse move dragging on window
  const handleMouseMove = (e: MouseEvent) => {
    if (!isPointerDown) return;

    const dx = e.clientX - startX;

    if (!hasDragged && Math.abs(dx) > dragThreshold) {
      hasDragged = true;
      el.classList.add('cursor-grabbing');
      el.classList.remove('cursor-grab');
    }

    if (hasDragged) {
      e.preventDefault();
      el.scrollLeft = startScrollLeft - dx;
    }
  };

  // 4. Mouse up / cancel dragging
  const handleMouseUp = () => {
    if (!isPointerDown) return;
    isPointerDown = false;
    el.classList.remove('cursor-grabbing');
    if (hadGrabCursor) {
      el.classList.add('cursor-grab');
    }
  };

  // 5. Capture-phase click suppression (prevents button click if user dragged > dragThreshold)
  const handleClickCapture = (e: MouseEvent) => {
    if (hasDragged) {
      e.preventDefault();
      e.stopPropagation();
      hasDragged = false;
    }
  };

  el.addEventListener('wheel', handleWheel, { passive: false });
  el.addEventListener('mousedown', handleMouseDown);
  el.addEventListener('click', handleClickCapture, { capture: true });
  window.addEventListener('mousemove', handleMouseMove);
  window.addEventListener('mouseup', handleMouseUp);

  return () => {
    el.removeEventListener('wheel', handleWheel);
    el.removeEventListener('mousedown', handleMouseDown);
    el.removeEventListener('click', handleClickCapture, { capture: true });
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
  };
}

export {
  prefersReducedMotion,
  resolveAccessibleScrollBehavior,
  resolveScrubbedTabId,
  getAccordionTabLabelClass,
  getAccordionTabFlexClass,
  createTabScrubberHandlers,
  type TabScrubberOptions,
} from './tab-scrubber';

/**
 * Executes a state mutation or DOM update while guaranteeing that the user's
 * vertical window scroll position remains frozen at its exact pre-mutation pixel offset.
 *
 * Why this exists:
 * When lists or grids reorder upon in-place sort/direction toggles, browser scroll-anchoring
 * (`overflow-anchor: auto`) or dynamic card height variations can cause the viewport to jump
 * unpredictably. This helper captures `window.scrollY` prior to mutation and restores it
 * synchronously and across the subsequent animation frame tick.
 *
 * @param action - State updater or DOM mutation callback to execute.
 */
export function runPreservingScrollPosition(action: () => void): void {
  if (typeof window === 'undefined') {
    action();
    return;
  }

  const scrollY = window.scrollY || window.pageYOffset || 0;
  action();

  // Immediate synchronous restoration if layout shifted instantly
  if (window.scrollY !== scrollY) {
    window.scrollTo({ top: scrollY, behavior: 'instant' as ScrollBehavior });
  }

  // Next-frame restoration across React DOM commit and microtask phases
  requestAnimationFrame(() => {
    if (typeof window !== 'undefined' && window.scrollY !== scrollY) {
      window.scrollTo({ top: scrollY, behavior: 'instant' as ScrollBehavior });
    }
  });
}

export interface WindowDragListenersOptions {
  onMove: (e: MouseEvent | TouchEvent | PointerEvent) => void;
  onEnd: (e: Event) => void;
  passiveTouchMove?: boolean;
  singleTouchOnly?: boolean;
  preventTouchDefault?: boolean;
  includePointerCancel?: boolean;
}

/**
 * Registers paired mouse, pointer, and touch window drag listeners with optional
 * non-passive touch prevention and automatic symmetric teardown.
 */
export function attachWindowDragListeners({
  onMove,
  onEnd,
  passiveTouchMove = false,
  singleTouchOnly = true,
  preventTouchDefault = !passiveTouchMove,
  includePointerCancel = true,
}: WindowDragListenersOptions): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  const handlePointerOrMouseMove = (e: MouseEvent | PointerEvent) => {
    onMove(e);
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (singleTouchOnly) {
      if (e.touches.length !== 1) return;
    } else if (e.touches.length === 0) {
      return;
    }
    if (preventTouchDefault && e.cancelable) {
      e.preventDefault();
    }
    onMove(e);
  };

  const handleDragEnd = (e: Event) => {
    onEnd(e);
  };

  window.addEventListener('pointermove', handlePointerOrMouseMove);
  window.addEventListener('mousemove', handlePointerOrMouseMove);
  window.addEventListener('touchmove', handleTouchMove, { passive: passiveTouchMove });
  window.addEventListener('pointerup', handleDragEnd);
  if (includePointerCancel) {
    window.addEventListener('pointercancel', handleDragEnd);
  }
  window.addEventListener('mouseup', handleDragEnd);
  window.addEventListener('touchend', handleDragEnd);
  window.addEventListener('touchcancel', handleDragEnd);

  return () => {
    window.removeEventListener('pointermove', handlePointerOrMouseMove);
    window.removeEventListener('mousemove', handlePointerOrMouseMove);
    window.removeEventListener('touchmove', handleTouchMove);
    window.removeEventListener('pointerup', handleDragEnd);
    if (includePointerCancel) {
      window.removeEventListener('pointercancel', handleDragEnd);
    }
    window.removeEventListener('mouseup', handleDragEnd);
    window.removeEventListener('touchend', handleDragEnd);
    window.removeEventListener('touchcancel', handleDragEnd);
  };
}



