'use client';

import React from 'react';
import { Play, Pause, SkipBack, SkipForward } from 'lucide-react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { cn } from '@/lib/utils';

export interface SpeechTransportControlsProps {
  variant: 'compact' | 'expanded';
  theme: ReaderTheme;
  isPlaying: boolean;
  isPaused: boolean;
  currentSentenceIndex: number;
  totalSentences: number;
  isPrevDisabled: boolean;
  isNextDisabled: boolean;
  onTogglePlay: () => void;
  onSkipPrev: () => void;
  onSkipNext: () => void;
  trailingActions?: React.ReactNode;
}

/**
 * Shared Read Aloud transport control group (`Previous sentence`, `Play/Pause/Resume`, `Next sentence`)
 * supporting both the compact minimized pill and WCAG-sized expanded studio bar.
 */
export const SpeechTransportControls: React.FC<SpeechTransportControlsProps> = ({
  variant,
  theme,
  isPlaying,
  isPaused,
  currentSentenceIndex,
  totalSentences,
  isPrevDisabled,
  isNextDisabled,
  onTogglePlay,
  onSkipPrev,
  onSkipNext,
  trailingActions,
}) => {
  const activeTheme = getReaderTheme(theme);
  const isCompact = variant === 'compact';

  const skipButtonClass = cn(
    isCompact ? 'p-1.5 min-w-[32px] min-h-[32px]' : 'p-2.5 min-w-[40px] min-h-[40px]',
    'flex items-center justify-center rounded-lg border',
    activeTheme.border,
    activeTheme.button,
    'disabled:opacity-30 disabled:pointer-events-none cursor-pointer transition-all active:scale-95'
  );
  const skipIconClass = isCompact ? 'w-3.5 h-3.5' : 'w-4 h-4';
  const playIconClass = isCompact ? 'w-3.5 h-3.5 fill-current' : 'w-4 h-4 fill-current';

  return (
    <div
      className={
        isCompact
          ? 'flex items-center gap-1 shrink-0'
          : 'flex items-center justify-center sm:justify-start gap-1.5 shrink-0'
      }
    >
      <button
        type="button"
        onClick={onSkipPrev}
        disabled={isPrevDisabled && currentSentenceIndex <= 0}
        className={skipButtonClass}
        aria-label="Previous sentence"
        title="Previous sentence"
      >
        <SkipBack className={skipIconClass} />
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        className={cn(
          isCompact
            ? 'px-2.5 py-1.5 min-h-[32px] rounded-lg flex items-center justify-center gap-1 text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer'
            : 'px-4 py-2 min-h-[40px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition-all shadow-xs active:scale-95 cursor-pointer',
          isPlaying
            ? `${activeTheme.activePill} border ${
                theme === 'sepia'
                  ? 'border-[#f59e0b]'
                  : theme === 'dark'
                    ? 'border-primary-400 bg-primary-950/50 text-primary-300 shadow-xs'
                    : 'border-primary-500'
              }`
            : `${activeTheme.button} border ${activeTheme.border}`
        )}
        aria-label={isPlaying ? 'Pause narration' : 'Play narration'}
      >
        {isPlaying ? (
          <>
            <Pause className={playIconClass} />
            {!isCompact && <span>Pause</span>}
          </>
        ) : (
          <>
            <Play className={`${playIconClass} ml-0.5`} />
            {!isCompact && <span>{isPaused ? 'Resume' : 'Listen'}</span>}
          </>
        )}
      </button>

      <button
        type="button"
        onClick={onSkipNext}
        disabled={isNextDisabled && currentSentenceIndex >= totalSentences - 1}
        className={skipButtonClass}
        aria-label="Next sentence"
        title="Next sentence"
      >
        <SkipForward className={skipIconClass} />
      </button>

      {trailingActions}
    </div>
  );
};
