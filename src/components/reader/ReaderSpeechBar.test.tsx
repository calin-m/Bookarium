import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi } from 'vitest';
import { ReaderSpeechBar, type ReaderSpeechBarProps } from './ReaderSpeechBar';

interface DragInfo {
  offset: { y: number };
  velocity: { y: number };
}

function getMotionDragProps(element: HTMLElement): {
  onDrag: (_e: unknown, info: DragInfo) => void;
  onDragEnd: (_e: unknown, info: DragInfo) => void;
} {
  type FiberNode = {
    memoizedProps?: Record<string, unknown>;
    return?: FiberNode | null;
    alternate?: FiberNode | null;
    stateNode?: { current?: FiberNode } | null;
  };
  const fiberKey = Object.keys(element).find((k) => k.startsWith('__reactFiber$'));
  let fiber = fiberKey
    ? ((element as unknown as Record<string, unknown>)[fiberKey] as FiberNode)
    : null;
  while (fiber && !fiber.memoizedProps?.onDrag) {
    fiber = fiber.return ?? null;
  }
  if (fiber?.alternate?.memoizedProps?.onDrag) {
    let root: FiberNode | null = fiber;
    while (root?.return) {
      root = root.return;
    }
    if (root?.stateNode && 'current' in root.stateNode && root.stateNode.current !== root) {
      fiber = fiber.alternate;
    }
  }
  return {
    onDrag: fiber?.memoizedProps?.onDrag as (_e: unknown, info: DragInfo) => void,
    onDragEnd: fiber?.memoizedProps?.onDragEnd as (_e: unknown, info: DragInfo) => void,
  };
}

const mockVoices: SpeechSynthesisVoice[] = [
  {
    name: 'Microsoft Jenny Natural',
    lang: 'en-US',
    default: true,
    localService: false,
    voiceURI: 'Jenny',
  } as SpeechSynthesisVoice,
  {
    name: 'Microsoft Guy Natural',
    lang: 'en-US',
    default: false,
    localService: false,
    voiceURI: 'Guy',
  } as SpeechSynthesisVoice,
];

