'use client';

/**
 * @module src/hooks/reader/useReaderGestures
 * @scope Headless focus reader touch gesture controller encapsulating 2-finger pinch-to-zoom font scaling, tactile single-tap chrome toggling, live horizontal interactive curl scrubbing (`3D Flip`), velocity-based flick/snap-back evaluation, and selection/bookmark conflict suppression.
 * @invariant Suppress native canvas magnification via non-passive `{ passive: false }` `touchmove`/`gesturestart` listeners on 2-finger pinch and while a horizontal curl is actively locked (`isInteractiveCurlActiveRef`), keep `'fade'` / `'off'` / `'scroll'` modes free of `touchmove` curl work (`enableInteractiveCurl`), permit horizontal drag/curl initiation across `<mark>` highlight spans while reserving stationary `<mark>` taps for highlight popover activation (`BLOCKED_TAP_TARGET_SELECTOR` excludes `mark` from `onTapSurface`), notify `onTouchSwipeTriggered` on curl/swipe engagement so trailing synthetic clicks never open popovers, and abort active curls immediately when DOM text selection starts (`hasActiveTextSelection()`), a 2-finger pinch engages, `touchcancel` fires, or a `[data-prevent-swipe]` / bookmark control target is touched.
 * @rationale Driving horizontal curl progress (`0 -> 1`) and normalized vertical touch anchor (`anchorYRatio`) directly from `touchmove` lets `ReaderPageCurlOverlay` update Framer Motion `MotionValue`s at zero React re-renders per frame while preserving smooth vertical reading scroll, highlight popover taps, OS long-press text selection, and bookmark dragging.
 * @adr ADR-009, ADR-080
 */

import { useRef, useState, useEffect } from 'react';
import {
  READER_FONT_CONFIG,
  READER_GESTURE_CONFIG,
  resolveInteractiveCurlSpanPx,
  shouldCommitInteractiveCurl,
} from '@/config/reader-config';

const BLOCKED_GESTURE_TARGET_SELECTOR =
  '[role="dialog"], [data-popover], [data-prevent-swipe], button, input, select, textarea, a';
const BLOCKED_TAP_TARGET_SELECTOR = `${BLOCKED_GESTURE_TARGET_SELECTOR}, mark`;

interface VelocitySample {
  x: number;
  t: number;
}

interface TouchGestureState {
  x: number;
  y: number;
  time: number;
  isTapBlockedTarget: boolean;
  isHorizontalCurlLocked: boolean;
  isVerticalScrollDisarmed: boolean;
  lockDirection: 1 | -1 | null;
  curlSpanPx: number;
  anchorYRatio: number;
  lastProgress: number;
  samples: VelocitySample[];
}

export interface InteractiveCurlEndResult {
  commit: boolean;
  direction: 1 | -1;
  progress: number;
  directionalVelocityPxPerMs: number;
  anchorYRatio: number;
}

export interface UseReaderGesturesOptions {
  fontSize: number;
  readingMode: 'paginated' | 'scroll';
  onFontSizeChange?: (size: number) => void;
  onNextPage?: () => void;
  onPreviousPage?: () => void;
  onTapSurface?: () => void;
  onTouchSwipeTriggered?: () => void;
  containerRef?: React.RefObject<HTMLElement | null>;
  enableInteractiveCurl?: boolean;
  canTurnNext?: boolean;
  canTurnPrev?: boolean;
  onInteractiveCurlStart?: (direction: 1 | -1, initialProgress: number, anchorYRatio: number) => void;
  onInteractiveCurlMove?: (progress: number, anchorYRatio: number) => void;
  onInteractiveCurlEnd?: (result: InteractiveCurlEndResult) => void;
  onInteractiveCurlCancel?: () => void;
}

export interface ZoomFeedbackState {
  visible: boolean;
  size: number;
}

export interface UseReaderGesturesReturn {
  zoomFeedback: ZoomFeedbackState | null;
  handleTouchStart: (e: React.TouchEvent) => void;
  handleTouchMove: (e: React.TouchEvent) => void;
  handleTouchEnd: (e: React.TouchEvent) => void;
  handleTouchCancel: () => void;
}

function matchesTargetSelector(target: EventTarget | null, selector: string): boolean {
  const candidate = target as { closest?: (selector: string) => unknown } | null;
  return Boolean(
    candidate &&
      typeof candidate.closest === 'function' &&
      candidate.closest(selector)
  );
}

function isTargetSwipeBlocked(target: EventTarget | null): boolean {
  return matchesTargetSelector(target, BLOCKED_GESTURE_TARGET_SELECTOR);
}

