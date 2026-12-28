'use client';

/**
 * @module src/hooks/useCursorTooltip
 * @scope Adaptive cursor tooltip hook (`300ms` default delay, `0ms` action buttons, opt-in imperative zero-re-render DOM tracking via `applyCursorTooltipPosition`, viewport boundary clamping) powering `CursorTooltip`, `BookCard`, `BookshelfSpineHoverCard`, and `GlobalTitleTooltip`.
 */

import { useState, useRef, useEffect, useCallback } from 'react';

export const DEFAULT_TOOLTIP_DELAY_MS = 300;
export const DEFAULT_TOOLTIP_OFFSET = { x: 12, y: 14 };

export interface UseCursorTooltipOptions<T = string> {
  delayMs?: number;
  initialAction?: T | null;
  imperativePositioning?: boolean;
  offset?: { x: number; y: number };
}

/**
 * Applies viewport-clamped cursor tooltip coordinates directly onto a portal DOM node
 * without triggering React re-renders on every pointer `mousemove` tick.
 */
export function applyCursorTooltipPosition(
  el: HTMLElement,
  pos: { x: number; y: number },
  offset: { x: number; y: number } = DEFAULT_TOOLTIP_OFFSET
): void {
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
  const flipX = viewportWidth > 0 && pos.x > viewportWidth - 220;
  const flipY = viewportHeight > 0 && pos.y > viewportHeight - 80;

  el.style.left = `${pos.x}px`;
  el.style.top = `${pos.y}px`;
  el.style.transform =
    !flipX && !flipY
      ? `translate3d(${offset.x}px, ${offset.y}px, 0)`
      : `translate3d(${flipX ? `calc(-100% - ${offset.x}px)` : `${offset.x}px`}, ${
          flipY ? `calc(-100% - ${offset.y}px)` : `${offset.y}px`
        }, 0)`;
}

/**
 * Headless hook managing mouse position coordinates, delayed hover triggers,
 * and active action states for cursor-tracking portal tooltips.
 */
export function useCursorTooltip<T = string>(options: UseCursorTooltipOptions<T> = {}) {
  const {
    delayMs = DEFAULT_TOOLTIP_DELAY_MS,
    initialAction = null,
    imperativePositioning = false,
    offset = DEFAULT_TOOLTIP_OFFSET,
  } = options;
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const [showTooltip, setShowTooltipState] = useState(false);
  const [hoveredAction, setHoveredAction] = useState<T | null>(initialAction);
  const hoverTimerRef = useRef<NodeJS.Timeout | null>(null);
  const mousePosRef = useRef<{ x: number; y: number } | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const showTooltipRef = useRef(false);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

  const syncTooltipVisibility = useCallback(
    (visible: boolean) => {
      showTooltipRef.current = visible;
      if (visible && imperativePositioning && mousePosRef.current) {
        setMousePos(mousePosRef.current);
      }
      setShowTooltipState(visible);
    },
    [imperativePositioning]
  );

  const handleMouseEnter = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => {
      syncTooltipVisibility(true);
    }, delayMs);
  }, [delayMs, syncTooltipVisibility]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      const nextPos = { x: e.clientX, y: e.clientY };
      mousePosRef.current = nextPos;
      if (imperativePositioning) {
        if (showTooltipRef.current && tooltipRef.current) {
          applyCursorTooltipPosition(tooltipRef.current, nextPos, offset);
        }
        return;
      }
      setMousePos(nextPos);
    },
    [imperativePositioning, offset]
  );

  const handleMouseLeave = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    showTooltipRef.current = false;
    mousePosRef.current = null;
    setShowTooltipState(false);
    setHoveredAction(initialAction);
    setMousePos(null);
  }, [initialAction]);

  return {
    mousePos,
    setMousePos,
    showTooltip,
    hoveredAction,
    setHoveredAction,
    setShowTooltip: syncTooltipVisibility,
    syncTooltipVisibility,
    tooltipRef,
    handleMouseEnter,
    handleMouseMove,
    handleMouseLeave,
  };
}
