import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { SpeechTransportControls } from './SpeechTransportControls';

describe('SpeechTransportControls', () => {
  it('renders expanded Play/Resume/Pause labels, disables boundary buttons accurately, and fires transport callbacks', () => {
    const onTogglePlay = vi.fn();
    const onSkipPrev = vi.fn();
    const onSkipNext = vi.fn();

    const { rerender } = render(
      <SpeechTransportControls
        variant="expanded"
        theme="light"
        isPlaying={false}
        isPaused={false}
        currentSentenceIndex={0}
        totalSentences={3}
        isPrevDisabled
        isNextDisabled={false}
        onTogglePlay={onTogglePlay}
        onSkipPrev={onSkipPrev}
        onSkipNext={onSkipNext}
        trailingActions={<button type="button">Close speech</button>}
      />
    );

    expect(screen.getByRole('button', { name: 'Previous sentence' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Play narration' })).toHaveTextContent('Listen');
    expect(screen.getByRole('button', { name: 'Next sentence' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Close speech' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Play narration' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next sentence' }));
    expect(onTogglePlay).toHaveBeenCalledTimes(1);
    expect(onSkipNext).toHaveBeenCalledTimes(1);

    rerender(
      <SpeechTransportControls
        variant="expanded"
        theme="dark"
        isPlaying={false}
        isPaused
        currentSentenceIndex={1}
        totalSentences={3}
        isPrevDisabled={false}
        isNextDisabled={false}
        onTogglePlay={onTogglePlay}
        onSkipPrev={onSkipPrev}
        onSkipNext={onSkipNext}
      />
    );
    expect(screen.getByRole('button', { name: 'Play narration' })).toHaveTextContent('Resume');

    rerender(
      <SpeechTransportControls
        variant="expanded"
        theme="sepia"
        isPlaying
        isPaused={false}
        currentSentenceIndex={2}
        totalSentences={3}
        isPrevDisabled={false}
        isNextDisabled
        onTogglePlay={onTogglePlay}
        onSkipPrev={onSkipPrev}
        onSkipNext={onSkipNext}
      />
    );
    expect(screen.getByRole('button', { name: 'Pause narration' })).toHaveTextContent('Pause');
    expect(screen.getByRole('button', { name: 'Next sentence' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Previous sentence' }));
    expect(onSkipPrev).toHaveBeenCalledTimes(1);
  });

  it('omits verbose Play/Pause text in compact variant while preserving accessible button names', () => {
    render(
      <SpeechTransportControls
        variant="compact"
        theme="dark"
        isPlaying
        isPaused={false}
        currentSentenceIndex={1}
        totalSentences={3}
        isPrevDisabled={false}
        isNextDisabled={false}
        onTogglePlay={vi.fn()}
        onSkipPrev={vi.fn()}
        onSkipNext={vi.fn()}
      />
    );

    const pauseBtn = screen.getByRole('button', { name: 'Pause narration' });
    expect(pauseBtn).toBeInTheDocument();
    expect(pauseBtn.textContent?.trim()).toBe('');
  });
});