function isTargetTapBlocked(target: EventTarget | null): boolean {
  return matchesTargetSelector(target, BLOCKED_TAP_TARGET_SELECTOR);
}

function hasActiveTextSelection(): boolean {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') {
    return false;
  }
  const selection = window.getSelection();
  return Boolean(selection && !selection.isCollapsed && selection.toString().trim().length > 0);
}

function resolveContainerWidth(container: HTMLElement | null | undefined): number {
  const rectWidth = container?.getBoundingClientRect?.().width;
  if (typeof rectWidth === 'number' && rectWidth > 0) return rectWidth;
  if (container && container.clientWidth > 0) return container.clientWidth;
  if (typeof window !== 'undefined' && window.innerWidth > 0) return window.innerWidth;
  return READER_GESTURE_CONFIG.CURL_MAX_DRAG_SPAN_PX;
}

function resolveAnchorYRatio(container: HTMLElement | null | undefined, clientY: number): number {
  const rect = container?.getBoundingClientRect?.();
  if (rect && rect.height > 0) {
    return Math.min(0.95, Math.max(0.05, (clientY - rect.top) / rect.height));
  }
  if (typeof window !== 'undefined' && window.innerHeight > 0) {
    return Math.min(0.95, Math.max(0.05, clientY / window.innerHeight));
  }
  return 0.78;
}

function appendVelocitySample(
  samples: VelocitySample[],
  x: number,
  t: number
): VelocitySample[] {
  const cutoff = t - READER_GESTURE_CONFIG.CURL_VELOCITY_WINDOW_MS;
  const recent = samples.filter((s) => s.t >= cutoff);
  recent.push({ x, t });
  return recent.slice(-6);
}

function computeVelocityPxPerMs(samples: VelocitySample[], now: number): number {
  const cutoff = now - READER_GESTURE_CONFIG.CURL_VELOCITY_WINDOW_MS;
  const recent = samples.filter((s) => s.t >= cutoff);
  if (recent.length < 2) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return (last.x - first.x) / dt;
}

function computeCurlProgress(
  startX: number,
  currentX: number,
  direction: 1 | -1,
  curlSpanPx: number
): number {
  const signedDx = direction === 1 ? startX - currentX : currentX - startX;
  const effectiveSpan = Math.max(120, curlSpanPx - READER_GESTURE_CONFIG.CURL_LOCK_DISTANCE_PX);
  return Math.min(
    1,
    Math.max(0, (signedDx - READER_GESTURE_CONFIG.CURL_LOCK_DISTANCE_PX) / effectiveSpan)
  );
}

/**
 * Headless touch gesture hook encapsulating 2-finger pinch-to-zoom font scaling,
 * tactile tap toggles, and direction/velocity-aware horizontal page curl scrubbing.
 */