describe('ReaderSpeechBar', () => {
  const defaultProps: ReaderSpeechBarProps = {
    isOpen: true,
    onClose: vi.fn(),
    isPlaying: false,
    isPaused: false,
    currentSentenceIndex: 0,
    totalSentences: 10,
    rate: 1.15,
    availableVoices: mockVoices,
    selectedVoice: mockVoices[0],
    onPlay: vi.fn(),
    onPause: vi.fn(),
    onResume: vi.fn(),
    onSkipNext: vi.fn(),
    onSkipPrev: vi.fn(),
    onRateChange: vi.fn(),
    onVoiceChange: vi.fn(),
    theme: 'light',
    bookTitle: 'Pride and Prejudice',
  };

  it('renders null when isOpen is false', () => {
    const { container } = render(<ReaderSpeechBar {...defaultProps} isOpen={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders with elevated z-[10001] stacking context to remain interactive above drawer backdrops', () => {
    render(<ReaderSpeechBar {...defaultProps} />);
    const bar = screen.getByTestId('reader-speech-bar');
    expect(bar).toBeInTheDocument();
    expect(bar.className).toContain('z-[10001]');
  });

  it('renders narration metadata, page coordinates, and progress percentage', () => {
    render(
      <ReaderSpeechBar
        {...defaultProps}
        currentSentenceIndex={4}
        totalSentences={10}
        currentPage={3}
        totalPages={20}
      />
    );
    expect(screen.getByText('Read Aloud')).toBeInTheDocument();
    expect(screen.getByTestId('speech-page-indicator')).toHaveTextContent('• Page 3/20');
    expect(screen.getByText(/5 \/ 10 \(50%\)/)).toBeInTheDocument();
    expect(screen.getByText('Pride and Prejudice')).toBeInTheDocument();
  });

  it('handles play, pause, and resume actions accurately', () => {
    const onPlay = vi.fn();
    const onPause = vi.fn();
    const onResume = vi.fn();

    // Idle state -> click Listen
    const { rerender } = render(
      <ReaderSpeechBar {...defaultProps} isPlaying={false} isPaused={false} onPlay={onPlay} />
    );
    const listenBtn = screen.getByRole('button', { name: 'Play narration' });
    expect(listenBtn).toHaveTextContent('Listen');
    fireEvent.click(listenBtn);
    expect(onPlay).toHaveBeenCalledTimes(1);

    // Playing state -> click Pause
    rerender(
      <ReaderSpeechBar {...defaultProps} isPlaying={true} isPaused={false} onPause={onPause} />
    );
    const pauseBtn = screen.getByRole('button', { name: 'Pause narration' });
    expect(pauseBtn).toHaveTextContent('Pause');
    fireEvent.click(pauseBtn);
    expect(onPause).toHaveBeenCalledTimes(1);

    // Paused state -> click Resume
    rerender(
      <ReaderSpeechBar {...defaultProps} isPlaying={false} isPaused={true} onResume={onResume} />
    );
    const resumeBtn = screen.getByRole('button', { name: 'Play narration' });
    expect(resumeBtn).toHaveTextContent('Resume');
    fireEvent.click(resumeBtn);
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('disables previous sentence button and skips to next sentence at start of text', () => {
    const onSkipNext = vi.fn();

    render(
      <ReaderSpeechBar
        {...defaultProps}
        currentSentenceIndex={0}
        totalSentences={5}
        isPrevDisabled={true}
        isNextDisabled={false}
        onSkipNext={onSkipNext}
      />
    );

    const prevBtn = screen.getByRole('button', { name: 'Previous sentence' });
    const nextBtn = screen.getByRole('button', { name: 'Next sentence' });

    expect(prevBtn).toBeDisabled();
    expect(nextBtn).not.toBeDisabled();

    fireEvent.click(nextBtn);
    expect(onSkipNext).toHaveBeenCalledTimes(1);
  });

  it('disables next sentence button and skips to previous sentence at end of text', () => {
    const onSkipPrev = vi.fn();

    render(
      <ReaderSpeechBar
        {...defaultProps}
        currentSentenceIndex={4}
        totalSentences={5}
        isPrevDisabled={false}
        isNextDisabled={true}
        onSkipPrev={onSkipPrev}
      />
    );

    const nextBtn = screen.getByRole('button', { name: 'Next sentence' });
    const prevBtn = screen.getByRole('button', { name: 'Previous sentence' });

    expect(nextBtn).toBeDisabled();
    expect(prevBtn).not.toBeDisabled();

    fireEvent.click(prevBtn);
    expect(onSkipPrev).toHaveBeenCalledTimes(1);
  });

  it('allows changing voices via dropdown', () => {
    const onVoiceChange = vi.fn();
    render(<ReaderSpeechBar {...defaultProps} onVoiceChange={onVoiceChange} />);

    const select = screen.getByRole('combobox', { name: 'Narrator voice' });
    fireEvent.change(select, { target: { value: 'Guy' } });

    expect(onVoiceChange).toHaveBeenCalledWith('Guy');
  });

  it('renders categorized optgroups for Natural and Standard voices with quality badge', () => {
    const naturalVoice = {
      name: 'Microsoft Jenny Natural',
      lang: 'en-US',
      default: true,
      localService: false,
      voiceURI: 'Jenny',
    } as SpeechSynthesisVoice;
    const standardVoice = {
      name: 'Microsoft David Desktop',
      lang: 'en-US',
      default: false,
      localService: true,
      voiceURI: 'David',
    } as SpeechSynthesisVoice;

    render(
      <ReaderSpeechBar
        {...defaultProps}
        availableVoices={[naturalVoice, standardVoice]}
        naturalVoices={[naturalVoice]}
        standardVoices={[standardVoice]}
      />
    );

    expect(screen.getByRole('group', { name: '🌟 Natural & Neural' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '🔈 Standard Voices' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Jenny Natural \(en-US\) ✨/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /David Desktop \(en-US\)/ })).toBeInTheDocument();
  });

  it('allows selecting speed rates from the popover menu', async () => {
    const user = userEvent.setup();
    const onRateChange = vi.fn();

    render(<ReaderSpeechBar {...defaultProps} onRateChange={onRateChange} rate={1.15} />);

    const speedToggle = screen.getByRole('button', { name: 'Speech rate: 1.15x' });
    await user.click(speedToggle);

    // Click 1.5x preset
    const option15 = screen.getByRole('menuitemradio', { name: '1.5x' });
    await user.click(option15);

    expect(onRateChange).toHaveBeenCalledWith(1.5);
  });

  it('calls onClose when clicking close button', () => {
    const onClose = vi.fn();
    render(<ReaderSpeechBar {...defaultProps} onClose={onClose} />);

    const closeBtn = screen.getByRole('button', { name: 'Close Read Aloud' });
    fireEvent.click(closeBtn);

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('adapts properly to sepia and dark themes across playing and idle states', () => {
    const { rerender } = render(<ReaderSpeechBar {...defaultProps} theme="sepia" isPlaying={true} />);
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();

    rerender(<ReaderSpeechBar {...defaultProps} theme="sepia" isPlaying={false} />);
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();

    // Open speed menu in sepia theme to verify sepia hover classes
    fireEvent.click(screen.getByRole('button', { name: 'Speech rate: 1.15x' }));
    expect(screen.getByRole('menuitemradio', { name: '1.5x' })).toBeInTheDocument();

    rerender(<ReaderSpeechBar {...defaultProps} theme="dark" isPlaying={true} />);
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();

    rerender(<ReaderSpeechBar {...defaultProps} theme="dark" isPlaying={false} />);
    expect(screen.getByTestId('reader-speech-bar')).toBeInTheDocument();
  });

  it('renders with mobile-responsive positioning and WCAG touch target classes', () => {
    render(<ReaderSpeechBar {...defaultProps} />);
    const container = screen.getByTestId('reader-speech-bar');
    expect(container).toHaveClass('fixed');
    expect(container).toHaveClass('z-[10001]');
    expect(container).toHaveClass('left-0');
    expect(container).toHaveClass('right-0');
    expect(container).toHaveClass('mx-auto');

    const closeBtn = screen.getByRole('button', { name: 'Close Read Aloud' });
    expect(closeBtn).toHaveClass('min-w-[36px]');
    expect(closeBtn).toHaveClass('min-h-[36px]');

    const prevBtn = screen.getByRole('button', { name: 'Previous sentence' });
    expect(prevBtn).toHaveClass('min-w-[40px]');
    expect(prevBtn).toHaveClass('min-h-[40px]');
  });

  it('correctly uses UseReaderSpeechReturn facade prop for play, pause, resume, skip, rate, and voice callbacks', () => {
    const play = vi.fn();
    const pause = vi.fn();
    const resume = vi.fn();
    const skipNext = vi.fn();
    const skipPrev = vi.fn();
    const setRate = vi.fn();
    const setVoice = vi.fn();
    const stop = vi.fn();

    const mockSpeechFacade = {
      isSupported: true,
      isPlaying: false,
      isPaused: false,
      currentSentenceIndex: 2,
      totalSentences: 10,
      sentences: [],
      sentenceSpans: [],
      currentSentence: '',
      currentSentenceSpan: null,
      currentSentenceOffsetRatio: 0,
      rate: 1.0,
      availableVoices: mockVoices,
      naturalVoices: [],
      standardVoices: [],
      selectedVoice: null,
      play,
      pause,
      resume,
      stop,
      skipNext,
      skipPrev,
      setRate,
      setVoice,
    };

    const { rerender } = render(
      <ReaderSpeechBar
        speech={mockSpeechFacade}
        isOpen={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/Sentence 3\s*\/\s*10/)).toBeInTheDocument();

    // Play
    fireEvent.click(screen.getByRole('button', { name: 'Play narration' }));
    expect(play).toHaveBeenCalledTimes(1);

    // Skip Next & Prev
    fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }));
    expect(skipNext).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Previous sentence' }));
    expect(skipPrev).toHaveBeenCalledTimes(1);

    // Voice change via facade
    const voiceSelect = screen.getByRole('combobox', { name: 'Narrator voice' });
    fireEvent.change(voiceSelect, { target: { value: 'Guy' } });
    expect(setVoice).toHaveBeenCalledWith('Guy');

    // Rate change via facade
    fireEvent.click(screen.getByRole('button', { name: 'Speech rate: 1x' }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: '1.25x' }));
    expect(setRate).toHaveBeenCalledWith(1.25);

    // Pause via facade when playing
    rerender(
      <ReaderSpeechBar
        speech={{ ...mockSpeechFacade, isPlaying: true }}
        isOpen={true}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pause narration' }));
    expect(pause).toHaveBeenCalledTimes(1);

    // Resume via facade when paused
    rerender(
      <ReaderSpeechBar
        speech={{ ...mockSpeechFacade, isPlaying: false, isPaused: true }}
        isOpen={true}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Play narration' }));
    expect(resume).toHaveBeenCalledTimes(1);
  });

  it('renders expanded card by default and allows manual toggling to minimized mini-pill and back with isolated DOM surfaces', () => {
    render(<ReaderSpeechBar {...defaultProps} />);

    // Default: expanded mode with rounded-2xl and scoped color/shadow transitions (no transition-all corner morphing)
    const expandedCard = screen.getByTestId('speech-bar-expanded');
    expect(expandedCard).toBeInTheDocument();
    expect(expandedCard).toHaveClass('rounded-2xl', 'transition-[background-color,border-color,box-shadow]');
    expect(expandedCard).not.toHaveClass('transition-all');
    expect(screen.queryByTestId('speech-bar-minimized')).not.toBeInTheDocument();

    // Click minimize button
    const minimizeBtn = screen.getByRole('button', { name: 'Minimize narration controls' });
    fireEvent.click(minimizeBtn);

    // Minimized mode is now active on an isolated DOM node with rounded-full capsule geometry
    const minimizedPill = screen.getByTestId('speech-bar-minimized');
    expect(minimizedPill).toBeInTheDocument();
    expect(minimizedPill).not.toBe(expandedCard);
    expect(minimizedPill).toHaveClass('rounded-full', 'transition-[background-color,border-color,box-shadow]');
    expect(minimizedPill).not.toHaveClass('transition-all');
    expect(screen.queryByTestId('speech-bar-expanded')).not.toBeInTheDocument();

    // Minimized mode has essential playback controls and expand button
    const expandBtn = screen.getByRole('button', { name: 'Expand narration controls' });
    expect(expandBtn).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous sentence' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Play narration' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next sentence' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close Read Aloud' })).toBeInTheDocument();

    // Click expand button to restore full card
    fireEvent.click(expandBtn);
    expect(screen.getByTestId('speech-bar-expanded')).toBeInTheDocument();
    expect(screen.queryByTestId('speech-bar-minimized')).not.toBeInTheDocument();
  });

  it('automatically enters minimized mode and docks at the top when isDrawerOpen is true', () => {
    const { rerender } = render(<ReaderSpeechBar {...defaultProps} isDrawerOpen={false} />);

    const containerBefore = screen.getByTestId('reader-speech-bar');
    expect(containerBefore.className).toContain('bottom-');
    expect(screen.getByTestId('speech-bar-expanded')).toBeInTheDocument();

    // Open a reader drawer
    rerender(<ReaderSpeechBar {...defaultProps} isDrawerOpen={true} />);

    const containerAfter = screen.getByTestId('reader-speech-bar');
    expect(containerAfter.className).toContain('top-');
    expect(screen.getByTestId('speech-bar-minimized')).toBeInTheDocument();
    expect(screen.queryByTestId('speech-bar-expanded')).not.toBeInTheDocument();
  });

  it('handles playback toggling, pause, themes, and empty sentence counts inside minimized mode', () => {
    const onPlay = vi.fn();
    const onPause = vi.fn();
    const onSkipNext = vi.fn();
    const onSkipPrev = vi.fn();
    const onClose = vi.fn();

    const { rerender } = render(
      <ReaderSpeechBar
        {...defaultProps}
        isDrawerOpen={true}
        isPlaying={false}
        totalSentences={0}
        bookTitle={undefined}
        theme="sepia"
        onPlay={onPlay}
        onPause={onPause}
        onSkipNext={onSkipNext}
        onSkipPrev={onSkipPrev}
        onClose={onClose}
      />
    );

    expect(screen.getByTestId('speech-bar-minimized')).toBeInTheDocument();
    expect(screen.getByText('Read Aloud')).toBeInTheDocument();

    // Play inside minimized pill
    const playBtn = screen.getByRole('button', { name: 'Play narration' });
    fireEvent.click(playBtn);
    expect(onPlay).toHaveBeenCalledTimes(1);

    // Playing state in minimized mode across sepia, dark, and light themes
    rerender(
      <ReaderSpeechBar
        {...defaultProps}
        isDrawerOpen={true}
        isPlaying={true}
        theme="sepia"
        onPause={onPause}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pause narration' }));
    expect(onPause).toHaveBeenCalledTimes(1);

    rerender(
      <ReaderSpeechBar
        {...defaultProps}
        isDrawerOpen={true}
        isPlaying={true}
        theme="dark"
        onPause={onPause}
      />
    );
    expect(screen.getByRole('button', { name: 'Pause narration' })).toBeInTheDocument();

    rerender(
      <ReaderSpeechBar
        {...defaultProps}
        isDrawerOpen={true}
        isPlaying={true}
        theme="light"
        onSkipNext={onSkipNext}
        onSkipPrev={onSkipPrev}
        onClose={onClose}
      />
    );

    // Skip Next & Prev
    const nextBtn = screen.getByRole('button', { name: 'Next sentence' });
    fireEvent.click(nextBtn);
    expect(onSkipNext).toHaveBeenCalledTimes(1);

    const prevBtn = screen.getByRole('button', { name: 'Previous sentence' });
    fireEvent.click(prevBtn);
    expect(onSkipPrev).toHaveBeenCalledTimes(1);

    // Close from minimized pill
    const closeBtn = screen.getByRole('button', { name: 'Close Read Aloud' });
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('supports drag threshold cues, downward collapse to mini-pill, downward dismiss from mini-pill, upward drawer dismiss, and vertical magnetic snapping', () => {
    const onClose = vi.fn();
    const { rerender } = render(<ReaderSpeechBar {...defaultProps} onClose={onClose} />);

    // 1. Expanded at bottom -> drag down > 80px shows minimize cue and collapses on release without closing
    let dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));
    act(() => {
      dragProps.onDrag(null, { offset: { y: 90 }, velocity: { y: 0 } });
    });
    expect(screen.getByTestId('drag-threshold-cue-minimize')).toHaveTextContent(
      'Release to minimize'
    );

    act(() => {
      dragProps.onDragEnd(null, { offset: { y: 90 }, velocity: { y: 0 } });
    });
    expect(screen.getByTestId('speech-bar-minimized')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // 2. Minimized at bottom -> drag down > 60px shows close cue and calls onClose on release
    dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));
    act(() => {
      dragProps.onDrag(null, { offset: { y: 70 }, velocity: { y: 0 } });
    });
    expect(screen.getByTestId('drag-threshold-cue-close')).toHaveTextContent(
      'Release to stop narration'
    );

    act(() => {
      dragProps.onDragEnd(null, { offset: { y: 70 }, velocity: { y: 0 } });
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    // 3. Expand back to full card and test magnetic vertical snapping to center, top, and bottom
    fireEvent.click(screen.getByRole('button', { name: 'Expand narration controls' }));
    expect(screen.getByTestId('speech-bar-expanded')).toBeInTheDocument();

    dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));
    act(() => {
      dragProps.onDragEnd(null, { offset: { y: -250 }, velocity: { y: 0 } });
    });
    // Now snapped to 'center'; dragging at center clears threshold
    dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));
    act(() => {
      dragProps.onDrag(null, { offset: { y: 30 }, velocity: { y: 0 } });
    });
    expect(screen.queryByTestId('drag-threshold-cue-minimize')).not.toBeInTheDocument();

    // Snap from center to top
    act(() => {
      dragProps.onDragEnd(null, { offset: { y: -260 }, velocity: { y: 0 } });
    });
    // Snap from top back to bottom
    dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));
    act(() => {
      dragProps.onDragEnd(null, { offset: { y: 500 }, velocity: { y: 0 } });
    });

    // 4. Docked above drawer (isDrawerOpen=true) -> upward swipe past -40px dismisses
    onClose.mockClear();
    rerender(<ReaderSpeechBar {...defaultProps} isDrawerOpen={true} onClose={onClose} />);
    dragProps = getMotionDragProps(screen.getByTestId('reader-speech-bar'));

    act(() => {
      dragProps.onDrag(null, { offset: { y: -50 }, velocity: { y: 0 } });
    });
    expect(screen.getByTestId('drag-threshold-cue-close')).toBeInTheDocument();

    // Small upward drag below threshold does not close
    act(() => {
      dragProps.onDragEnd(null, { offset: { y: -10 }, velocity: { y: -20 } });
    });
    expect(onClose).not.toHaveBeenCalled();

    // Upward swipe past threshold closes
    act(() => {
      dragProps.onDragEnd(null, { offset: { y: -55 }, velocity: { y: -400 } });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders optional "Bookmark p. X" jump pill in expanded and minimized modes and hides when docked above drawer or omitted', () => {
    const onStartFromRemoteBookmark = vi.fn();
    const { rerender } = render(
      <ReaderSpeechBar
        {...defaultProps}
        remoteBookmarkPage={7}
        onStartFromRemoteBookmark={onStartFromRemoteBookmark}
      />
    );

    const jumpBtn = screen.getByTestId('speech-start-from-bookmark-btn');
    expect(jumpBtn).toHaveTextContent('Bookmark p. 7');
    fireEvent.click(jumpBtn);
    expect(onStartFromRemoteBookmark).toHaveBeenCalledTimes(1);

    // Minimized mini-pill preserves the remote bookmark CTA
    fireEvent.click(screen.getByRole('button', { name: 'Minimize narration controls' }));
    expect(screen.getByTestId('speech-bar-minimized')).toBeInTheDocument();
    const miniJumpBtn = screen.getByTestId('speech-start-from-bookmark-btn');
    expect(miniJumpBtn).toHaveTextContent('Bookmark p. 7');
    fireEvent.click(miniJumpBtn);
    expect(onStartFromRemoteBookmark).toHaveBeenCalledTimes(2);

    // Docked above drawer hides remote pill cleanly
    rerender(
      <ReaderSpeechBar
        {...defaultProps}
        isDrawerOpen={true}
        remoteBookmarkPage={7}
        onStartFromRemoteBookmark={onStartFromRemoteBookmark}
      />
    );
    expect(screen.queryByTestId('speech-start-from-bookmark-btn')).not.toBeInTheDocument();

    // Omitting remoteBookmarkPage hides pill
    rerender(<ReaderSpeechBar {...defaultProps} isDrawerOpen={false} />);
    expect(screen.queryByTestId('speech-start-from-bookmark-btn')).not.toBeInTheDocument();

    // Toggling isOpen off preserves AnimatePresence clean exit and unmount semantics
    rerender(<ReaderSpeechBar {...defaultProps} isOpen={false} />);
    expect(screen.queryByTestId('reader-speech-bar')).not.toBeInTheDocument();
  });

  it('positions docked top bar clear of header ribbon and desktop right-aligned drawers when isDrawerOpen is true', () => {
    render(<ReaderSpeechBar {...defaultProps} isDrawerOpen={true} />);
    const speechBar = screen.getByTestId('reader-speech-bar');
    expect(speechBar.className).toContain('top-[calc(5.75rem+env(safe-area-inset-top,0px))]');
    expect(speechBar.className).toContain('sm:right-auto');
  });
});
