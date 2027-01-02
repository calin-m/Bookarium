'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Headphones,
  Bookmark,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import type { UseReaderSpeechReturn } from '@/hooks/reader/useReaderSpeech';
import { cn } from '@/lib/utils';
import { motionTokens } from '@/components/motion/motion-config';
import { SpeechTransportControls } from './SpeechTransportControls';
import { SpeechVoiceAndSpeedControls } from './SpeechVoiceAndSpeedControls';

export interface ReaderSpeechBarProps {
  speech?: UseReaderSpeechReturn;
  isSupported?: boolean;
  isOpen: boolean;
  onClose: () => void;
  isDrawerOpen?: boolean;
  isPlaying?: boolean;
  isPaused?: boolean;
  currentSentenceIndex?: number;
  totalSentences?: number;
  rate?: number;
  availableVoices?: SpeechSynthesisVoice[];
  naturalVoices?: SpeechSynthesisVoice[];
  standardVoices?: SpeechSynthesisVoice[];
  selectedVoice?: SpeechSynthesisVoice | null;
  onPlay?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onSkipNext?: () => void;
  onSkipPrev?: () => void;
  onRateChange?: (rate: number) => void;
  onVoiceChange?: (voiceURI: string) => void;
  theme?: ReaderTheme;
  bookTitle?: string;
  currentPage?: number;
  totalPages?: number;
  isPrevDisabled?: boolean;
  isNextDisabled?: boolean;
  remoteBookmarkPage?: number;
  onStartFromRemoteBookmark?: () => void;
}

/**
 * Floating Read Aloud narration control capsule supporting expanded studio controls,
 * minimized drawer-aware mini-pill mode, drag-snap positioning, and an optional
 * contextual remote bookmark jump pill (`"Bookmark p. X"`).
 */
