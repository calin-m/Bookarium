'use client';

/**
 * @module src/hooks/useScrollDirection
 * @scope Stepped directional scroll detection with hero dock tracking (`isDocked`), 3-state navigation visibility (`isHeaderVisible`, `isToolbarVisible`), and user auto-hide preference persistence.
 */

import { useState, useEffect, useRef } from 'react';

export interface UseScrollDirectionOptions {
  threshold?: number;
  continuousThreshold?: number;
  gestureEndTimeoutMs?: number;
  topOffset?: number;
  heroDockSelector?: string;
  enabled?: boolean;
}

export interface ScrollNavState {
  isHeaderVisible: boolean;
  isToolbarVisible: boolean;
  isDocked: boolean;
}

/**
 * Recursively walks an element's offsetParent chain to determine its absolute
 * document-level Y coordinate, invariant of any CSS transform, animation, or perspective wrappers.
 */
export function getElementDocumentTop(el: HTMLElement): number {
  let top = 0;
  let current: HTMLElement | null = el;
  while (current) {
    top += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  return top;
}

export const DEFAULT_HERO_DOCK_SELECTOR = '#catalog-section';

/**
 * useScrollDirection
 * Implements a calibrated 3-state bidirectional scroll pipeline with Hero section guard:
 * 
 * 1. Hero Guard (scrollY <= dockOffset):
 *    - State 0: BOTH_VISIBLE (Nothing hides while browsing the Hero section)
 * 
 * 2. Past Hero Section:
 *    - Discrete Swipes: Each distinct swipe (after gestureEndTimeoutMs) steps 1 state (threshold: 15px).
 *    - Continuous Swipes: A long continuous swipe steps State 0 -> State 1 (at 15px), then State 1 -> State 2 (at continuousThreshold: 120px).
 *    - Reversing direction mid-scroll immediately unlocks and executes instant 15px response in the new direction.
 */
export function useScrollDirection({
  threshold = 15,
  continuousThreshold = 120,
  gestureEndTimeoutMs = 180,
  topOffset = 64,
  heroDockSelector = DEFAULT_HERO_DOCK_SELECTOR,
  enabled = true,
}: UseScrollDirectionOptions = {}): ScrollNavState {
  const [navState, setNavState] = useState<ScrollNavState>({
    isHeaderVisible: true,
    isToolbarVisible: true,
    isDocked: false,
  });

  const stateRef = useRef<ScrollNavState>({
    isHeaderVisible: true,
    isToolbarVisible: true,
    isDocked: false,
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let lastScrollY = window.scrollY || window.pageYOffset || 0;
    let accumulatedDelta = 0;
    let currentDir: 'down' | 'up' | null = null;
    let hasSteppedInCurrentGesture = false;
    let gestureTimer: ReturnType<typeof setTimeout> | null = null;
    let ticking = false;
    let wasInHero = true;

    const resetGesture = () => {
      hasSteppedInCurrentGesture = false;
      accumulatedDelta = 0;
      currentDir = null;
    };

    const updateScrollDir = () => {
      ticking = false;
      const rawScrollY = window.scrollY || window.pageYOffset || 0;
      const docScrollHeight =
        typeof document !== 'undefined' && document.documentElement
          ? document.documentElement.scrollHeight
          : 0;
      const viewportHeight = typeof window.innerHeight === 'number' ? window.innerHeight : 0;
      const maxScrollY =
        docScrollHeight > viewportHeight && viewportHeight > 0
          ? docScrollHeight - viewportHeight
          : Infinity;
      const scrollY = Math.max(0, Math.min(rawScrollY, maxScrollY));

      // Find the hero dock point (e.g. top of catalog section minus header + toolbar height)
      let dockOffset = topOffset;
      if (heroDockSelector) {
        const el = document.querySelector(heroDockSelector) as HTMLElement | null;
        if (el) {
          const docTop = getElementDocumentTop(el);
          dockOffset = Math.max(topOffset, docTop - 120);
        }
      }

      if (!enabled) {
        const isDocked = scrollY > dockOffset;
        if (
          stateRef.current.isDocked !== isDocked ||
          !stateRef.current.isHeaderVisible ||
          !stateRef.current.isToolbarVisible
        ) {
          const next = { isHeaderVisible: true, isToolbarVisible: true, isDocked };
          stateRef.current = next;
          setNavState(next);
        }
        lastScrollY = scrollY;
        return;
      }

      // 1. Hero Guard: While in Hero section, EVERYTHING stays visible and undocked
      if (scrollY <= dockOffset) {
        if (
          !stateRef.current.isHeaderVisible ||
          !stateRef.current.isToolbarVisible ||
          stateRef.current.isDocked
        ) {
          const next = { isHeaderVisible: true, isToolbarVisible: true, isDocked: false };
          stateRef.current = next;
          setNavState(next);
        }
        lastScrollY = scrollY;
        resetGesture();
        wasInHero = true;
        return;
      }

      // 2. Initial Dock Transition Guard:
      // When scrolling down and the filter bar first reaches the header (dockOffset),
      // the filter bar docks under the header while the header remains visible.
      // The header does not hide immediately; only when the user scrolls down again does it hide.
      if (wasInHero) {
        wasInHero = false;
        if (!stateRef.current.isDocked) {
          const next = { ...stateRef.current, isDocked: true };
          stateRef.current = next;
          setNavState(next);
        }
        hasSteppedInCurrentGesture = true;
        accumulatedDelta = 0;
        lastScrollY = scrollY;
        return;
      }

      const diff = scrollY - lastScrollY;
      const newDir = diff > 0 ? 'down' : diff < 0 ? 'up' : null;

      // If user reverses direction mid-scroll, immediately reset session lock for instant response
      if (newDir && newDir !== currentDir) {
        currentDir = newDir;
        hasSteppedInCurrentGesture = false;
        accumulatedDelta = 0;
      }

      accumulatedDelta += Math.abs(diff);

      // Refresh the gesture end timeout on every scroll event
      if (gestureTimer) {
        clearTimeout(gestureTimer);
      }
      gestureTimer = setTimeout(() => {
        resetGesture();
      }, gestureEndTimeoutMs);

      // Determine required delta: initial step uses threshold, continuous progression uses continuousThreshold
      const requiredDelta = hasSteppedInCurrentGesture ? continuousThreshold : threshold;

      if (accumulatedDelta >= requiredDelta && currentDir) {
        let changed = false;
        let next = { ...stateRef.current, isDocked: true };

        if (currentDir === 'down') {
          // State 0 (Both Visible) -> State 1 (Toolbar Only at top-0)
          if (stateRef.current.isHeaderVisible) {
            next = { isHeaderVisible: false, isToolbarVisible: true, isDocked: true };
            changed = true;
          }
          // State 1 (Toolbar Only) -> State 2 (Both Hidden)
          else if (stateRef.current.isToolbarVisible) {
            next = { isHeaderVisible: false, isToolbarVisible: false, isDocked: true };
            changed = true;
          }
        } else if (currentDir === 'up') {
          // State 2 (Both Hidden) -> State 1 (Toolbar Only at top-0)
          if (!stateRef.current.isToolbarVisible) {
            next = { isHeaderVisible: false, isToolbarVisible: true, isDocked: true };
            changed = true;
          }
          // State 1 (Toolbar Only) -> State 0 (Both Visible: Header at 0, Toolbar at 16)
          else if (!stateRef.current.isHeaderVisible) {
            next = { isHeaderVisible: true, isToolbarVisible: true, isDocked: true };
            changed = true;
          }
        }

        if (changed) {
          stateRef.current = next;
          setNavState(next);
          hasSteppedInCurrentGesture = true;
          accumulatedDelta = 0;
        }
      }

      lastScrollY = scrollY > 0 ? scrollY : 0;
    };

    let rafId: number | null = null;
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          updateScrollDir();
        });
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      if (gestureTimer) {
        clearTimeout(gestureTimer);
      }
    };
  }, [threshold, continuousThreshold, gestureEndTimeoutMs, topOffset, heroDockSelector, enabled]);

  if (!enabled) {
    return { isHeaderVisible: true, isToolbarVisible: true, isDocked: navState.isDocked };
  }

  return navState;
}
