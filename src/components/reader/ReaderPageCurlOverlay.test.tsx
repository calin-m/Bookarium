import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { motionValue } from 'framer-motion';
import {
  ReaderPageCurlOverlay,
  computeCurlGeometryPaths,
  computeCurlFlapOpacity,
} from './ReaderPageCurlOverlay';
import { READER_PAGE_TRANSITION_CONFIG } from '@/config/reader-config';

describe('ReaderPageCurlOverlay', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders forward and backward diagonal peel overlays with theme paper palettes and scroll alignment', () => {
    const { rerender } = render(
      <ReaderPageCurlOverlay
        direction={1}
        theme="light"
        fontFamily="serif"
        fontSize={18}
        lineHeight={1.75}
        brightness={75}
        surfaceClassName="bg-[#fcfbf9] text-[#1a1a1a]"
        outgoingScrollTop={240}
        columnWidthClass="max-w-5xl"
        articlePaddingClass="px-5"
        variant="reader"
      >
        <p>Outgoing light page prose</p>
      </ReaderPageCurlOverlay>
    );

    const forwardOverlay = screen.getByTestId('reader-3d-flip-leaf');
    expect(forwardOverlay).toHaveAttribute('aria-hidden', 'true');
    expect(forwardOverlay).toHaveAttribute('data-flip-direction', 'forward');
    expect(forwardOverlay).toHaveAttribute('data-curl-mode', 'diagonal-peel');
    expect(forwardOverlay).toHaveTextContent('Outgoing light page prose');

    // Reader variant isolates vertical scroll offset cleanly without double-applying main brightness
    const innerContainer = screen.getByText('Outgoing light page prose').parentElement;
    expect(innerContainer?.style.transform).toBe('translateY(-240px)');
    expect(innerContainer?.style.filter).toBe('');

    const flapForward = screen.getByTestId('reader-curl-flap');
    expect(flapForward.style.backgroundColor).toBe('rgb(242, 236, 225)');

    // Sepia backward curl renders underlay id and sepia reverse paper tint
    rerender(
      <ReaderPageCurlOverlay
        direction={-1}
        theme="sepia"
        fontFamily="sans"
        fontSize={20}
        lineHeight={1.6}
        brightness={100}
        surfaceClassName="bg-[#2b1d16] text-[#fef6eb]"
        variant="reader"
      >
        <p>Outgoing sepia prose</p>
      </ReaderPageCurlOverlay>
    );

    const backwardOverlay = screen.getByTestId('reader-3d-flip-underlay');
    expect(backwardOverlay).toHaveAttribute('data-flip-direction', 'backward');
    expect(screen.getByTestId('reader-curl-flap').style.backgroundColor).toBe('rgb(57, 38, 29)');

    // Specimen variant applies rounded container clipping and brightness filter for account preview
    rerender(
      <ReaderPageCurlOverlay
        direction={1}
        theme="dark"
        fontFamily="mono"
        fontSize={16}
        lineHeight={1.5}
        brightness={75}
        surfaceClassName="bg-[#12161f] text-[#e2e8f0]"
        variant="specimen"
      >
        <p>Specimen preview quote</p>
      </ReaderPageCurlOverlay>
    );

    const specimenOverlay = screen.getByTestId('reader-3d-flip-leaf');
    expect(specimenOverlay).toHaveClass('rounded-xl');
    const specimenInner = screen.getByText('Specimen preview quote').parentElement;
    expect(specimenInner?.style.filter).toBe('brightness(0.75)');
    expect(screen.getByTestId('reader-curl-flap').style.backgroundColor).toBe('rgb(25, 32, 45)');
  });

  it('invokes onComplete once curl duration finishes and cancels cleanly on unmount', () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();

    const { unmount } = render(
      <ReaderPageCurlOverlay
        direction={1}
        theme="light"
        fontFamily="serif"
        fontSize={18}
        lineHeight={1.75}
        surfaceClassName="bg-[#fcfbf9]"
        onComplete={onComplete}
      >
        <p>Timed curl page</p>
      </ReaderPageCurlOverlay>
    );

    act(() => {
      vi.advanceTimersByTime(READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 100);
    });
    expect(onComplete).toHaveBeenCalledTimes(1);

    // Unmounting mid-curl does not fire late completion callbacks
    const onLateComplete = vi.fn();
    const second = render(
      <ReaderPageCurlOverlay
        direction={-1}
        theme="light"
        fontFamily="serif"
        fontSize={18}
        lineHeight={1.75}
        surfaceClassName="bg-[#fcfbf9]"
        onComplete={onLateComplete}
      >
        <p>Unmounted early</p>
      </ReaderPageCurlOverlay>
    );
    second.unmount();
    act(() => {
      vi.advanceTimersByTime(READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 100);
    });
    expect(onLateComplete).not.toHaveBeenCalled();

    unmount();
  });

  it('biases fold geometry by vertical anchorY, supports incoming-unfurl mode, and defers lifecycle when externalProgress is provided', () => {
    // Top touch (anchorY=0.1) leads top fold point further left than bottom fold point; bottom touch (0.9) reverses skew
    const topPeel = computeCurlGeometryPaths(0.5, 0.1, 1, 'outgoing-peel');
    const bottomPeel = computeCurlGeometryPaths(0.5, 0.9, 1, 'outgoing-peel');
    const extractFirstLastX = (polygon: string) => {
      const nums = Array.from(polygon.matchAll(/(-?\d+(?:\.\d+)?)%/g)).map((m) => Number(m[1]));
      return { topX: nums[2], botX: nums[8] };
    };
    const topCoords = extractFirstLastX(topPeel.sheetClipPath);
    const botCoords = extractFirstLastX(bottomPeel.sheetClipPath);
    expect(topCoords.topX).toBeLessThan(topCoords.botX);
    expect(botCoords.botX).toBeLessThan(botCoords.topX);

    // Incoming-unfurl backward sweeps left-to-right from 0%
    const incomingMid = computeCurlGeometryPaths(0.45, 0.7, -1, 'incoming-unfurl');
    expect(incomingMid.sheetClipPath).toContain('0% 0%');

    // External MotionValues drive scrub overlay without auto-firing onComplete
    vi.useFakeTimers();
    const externalProgress = motionValue(0.35);
    const externalAnchorY = motionValue(0.2);
    const onComplete = vi.fn();

    render(
      <ReaderPageCurlOverlay
        direction={1}
        curlBehavior="outgoing-peel"
        externalProgress={externalProgress}
        externalAnchorY={externalAnchorY}
        theme="light"
        fontFamily="serif"
        fontSize={18}
        lineHeight={1.75}
        surfaceClassName="bg-[#fcfbf9]"
        outgoingBookmarkRow={5}
        underlayBookmarkRow={9}
        underlayContent={<p>Pre-rendered next page underlay</p>}
        onComplete={onComplete}
      >
        <p>Current peeling sheet</p>
      </ReaderPageCurlOverlay>
    );

    const overlay = screen.getByTestId('reader-3d-flip-leaf');
    expect(overlay).toHaveAttribute('data-curl-mode', 'diagonal-peel-scrub');
    expect(overlay).toHaveAttribute('data-curl-behavior', 'outgoing-peel');
    expect(overlay).toHaveClass('isolate');

    // Stacking context isolation guarantees underlayContent (z-0 isolate) cannot paint inner z-10 prose above sheet (z-10) or flap (z-20)
    const underlayEl = screen.getByTestId('reader-curl-underlay');
    const sheetEl = screen.getByTestId('reader-curl-sheet');
    const flapOuterEl = screen.getByTestId('reader-curl-flap').parentElement as HTMLElement;
    expect(underlayEl).toHaveTextContent('Pre-rendered next page underlay');
    expect(underlayEl).toHaveClass('z-0', 'isolate');
    expect(sheetEl).toHaveClass('z-10', 'isolate');
    expect(flapOuterEl).toHaveClass('z-20');

    // Reverse paper flap remains 100% opaque across active turn progression (0.01..0.99) so prose never bleeds through
    expect(computeCurlFlapOpacity(0)).toBe(0);
    expect(computeCurlFlapOpacity(0.01)).toBe(1);
    expect(computeCurlFlapOpacity(0.5)).toBe(1);
    expect(computeCurlFlapOpacity(0.95)).toBe(1);
    expect(computeCurlFlapOpacity(1)).toBe(0);

    // Verify sub-pixel seam overlap on both forward and backward outgoing-peel polygons prevents hairline bleed
    const forwardSheetCoords = Array.from(topPeel.sheetClipPath.matchAll(/(-?\d+(?:\.\d+)?)%/g)).map(
      (m) => Number(m[1])
    );
    const forwardFlapCoords = Array.from(topPeel.flapClipPath.matchAll(/(-?\d+(?:\.\d+)?)%/g)).map(
      (m) => Number(m[1])
    );
    expect(forwardSheetCoords[2]).toBeGreaterThan(forwardFlapCoords[0]);
    expect(forwardSheetCoords[2]).toBeLessThanOrEqual(forwardFlapCoords[2]);

    const backwardOutgoing = computeCurlGeometryPaths(0.5, 0.2, -1, 'outgoing-peel');
    const backwardSheetCoords = Array.from(
      backwardOutgoing.sheetClipPath.matchAll(/(-?\d+(?:\.\d+)?)%/g)
    ).map((m) => Number(m[1]));
    const backwardFlapCoords = Array.from(
      backwardOutgoing.flapClipPath.matchAll(/(-?\d+(?:\.\d+)?)%/g)
    ).map((m) => Number(m[1]));
    expect(backwardSheetCoords[0]).toBeLessThan(backwardFlapCoords[2]);
    expect(backwardSheetCoords[0]).toBeGreaterThanOrEqual(backwardFlapCoords[0]);

    act(() => {
      vi.advanceTimersByTime(READER_PAGE_TRANSITION_CONFIG.FLIP_DURATION_MS + 200);
    });
    expect(onComplete).not.toHaveBeenCalled();
  });
});