export const ReaderSpeechBar: React.FC<ReaderSpeechBarProps> = ({
  speech,
  isSupported = speech?.isSupported ?? true,
  isOpen,
  onClose,
  isDrawerOpen = false,
  isPlaying = speech?.isPlaying ?? false,
  isPaused = speech?.isPaused ?? false,
  currentSentenceIndex = speech?.currentSentenceIndex ?? 0,
  totalSentences = speech?.totalSentences ?? 0,
  rate = speech?.rate ?? 1.0,
  availableVoices = speech?.availableVoices ?? [],
  naturalVoices = speech?.naturalVoices ?? [],
  standardVoices = speech?.standardVoices ?? [],
  selectedVoice = speech?.selectedVoice ?? null,
  onPlay = () => speech?.play(),
  onPause = () => speech?.pause(),
  onResume = () => speech?.resume(),
  onSkipNext = () => speech?.skipNext(),
  onSkipPrev = () => speech?.skipPrev(),
  onRateChange = (r) => speech?.setRate(r),
  onVoiceChange = (v) => speech?.setVoice(v),
  theme = 'light',
  bookTitle,
  currentPage,
  totalPages,
  isPrevDisabled = false,
  isNextDisabled = false,
  remoteBookmarkPage,
  onStartFromRemoteBookmark,
}) => {
  const [isUserMinimized, setIsUserMinimized] = useState(false);
  const [snapPosition, setSnapPosition] = useState<'bottom' | 'center' | 'top'>('bottom');
  const [isThresholdReached, setIsThresholdReached] = useState(false);
  const activeTheme = getReaderTheme(theme);

  // Context-aware state: drawer opens -> automatically collapses into mini-pill
  const isEffectiveMinimized = isDrawerOpen || isUserMinimized;
  const hasRemoteBookmarkJump = Boolean(
    !isDrawerOpen &&
      remoteBookmarkPage !== undefined &&
      remoteBookmarkPage > 0 &&
      onStartFromRemoteBookmark
  );

  const handleTogglePlay = () => {
    if (isPlaying) {
      onPause();
    } else if (isPaused) {
      onResume();
    } else {
      onPlay();
    }
  };

  const progressPercent =
    totalSentences > 0 ? Math.round(((currentSentenceIndex + 1) / totalSentences) * 100) : 0;

  // Calculate vertical snap offsets
  const getSnapOffset = () => {
    if (isDrawerOpen) return 0;
    if (typeof window === 'undefined') {
      return snapPosition === 'top' ? -480 : snapPosition === 'center' ? -220 : 0;
    }
    const h = window.innerHeight;
    if (snapPosition === 'top') return -Math.round(Math.min(h * 0.70, 520));
    if (snapPosition === 'center') return -Math.round(Math.min(h * 0.35, 260));
    return 0;
  };

  const dragTopLimit =
    typeof window !== 'undefined' ? -Math.max(window.innerHeight - 180, 200) : -450;

  const statusAnnouncement = !isSupported
    ? 'Read Aloud is not supported in this browser.'
    : isPlaying
      ? totalSentences > 0
        ? `Playing sentence ${currentSentenceIndex + 1} of ${totalSentences}`
        : 'Read Aloud playing'
      : isPaused
        ? 'Read Aloud paused'
        : '';

  return (
    <AnimatePresence>
      {isOpen && (
      <motion.aside
        key="reader-speech-bar"
        initial={{ opacity: 0, y: isDrawerOpen ? -20 : 24, scale: 0.98 }}
        animate={{
          opacity: 1,
          y: getSnapOffset(),
          scale: 1,
        }}
        exit={{ opacity: 0, y: isDrawerOpen ? -20 : 24, scale: 0.98 }}
        transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
        drag="y"
        dragConstraints={{
          top: isDrawerOpen ? 0 : dragTopLimit,
          bottom: 0,
        }}
        dragElastic={{ top: 0.2, bottom: 0.35 }}
        onDrag={(_e, info) => {
          if (isDrawerOpen) {
            setIsThresholdReached(info.offset.y < -40);
            return;
          }
          if (snapPosition === 'bottom') {
            if (isEffectiveMinimized) {
              setIsThresholdReached(info.offset.y > 60);
            } else {
              setIsThresholdReached(info.offset.y > 80);
            }
          } else {
            setIsThresholdReached(false);
          }
        }}
        onDragEnd={(_e, info) => {
          setIsThresholdReached(false);

          if (isDrawerOpen) {
            // When docked at top above drawer, swiping up past threshold dismisses
            if (info.offset.y < -40 || info.velocity.y < -300) {
              onClose();
            }
            return;
          }

          // At bottom resting position: Android-style threshold confirmation gestures
          if (snapPosition === 'bottom') {
            if (isEffectiveMinimized) {
              // In Minimized Mini-Pill: pulling down past 60px dismisses and stops audio
              if (info.offset.y > 60 || info.velocity.y > 400) {
                onClose();
                return;
              }
            } else {
              // In Expanded Card: pulling down past 80px collapses into mini-pill (NEVER closes audio)
              if (info.offset.y > 80 || info.velocity.y > 500) {
                setIsUserMinimized(true);
                return;
              }
            }
          }

          // Evaluate magnetic vertical snapping for top / center / bottom
          const currentY = getSnapOffset() + info.offset.y;
          const h = typeof window !== 'undefined' ? window.innerHeight : 800;
          const centerTarget = -Math.round(Math.min(h * 0.35, 260));
          const topTarget = -Math.round(Math.min(h * 0.70, 520));

          const distBottom = Math.abs(currentY - 0);
          const distCenter = Math.abs(currentY - centerTarget);
          const distTop = Math.abs(currentY - topTarget);

          if (distTop < distCenter && distTop < distBottom) {
            setSnapPosition('top');
          } else if (distCenter < distBottom) {
            setSnapPosition('center');
          } else {
            setSnapPosition('bottom');
          }
        }}
        className={cn(
          'fixed left-0 right-0 mx-auto z-[10001] w-[calc(100%-1.5rem)] sm:w-[calc(100%-2rem)] max-w-xl pointer-events-auto touch-pan-y',
          isDrawerOpen
            ? 'top-[calc(5.75rem+env(safe-area-inset-top,0px))] sm:mx-0 sm:left-6 md:left-8 sm:right-auto sm:w-[min(calc(100%-27rem),32rem)]'
            : 'bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] md:bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:landscape:bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))]'
        )}
        aria-label="Read Aloud Narration Controls"
        data-testid="reader-speech-bar"
      >
        <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {statusAnnouncement}
        </span>
        {!isSupported ? (
          <div
            role="status"
            data-testid="speech-unsupported-notice"
            className={cn(
              'w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-md text-xs font-mono',
              activeTheme.drawerBg,
              activeTheme.border
            )}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Headphones className={cn('w-4 h-4 shrink-0', activeTheme.iconAccent)} aria-hidden="true" />
              <span>Read Aloud is not supported in this browser.</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Read Aloud"
              className={cn(
                'p-1.5 min-w-7 min-h-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0',
                activeTheme.drawerHover
              )}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        ) : (
        <AnimatePresence initial={false} mode="wait">
          {isEffectiveMinimized ? (
            /* ========================================================================= */
            /* MINIMIZED MINI-PILL MODE (~44px Floating Audio Capsule)                   */
            /* ========================================================================= */
            <motion.div
              key="speech-minimized"
              initial={{ opacity: 0, scale: 0.97, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 4 }}
              transition={{ duration: 0.11, ease: motionTokens.ease.smooth }}
              className="flex flex-col items-center gap-1.5"
            >
              <div
                data-testid="speech-bar-minimized"
                className={cn(
                  'w-full flex items-center justify-between gap-2 px-3 py-1.5 sm:py-2 rounded-full border shadow-2xl backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-200',
                  activeTheme.drawerBg,
                  activeTheme.border,
                  isThresholdReached && 'ring-2 ring-red-500/50 border-red-500/60 shadow-red-500/20'
                )}
              >
              {/* Headphones Icon & Compact Text */}
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors',
                    isPlaying
                      ? 'bg-primary/15 animate-pulse motion-reduce:animate-none'
                      : theme === 'sepia'
                      ? 'bg-[#402a1d]'
                      : 'bg-stone-100 dark:bg-stone-800',
                    isThresholdReached && 'bg-red-500/15'
                  )}
                >
                  <Headphones
                    className={cn(
                      'w-3.5 h-3.5',
                      isThresholdReached ? 'text-red-500' : activeTheme.iconAccent
                    )}
                  />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-nowrap">
                    <span className="text-xs font-serif font-bold truncate max-w-[100px] sm:max-w-[180px]" title={bookTitle || 'Read Aloud'}>
                      {bookTitle || 'Read Aloud'}
                    </span>
                    {totalSentences > 0 && (
                      <span className={cn('text-[10px] font-mono shrink-0', activeTheme.textMuted)}>
                        • {currentSentenceIndex + 1}/{totalSentences} ({progressPercent}%)
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Compact Audio Controls Row */}
              <SpeechTransportControls
                variant="compact"
                theme={theme}
                isPlaying={isPlaying}
                isPaused={isPaused}
                currentSentenceIndex={currentSentenceIndex}
                totalSentences={totalSentences}
                isPrevDisabled={isPrevDisabled}
                isNextDisabled={isNextDisabled}
                onTogglePlay={handleTogglePlay}
                onSkipPrev={onSkipPrev}
                onSkipNext={onSkipNext}
                trailingActions={
                  <>
                    {hasRemoteBookmarkJump && (
                      <button
                        type="button"
                        data-testid="speech-start-from-bookmark-btn"
                        onClick={onStartFromRemoteBookmark}
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-1 min-h-[30px] rounded-full border text-[10px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0',
                          activeTheme.button,
                          activeTheme.border
                        )}
                        aria-label={`Jump to bookmark on page ${remoteBookmarkPage} and listen`}
                        title={`Start narration from Bookmark p. ${remoteBookmarkPage}`}
                      >
                        <Bookmark className={cn('w-3 h-3 shrink-0', activeTheme.iconAccent)} />
                        <span>Bookmark p. {remoteBookmarkPage}</span>
                      </button>
                    )}

                    {/* Expand to Full Card Button */}
                    <button
                      type="button"
                      onClick={() => setIsUserMinimized(false)}
                      className={cn(
                        'p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0',
                        activeTheme.drawerHover
                      )}
                      aria-label="Expand narration controls"
                      title="Expand full narration controls"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>

                    {/* Close Button */}
                    <button
                      type="button"
                      onClick={onClose}
                      className={cn(
                        'p-1.5 min-w-[32px] min-h-[32px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0',
                        activeTheme.drawerHover
                      )}
                      aria-label="Close Read Aloud"
                      title="Close Read Aloud"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </>
                }
              />
            </div>

            {/* Android-style Dismiss Confirmation Cue Badge */}
            <AnimatePresence>
              {isThresholdReached && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="flex items-center justify-center gap-1.5 px-3 py-0.5 rounded-full bg-red-500/15 border border-red-500/30 text-[10px] font-mono font-semibold text-red-700 dark:text-red-400 sepia:text-red-300 backdrop-blur-xs shadow-xs"
                  data-testid="drag-threshold-cue-close"
                >
                  <X className="w-3 h-3" />
                  <span>Release to stop narration</span>
                </motion.div>
              )}
            </AnimatePresence>
            </motion.div>
          ) : (
            /* ========================================================================= */
            /* EXPANDED FULL CARD MODE (Default Full Controls & Pitch/Speed)             */
            /* ========================================================================= */
            <motion.div
              key="speech-expanded"
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 6 }}
              transition={{ duration: 0.11, ease: motionTokens.ease.smooth }}
              className="flex flex-col items-center gap-1.5"
            >
              <div
                data-testid="speech-bar-expanded"
                className={cn(
                  'w-full border shadow-2xl rounded-2xl p-2.5 sm:p-4 space-y-2 sm:space-y-3 backdrop-blur-md transition-[background-color,border-color,box-shadow] duration-200',
                  activeTheme.drawerBg,
                  activeTheme.border,
                  isThresholdReached && 'ring-2 ring-primary/50 border-primary/60 shadow-primary/20'
                )}
              >
              {/* Drag Handle for Vertical Snapping & Dismiss */}
              <div
                className="flex justify-center -mt-1 -mb-1 py-1 cursor-grab active:cursor-grabbing"
                aria-hidden="true"
              >
                <div
                  className={cn(
                    'w-10 h-1.5 rounded-full transition-all duration-200',
                    isThresholdReached
                      ? 'bg-primary w-14 opacity-100'
                      : 'bg-stone-300 dark:bg-stone-700 sepia:bg-[#5c4030] opacity-60 hover:opacity-100'
                  )}
                />
              </div>

              {/* Top Metadata Header with Minimize and Close Buttons */}
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={cn(
                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0',
                      isPlaying
                        ? 'bg-primary/15 animate-pulse motion-reduce:animate-none'
                        : theme === 'sepia'
                        ? 'bg-[#402a1d]'
                        : 'bg-stone-100 dark:bg-stone-800'
                    )}
                  >
                    <Headphones className={cn('w-3.5 h-3.5', activeTheme.iconAccent)} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-serif font-bold truncate">Read Aloud</span>
                      {currentPage !== undefined && totalPages !== undefined && (
                        <span className={cn('text-[10px] font-mono', activeTheme.textMuted)} data-testid="speech-page-indicator">
                          • Page {currentPage}/{totalPages}
                        </span>
                      )}
                      {totalSentences > 0 && (
                        <span className={cn('text-[10px] font-mono', activeTheme.textMuted)}>
                          • Sentence {currentSentenceIndex + 1} / {totalSentences} ({progressPercent}%)
                        </span>
                      )}
                    </div>
                    {bookTitle && (
                      <p className={cn('text-[10px] truncate max-w-[200px] sm:max-w-[280px]', activeTheme.textMuted)} title={bookTitle}>
                        {bookTitle}
                      </p>
                    )}
                  </div>
                </div>

                {/* Action Buttons: Remote Bookmark Pill, Minimize & Close */}
                <div className="flex items-center gap-1 shrink-0">
                  {hasRemoteBookmarkJump && (
                    <button
                      type="button"
                      data-testid="speech-start-from-bookmark-btn"
                      onClick={onStartFromRemoteBookmark}
                      className={cn(
                        'inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] rounded-full border text-[11px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0',
                        activeTheme.button,
                        activeTheme.border
                      )}
                      aria-label={`Jump to bookmark on page ${remoteBookmarkPage} and listen`}
                      title={`Start narration from Bookmark p. ${remoteBookmarkPage}`}
                    >
                      <Bookmark className={cn('w-3 h-3 shrink-0', activeTheme.iconAccent)} />
                      <span>Bookmark p. {remoteBookmarkPage}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsUserMinimized(true)}
                    className={cn(
                      'p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0',
                      activeTheme.drawerHover
                    )}
                    aria-label="Minimize narration controls"
                    title="Minimize to mini-player"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onClose}
                    className={cn(
                      'p-2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0',
                      activeTheme.drawerHover
                    )}
                    aria-label="Close Read Aloud"
                    title="Close Read Aloud"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Linear Progress Bar */}
              <div
                role="progressbar"
                aria-label="Read aloud progress"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                className={cn(
                  'w-full h-1 rounded-full overflow-hidden',
                  theme === 'sepia' ? 'bg-[#462e22]' : 'bg-stone-200 dark:bg-stone-800'
                )}
              >
                <div
                  className={cn(
                    'h-full transition-all duration-300',
                    theme === 'sepia' ? 'bg-amber-500' : 'bg-primary-600 dark:bg-primary-500'
                  )}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Primary Controls Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
                <SpeechTransportControls
                  variant="expanded"
                  theme={theme}
                  isPlaying={isPlaying}
                  isPaused={isPaused}
                  currentSentenceIndex={currentSentenceIndex}
                  totalSentences={totalSentences}
                  isPrevDisabled={isPrevDisabled}
                  isNextDisabled={isNextDisabled}
                  onTogglePlay={handleTogglePlay}
                  onSkipPrev={onSkipPrev}
                  onSkipNext={onSkipNext}
                />

                <SpeechVoiceAndSpeedControls
                  theme={theme}
                  rate={rate}
                  availableVoices={availableVoices}
                  naturalVoices={naturalVoices}
                  standardVoices={standardVoices}
                  selectedVoice={selectedVoice}
                  onVoiceChange={onVoiceChange}
                  onRateChange={onRateChange}
                />
              </div>
            </div>

            {/* Android-style Minimize Confirmation Cue Badge */}
            <AnimatePresence>
              {isThresholdReached && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.95 }}
                  transition={{ duration: 0.15 }}
                  className="flex items-center justify-center gap-1.5 px-3 py-0.5 rounded-full bg-primary/15 border border-primary/30 text-[10px] font-mono font-semibold text-primary backdrop-blur-xs shadow-xs"
                  data-testid="drag-threshold-cue-minimize"
                >
                  <ChevronDown className="w-3 h-3" />
                  <span>Release to minimize</span>
                </motion.div>
              )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
        )}
      </motion.aside>
      )}
    </AnimatePresence>
  );
};
