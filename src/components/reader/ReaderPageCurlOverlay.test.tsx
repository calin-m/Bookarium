import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import { ReaderPageCurlOverlay } from './ReaderPageCurlOverlay';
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
});
