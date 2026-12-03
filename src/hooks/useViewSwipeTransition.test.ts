import type React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useViewSwipeTransition } from './useViewSwipeTransition';

describe('useViewSwipeTransition', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  it('computes slide classes from initial direction, ordered triggers, and instant view resets', () => {
    const order = ['catalog', 'bookshelf', 'favorites'] as const;
    const { result, rerender } = renderHook(
      ({
        dirParam,
        activeView,
      }: {
        dirParam: string | null;
        activeView: (typeof order)[number];
      }) =>
        useViewSwipeTransition({
          initialDirection: null,
          dirParam,
          activeView,
          instantViews: ['catalog'],
          initialTransitioning: true,
          idleTransitionClassName: 'animate-page-turn',
        }),
      { initialProps: { dirParam: null as string | null, activeView: 'catalog' as (typeof order)[number] } }
    );

    expect(result.current.transitionClassName).toBe('animate-page-turn');

    // Ordered transition forward -> animate-view-slide-left
    act(() => {
      result.current.triggerOrderedTransition(order, 'catalog', 'favorites');
    });
    expect(result.current.swipeDirection).toBe('forward');
    expect(result.current.transitionClassName).toBe('animate-view-slide-left');

    // Ordered transition backward -> animate-view-slide-right
    act(() => {
      result.current.triggerOrderedTransition(order, 'favorites', 'bookshelf');
    });
    expect(result.current.swipeDirection).toBe('backward');
    expect(result.current.transitionClassName).toBe('animate-view-slide-right');

    // Moving onto another view then back to an instant view clears transition immediately
    rerender({ dirParam: null, activeView: 'bookshelf' });
    rerender({ dirParam: null, activeView: 'catalog' });
    expect(result.current.isTransitioning).toBe(false);
    expect(result.current.transitionClassName).toBe('');

    // URL ?dir=forward triggers transition
    rerender({ dirParam: 'forward', activeView: 'bookshelf' });
    expect(result.current.swipeDirection).toBe('forward');
    expect(result.current.isTransitioning).toBe(true);
    expect(result.current.transitionClassName).toBe('animate-view-slide-left');
  });

  it('ignores bubbling child animations and cleans up ?dir URL param on own animationEnd', () => {
    const prevHref = window.location.href;
    window.location.href = 'http://localhost:3000/account?tab=profile&dir=backward';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    try {
      const { result } = renderHook(() =>
        useViewSwipeTransition({
          initialDirection: 'backward',
          dirParam: 'backward',
        })
      );

      expect(result.current.transitionClassName).toBe('animate-view-slide-right');

      const stage = document.createElement('div');
      const child = document.createElement('span');

      // Child animation bubbling should not clear parent transition
      act(() => {
        result.current.handleTransitionAnimationEnd({
          target: child,
          currentTarget: stage,
        } as unknown as React.AnimationEvent<HTMLElement>);
      });
      expect(result.current.isTransitioning).toBe(true);

      // Stage's own animationEnd settles state and strips ?dir
      act(() => {
        result.current.handleTransitionAnimationEnd({
          target: stage,
          currentTarget: stage,
        } as unknown as React.AnimationEvent<HTMLElement>);
      });
      expect(result.current.isTransitioning).toBe(false);
      expect(result.current.swipeDirection).toBeNull();
      expect(replaceStateSpy).toHaveBeenCalledWith(
        null,
        '',
        'http://localhost:3000/account?tab=profile'
      );

      // Explicit trigger + clear work directly
      act(() => {
        result.current.triggerDirectionalTransition('forward');
      });
      expect(result.current.transitionClassName).toBe('animate-view-slide-left');
      act(() => {
        result.current.clearTransition();
      });
      expect(result.current.transitionClassName).toBe('');
    } finally {
      replaceStateSpy.mockRestore();
      window.location.href = prevHref;
    }
  });
});
