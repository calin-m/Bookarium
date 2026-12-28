'use client';

/**
 * @module src/hooks/useViewSwipeTransition
 * @scope Shared horizontal `?dir=` query parameter reader, `history.replaceState` URL stripper, and bounded CSS slide-class animator (`animate-view-slide-left` / `animate-view-slide-right`) unifying view-swipe transitions across `HomeClient.tsx`, `CompendiumClient.tsx`, and `src/app/(app)/account/page.tsx`.
 */

import type React from 'react';
import { useCallback, useState } from 'react';

export type SwipeTransitionDirection = 'forward' | 'backward' | null;

export interface UseViewSwipeTransitionOptions<TView extends string = string> {
  initialDirection: SwipeTransitionDirection;
  dirParam?: string | null;
  activeView?: TView;
  instantViews?: readonly TView[];
  initialTransitioning?: boolean;
  idleTransitionClassName?: string;
}

/**
 * Coordinates directional page/view slide transitions across mobile touch swipes,
 * URL `?dir=forward|backward` handoffs, and animation-end cleanup.
 */
export function useViewSwipeTransition<TView extends string = string>({
  initialDirection,
  dirParam,
  activeView,
  instantViews,
  initialTransitioning = Boolean(initialDirection),
  idleTransitionClassName = '',
}: UseViewSwipeTransitionOptions<TView>) {
  const [swipeDirection, setSwipeDirection] = useState<SwipeTransitionDirection>(initialDirection);
  const [isTransitioning, setIsTransitioning] = useState<boolean>(initialTransitioning);
  const [prevDirParam, setPrevDirParam] = useState<string | null | undefined>(dirParam);
  const [prevActiveView, setPrevActiveView] = useState<TView | undefined>(activeView);

  if (activeView !== undefined && prevActiveView !== activeView) {
    setPrevActiveView(activeView);
    if (instantViews?.includes(activeView)) {
      setIsTransitioning(false);
      setSwipeDirection(null);
    } else {
      setIsTransitioning(true);
    }
  }

  if (dirParam !== prevDirParam) {
    setPrevDirParam(dirParam);
    if (dirParam === 'forward' || dirParam === 'backward') {
      setSwipeDirection(dirParam);
      setIsTransitioning(true);
    }
  }

  const clearTransition = useCallback(() => {
    setSwipeDirection(null);
    setIsTransitioning(false);
  }, []);

  const triggerDirectionalTransition = useCallback((direction: 'forward' | 'backward') => {
    setSwipeDirection(direction);
    setIsTransitioning(true);
  }, []);

  const triggerOrderedTransition = useCallback(
    (order: readonly TView[], fromView: TView, toView: TView) => {
      const currentIndex = order.indexOf(fromView);
      const targetIndex = order.indexOf(toView);
      const direction = targetIndex >= currentIndex ? 'forward' : 'backward';
      setSwipeDirection(direction);
      setIsTransitioning(true);
    },
    []
  );

  const handleTransitionAnimationEnd = useCallback(
    (e: React.AnimationEvent<HTMLElement>) => {
      if (e.target !== e.currentTarget) return;
      setIsTransitioning(false);
      setSwipeDirection(null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (url.searchParams.has('dir')) {
          url.searchParams.delete('dir');
          window.history.replaceState(null, '', url.toString());
        }
      }
    },
    []
  );

  const transitionClassName = isTransitioning
    ? swipeDirection === 'forward'
      ? 'animate-view-slide-left'
      : swipeDirection === 'backward'
        ? 'animate-view-slide-right'
        : idleTransitionClassName
    : '';

  return {
    swipeDirection,
    setSwipeDirection,
    isTransitioning,
    transitionClassName,
    clearTransition,
    triggerDirectionalTransition,
    triggerOrderedTransition,
    handleTransitionAnimationEnd,
  };
}