export function useReaderGestures({
  fontSize,
  readingMode,
  onFontSizeChange,
  onNextPage,
  onPreviousPage,
  onTapSurface,
  onTouchSwipeTriggered,
  containerRef,
  enableInteractiveCurl = false,
  canTurnNext = true,
  canTurnPrev = true,
  onInteractiveCurlStart,
  onInteractiveCurlMove,
  onInteractiveCurlEnd,
  onInteractiveCurlCancel,
}: UseReaderGesturesOptions): UseReaderGesturesReturn {
  const touchStateRef = useRef<TouchGestureState | null>(null);
  const isInteractiveCurlActiveRef = useRef(false);
  const pinchStartRef = useRef<{
    distance: number;
    initialFontSize: number;
    activated: boolean;
  } | null>(null);
  const [zoomFeedback, setZoomFeedback] = useState<ZoomFeedbackState | null>(null);
  const zoomTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const cancelCurlState = () => {
    if (touchStateRef.current?.isHorizontalCurlLocked) {
      onInteractiveCurlCancel?.();
    }
    isInteractiveCurlActiveRef.current = false;
    touchStateRef.current = null;
  };

  useEffect(() => {
    return () => {
      if (zoomTimeoutRef.current) {
        clearTimeout(zoomTimeoutRef.current);
        zoomTimeoutRef.current = null;
      }
      isInteractiveCurlActiveRef.current = false;
    };
  }, []);

  // Suppress native browser canvas zoom on 2-finger pinch and vertical scroll drift once a 1-finger curl locks
  useEffect(() => {
    const el = containerRef?.current;
    if (!el) return;

    const handleNativeTouchMove = (e: TouchEvent) => {
      if ((e.touches && e.touches.length >= 2) || isInteractiveCurlActiveRef.current) {
        e.preventDefault();
      }
    };

    const handleGestureStart = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('touchmove', handleNativeTouchMove, { passive: false });
    el.addEventListener('gesturestart', handleGestureStart, { passive: false });

    return () => {
      el.removeEventListener('touchmove', handleNativeTouchMove);
      el.removeEventListener('gesturestart', handleGestureStart);
    };
  }, [containerRef]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && onFontSizeChange) {
      // 2-finger touch: cancel any in-flight 1-finger curl and initialize pinch-to-zoom font scaler
      cancelCurlState();
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartRef.current = {
        distance: Math.max(10, dist),
        initialFontSize: fontSize,
        activated: false,
      };
    } else if (e.touches.length === 1) {
      pinchStartRef.current = null;
      if (isTargetSwipeBlocked(e.target)) {
        cancelCurlState();
        return;
      }
      const now = Date.now();
      const touch = e.touches[0];
      const container = containerRef?.current ?? null;
      touchStateRef.current = {
        x: touch.clientX,
        y: touch.clientY,
        time: now,
        isTapBlockedTarget: isTargetTapBlocked(e.target),
        isHorizontalCurlLocked: false,
        isVerticalScrollDisarmed: false,
        lockDirection: null,
        curlSpanPx: resolveInteractiveCurlSpanPx(resolveContainerWidth(container)),
        anchorYRatio: resolveAnchorYRatio(container, touch.clientY),
        lastProgress: 0,
        samples: [{ x: touch.clientX, t: now }],
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length >= 2) {
      cancelCurlState();
      if (typeof e.cancelable === 'boolean' && e.cancelable) {
        e.preventDefault();
      }
    }
    if (e.touches.length === 2 && pinchStartRef.current && onFontSizeChange) {
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const deltaDist = currentDist - pinchStartRef.current.distance;
      const absDelta = Math.abs(deltaDist);

      if (!pinchStartRef.current.activated && absDelta < READER_GESTURE_CONFIG.PINCH_DEADZONE_PX) {
        return;
      }

      pinchStartRef.current.activated = true;
      const effectiveDelta =
        absDelta < READER_GESTURE_CONFIG.PINCH_DEADZONE_PX
          ? 0
          : Math.sign(deltaDist) * (absDelta - READER_GESTURE_CONFIG.PINCH_DEADZONE_PX);
      const stepDelta = Math.round(effectiveDelta / READER_GESTURE_CONFIG.PINCH_PIXELS_PER_STEP);
      const targetSize = pinchStartRef.current.initialFontSize + stepDelta;
      const clampedSize = Math.min(
        READER_FONT_CONFIG.MAX_SIZE,
        Math.max(READER_FONT_CONFIG.MIN_SIZE, targetSize)
      );

      if (clampedSize !== fontSize) {
        onFontSizeChange(clampedSize);
      }
      setZoomFeedback({ visible: true, size: clampedSize });

      if (zoomTimeoutRef.current) {
        clearTimeout(zoomTimeoutRef.current);
      }
      return;
    }

    if (e.touches.length !== 1 || !touchStateRef.current) return;

    const state = touchStateRef.current;
    if (hasActiveTextSelection()) {
      cancelCurlState();
      return;
    }

    if (!enableInteractiveCurl || state.isVerticalScrollDisarmed || readingMode !== 'paginated') {
      return;
    }

    const touch = e.touches[0];
    const now = Date.now();
    const dx = touch.clientX - state.x;
    const dy = touch.clientY - state.y;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    state.samples = appendVelocitySample(state.samples, touch.clientX, now);

    if (!state.isHorizontalCurlLocked) {
      if (absDy > READER_GESTURE_CONFIG.CURL_LOCK_DISTANCE_PX && absDy > absDx) {
        state.isVerticalScrollDisarmed = true;
        return;
      }
      if (
        absDx >= READER_GESTURE_CONFIG.CURL_LOCK_DISTANCE_PX &&
        absDx > absDy * READER_GESTURE_CONFIG.SWIPE_DOMINANCE_RATIO
      ) {
        const direction: 1 | -1 = dx < 0 ? 1 : -1;
        if ((direction === 1 && !canTurnNext) || (direction === -1 && !canTurnPrev)) {
          state.isVerticalScrollDisarmed = true;
          return;
        }
        const initialProgress = computeCurlProgress(
          state.x,
          touch.clientX,
          direction,
          state.curlSpanPx
        );
        const anchorYRatio = resolveAnchorYRatio(containerRef?.current ?? null, touch.clientY);
        state.isHorizontalCurlLocked = true;
        state.lockDirection = direction;
        state.lastProgress = initialProgress;
        state.anchorYRatio = anchorYRatio;
        isInteractiveCurlActiveRef.current = true;
        if (
          typeof e.cancelable === 'boolean' &&
          e.cancelable &&
          typeof e.preventDefault === 'function'
        ) {
          e.preventDefault();
        }
        onTouchSwipeTriggered?.();
        onInteractiveCurlStart?.(direction, initialProgress, anchorYRatio);
      }
      return;
    }

    if (!state.lockDirection) return;
    if (
      typeof e.cancelable === 'boolean' &&
      e.cancelable &&
      typeof e.preventDefault === 'function'
    ) {
      e.preventDefault();
    }
    const nextProgress = computeCurlProgress(
      state.x,
      touch.clientX,
      state.lockDirection,
      state.curlSpanPx
    );
    const nextAnchorYRatio = resolveAnchorYRatio(containerRef?.current ?? null, touch.clientY);
    state.lastProgress = nextProgress;
    state.anchorYRatio = nextAnchorYRatio;
    onInteractiveCurlMove?.(nextProgress, nextAnchorYRatio);
  };

  const handleTouchCancel = () => {
    cancelCurlState();
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (pinchStartRef.current) {
      const wasActivated = pinchStartRef.current.activated;
      pinchStartRef.current = null;
      if (wasActivated) {
        if (zoomTimeoutRef.current) clearTimeout(zoomTimeoutRef.current);
        zoomTimeoutRef.current = setTimeout(() => {
          setZoomFeedback(null);
        }, READER_GESTURE_CONFIG.ZOOM_FEEDBACK_DURATION_MS);
      }
      return;
    }

    const state = touchStateRef.current;
    if (!state) return;

    if (hasActiveTextSelection() || isTargetSwipeBlocked(e.target)) {
      cancelCurlState();
      return;
    }

    if (state.isHorizontalCurlLocked && state.lockDirection) {
      const direction = state.lockDirection;
      const now = Date.now();
      const endTouch = e.changedTouches.length === 1 ? e.changedTouches[0] : null;
      const samples = endTouch
        ? appendVelocitySample(state.samples, endTouch.clientX, now)
        : state.samples;
      const finalProgress = endTouch
        ? computeCurlProgress(state.x, endTouch.clientX, direction, state.curlSpanPx)
        : state.lastProgress;
      const finalAnchorYRatio = endTouch
        ? resolveAnchorYRatio(containerRef?.current ?? null, endTouch.clientY)
        : state.anchorYRatio;
      const velocityPxPerMs = computeVelocityPxPerMs(samples, now);
      const directionalVelocityPxPerMs = direction === 1 ? -velocityPxPerMs : velocityPxPerMs;
      const commit = shouldCommitInteractiveCurl({
        progress: finalProgress,
        velocityPxPerMs,
        direction,
      });

      isInteractiveCurlActiveRef.current = false;
      touchStateRef.current = null;
      onTouchSwipeTriggered?.();
      onInteractiveCurlEnd?.({
        commit,
        direction,
        progress: finalProgress,
        directionalVelocityPxPerMs,
        anchorYRatio: finalAnchorYRatio,
      });
      return;
    }

    if (!state.isVerticalScrollDisarmed && e.changedTouches.length === 1) {
      const deltaX = e.changedTouches[0].clientX - state.x;
      const deltaY = e.changedTouches[0].clientY - state.y;
      const deltaTime = Date.now() - state.time;
      const distance = Math.hypot(deltaX, deltaY);

      if (
        readingMode === 'paginated' &&
        deltaTime < READER_GESTURE_CONFIG.SWIPE_MAX_DURATION_MS &&
        Math.abs(deltaX) > READER_GESTURE_CONFIG.SWIPE_MIN_DISTANCE_PX &&
        Math.abs(deltaX) > Math.abs(deltaY) * READER_GESTURE_CONFIG.SWIPE_DOMINANCE_RATIO
      ) {
        if (deltaX < 0 && canTurnNext) {
          onTouchSwipeTriggered?.();
          onNextPage?.();
        } else if (deltaX > 0 && canTurnPrev) {
          onTouchSwipeTriggered?.();
          onPreviousPage?.();
        }
      } else if (
        !state.isTapBlockedTarget &&
        !isTargetTapBlocked(e.target) &&
        deltaTime <= READER_GESTURE_CONFIG.TAP_MAX_DURATION_MS &&
        distance <= READER_GESTURE_CONFIG.TAP_MAX_MOVEMENT_PX
      ) {
        onTapSurface?.();
      }
    }
    isInteractiveCurlActiveRef.current = false;
    touchStateRef.current = null;
  };

  return {
    zoomFeedback,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleTouchCancel,
  };
}

