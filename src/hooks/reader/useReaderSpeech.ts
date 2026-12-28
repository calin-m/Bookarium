'use client';

/**
 * @module src/hooks/reader/useReaderSpeech
 * @scope Browser-native Web Speech synthesis (`speechSynthesis`) synchronized with `BookReaderClient.tsx` (`formatReaderDisplayContent` / active `richPagination` prose alignment), keeping live sentence/callback/page-text refs commit-synchronized via `useLayoutEffect` (`prevTextRef` page/text-change reconciliation, defensive `prevTextRef.current = textRef.current` in `play()`, synchronous `isPausedRef`/`isPlayingRef` updates inside `resume()`, async `defaultRate` override guard, memoized return object, and `useLayoutEffect` viewport metrics registration in `ReaderSurface.tsx`) while pinning `activeUtteranceRef` against GC, sub-splitting `> 240`-char Victorian clauses along natural punctuation (`MAX_SPEECH_UTTERANCE_CHARS`), skipping `cancel()` on natural `onend` transitions, retrying once with `selectBestLocalFallbackVoice` on `network`/`synthesis-failed` errors, applying late-hydrated `preferredVoiceURI` until explicit user override, reconciling background stalls on `visibilitychange`, using `addEventListener('voiceschanged')` with fallback, deduplicating unchanged `populateVoices` updates, and exposing memoized `sentenceSpans`, `currentSentenceSpan`, and `currentSentenceOffsetRatio` for canonical highlight tracking with auto-page advance.
 */

import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import {
  isNaturalVoice,
  normalizeSpeechLang,
  isVoiceLanguageCompatible,
  sortVoicesByQuality,
  resolveBestVoice,
  selectBestLocalFallbackVoice,
  segmentTextIntoSentenceSpans,
  type SpeechSentenceSpan,
} from '@/lib/speech-utils';

export interface UseReaderSpeechOptions {
  text: string;
  bookTitle?: string;
  bookAuthor?: string;
  language?: string;
  defaultRate?: number;
  preferredVoiceURI?: string | null;
  onRateChange?: (rate: number) => void;
  onVoiceChange?: (voiceURI: string | null) => void;
  onPageComplete?: () => void;
  onNextPage?: () => void;
  onPreviousPage?: () => void;
}

export interface UseReaderSpeechReturn {
  isSupported: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  currentSentenceIndex: number;
  totalSentences: number;
  sentences: string[];
  sentenceSpans: SpeechSentenceSpan[];
  currentSentence: string;
  currentSentenceSpan: SpeechSentenceSpan | null;
  currentSentenceOffsetRatio: number;
  rate: number;
  availableVoices: SpeechSynthesisVoice[];
  naturalVoices: SpeechSynthesisVoice[];
  standardVoices: SpeechSynthesisVoice[];
  selectedVoice: SpeechSynthesisVoice | null;
  play: (startIndex?: number) => void;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  skipNext: () => void;
  skipPrev: () => void;
  setRate: (rate: number) => void;
  setVoice: (voice: SpeechSynthesisVoice | string) => void;
}

/**
 * Cleanly splits text into sentence segments using punctuation boundaries
 * while preserving dialogue quotes and avoiding Chromium timeout issues.
 */
export function segmentTextIntoSentences(rawText: string): string[] {
  return segmentTextIntoSentenceSpans(rawText).map((span) => span.text);
}

export {
  isNaturalVoice,
  normalizeSpeechLang,
  isVoiceLanguageCompatible,
  sortVoicesByQuality,
  resolveBestVoice,
  segmentTextIntoSentenceSpans,
  type SpeechSentenceSpan,
};

interface VoicePartitions {
  sorted: SpeechSynthesisVoice[];
  natural: SpeechSynthesisVoice[];
  standard: SpeechSynthesisVoice[];
  best: SpeechSynthesisVoice | null;
}

function areVoicePartitionsEqual(a: VoicePartitions, b: VoicePartitions): boolean {
  if ((a.best?.voiceURI ?? null) !== (b.best?.voiceURI ?? null)) {
    return false;
  }
  if (a.sorted.length !== b.sorted.length) {
    return false;
  }
  for (let i = 0; i < a.sorted.length; i += 1) {
    if (
      a.sorted[i]?.voiceURI !== b.sorted[i]?.voiceURI ||
      a.sorted[i]?.name !== b.sorted[i]?.name
    ) {
      return false;
    }
  }
  return true;
}

function computeVoicePartitions(language: string, preferredVoiceURI?: string | null): VoicePartitions {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { sorted: [], natural: [], standard: [], best: null };
  }
  const raw = window.speechSynthesis.getVoices();
  if (raw.length === 0) {
    return { sorted: [], natural: [], standard: [], best: null };
  }
  const sorted = sortVoicesByQuality(raw, language);
  const compatible = sorted.filter((v) => isVoiceLanguageCompatible(v, language));
  const activePool = compatible.length > 0 ? compatible : sorted;
  const natural = activePool.filter(isNaturalVoice);
  const standard = activePool.filter((v) => !isNaturalVoice(v));
  const best = resolveBestVoice(raw, preferredVoiceURI, language);
  return { sorted: activePool, natural, standard, best };
}

/**
 * Headless speech synthesis hook providing offline text-to-speech, sentence-span
 * segmentation with raw character offset ratios for canonical highlight disambiguation,
 * natural voice prioritization, and MediaSession controls.
 */
export function useReaderSpeech({
  text,
  bookTitle = 'Bookarium',
  bookAuthor = 'Public Domain',
  language = 'en',
  defaultRate = 1.0,
  preferredVoiceURI,
  onRateChange,
  onVoiceChange,
  onPageComplete,
  onNextPage,
  onPreviousPage,
}: UseReaderSpeechOptions): UseReaderSpeechReturn {
  const [isSupported] = useState<boolean>(() => {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  });
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState<number>(0);
  const normalizedDefaultRate =
    typeof defaultRate === 'number' && Number.isFinite(defaultRate) && defaultRate > 0
      ? defaultRate
      : 1.0;
  const [rate, setRateState] = useState<number>(normalizedDefaultRate);
  const prevDefaultRateRef = useRef<number>(normalizedDefaultRate);
  const hasUserModifiedRateRef = useRef<boolean>(false);
  const [voicePartitions, setVoicePartitions] = useState(() =>
    computeVoicePartitions(language, preferredVoiceURI)
  );
  const { sorted: availableVoices, natural: naturalVoices, standard: standardVoices } =
    voicePartitions;
  const [selectedVoice, setSelectedVoice] = useState<SpeechSynthesisVoice | null>(
    () => voicePartitions.best
  );

  // References to track active playback state across asynchronous events
  const sentenceSpans = useMemo(() => segmentTextIntoSentenceSpans(text), [text]);
  const sentences = useMemo(() => sentenceSpans.map((span) => span.text), [sentenceSpans]);
  const textRef = useRef<string>(text);
  const sentencesRef = useRef<string[]>(sentences);
  const currentIndexRef = useRef<number>(currentSentenceIndex);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isPausedRef = useRef<boolean>(isPaused);
  const rateRef = useRef<number>(rate);
  const selectedVoiceRef = useRef<SpeechSynthesisVoice | null>(selectedVoice);
  const hasUserSelectedVoiceRef = useRef<boolean>(false);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const retriedSentenceIndexRef = useRef<number | null>(null);
  const onPageCompleteRef = useRef(onPageComplete);
  const onNextPageRef = useRef(onNextPage);
  const onPreviousPageRef = useRef(onPreviousPage);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const speakSentenceRef = useRef<
    (index: number, options?: { cancelExisting?: boolean; overrideVoice?: SpeechSynthesisVoice | null }) => void
  >(() => {});

  // Keep refs synchronized synchronously at commit phase so immediate play() calls right after
  // a chapter/page change never read stale sentencesRef values ahead of passive effects.
  useLayoutEffect(() => {
    textRef.current = text;
    sentencesRef.current = sentences;
    currentIndexRef.current = currentSentenceIndex;
    isPlayingRef.current = isPlaying;
    isPausedRef.current = isPaused;
    rateRef.current = rate;
    selectedVoiceRef.current = selectedVoice;
    onPageCompleteRef.current = onPageComplete;
    onNextPageRef.current = onNextPage;
    onPreviousPageRef.current = onPreviousPage;
  });

  // Populate and score available system voices with quality and language filtering
  const populateVoices = useCallback(() => {
    const partitions = computeVoicePartitions(language, preferredVoiceURI);
    if (partitions.sorted.length === 0) return;

    setVoicePartitions((prev) => (areVoicePartitionsEqual(prev, partitions) ? prev : partitions));

    // Apply initial or late-hydrated preferredVoiceURI until the user explicitly picks a voice
    const shouldApplyPreferred =
      Boolean(preferredVoiceURI) &&
      !hasUserSelectedVoiceRef.current &&
      partitions.best &&
      (partitions.best.voiceURI === preferredVoiceURI || partitions.best.name === preferredVoiceURI) &&
      selectedVoiceRef.current?.voiceURI !== partitions.best.voiceURI;

    if (!selectedVoiceRef.current || shouldApplyPreferred) {
      selectedVoiceRef.current = partitions.best;
      setSelectedVoice(partitions.best);
    }
  }, [language, preferredVoiceURI]);

  useEffect(() => {
    if (!isSupported) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const synth = window.speechSynthesis;
    const supportsEventListener = typeof synth.addEventListener === 'function';
    if (supportsEventListener) {
      synth.addEventListener('voiceschanged', populateVoices);
    } else {
      synth.onvoiceschanged = populateVoices;
    }

    // Asynchronously hydrate voices on mount and fallback polling for Chromium lazy voice loading
    const t0 = setTimeout(populateVoices, 0);
    const t1 = setTimeout(populateVoices, 100);
    const t2 = setTimeout(populateVoices, 350);

    return () => {
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        if (supportsEventListener && typeof window.speechSynthesis.removeEventListener === 'function') {
          window.speechSynthesis.removeEventListener('voiceschanged', populateVoices);
        } else {
          window.speechSynthesis.onvoiceschanged = null;
        }
      }
    };
  }, [isSupported, populateVoices]);

  // Reconcile stalled background synthesis when returning to a visible tab/window
  useEffect(() => {
    if (!isSupported || typeof document === 'undefined') return;
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (!isPlayingRef.current || isPausedRef.current || timeoutRef.current !== null) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const synth = window.speechSynthesis;
      if (
        typeof synth.speaking === 'boolean' &&
        !synth.speaking &&
        !synth.pending
      ) {
        activeUtteranceRef.current = null;
        isPlayingRef.current = false;
        isPausedRef.current = true;
        setIsPlaying(false);
        setIsPaused(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isSupported]);

  // Clean stop and silence
  const stop = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    activeUtteranceRef.current = null;
    retriedSentenceIndexRef.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    isPlayingRef.current = false;
    isPausedRef.current = false;
    currentIndexRef.current = 0;
    setIsPlaying(false);
    setIsPaused(false);
    setCurrentSentenceIndex(0);
  }, []);

  // Internal speaking function for a single sentence
  const speakSentence = useCallback(
    (
      index: number,
      options?: { cancelExisting?: boolean; overrideVoice?: SpeechSynthesisVoice | null }
    ) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const allSentences = sentencesRef.current;

      let targetIndex = index;
      while (targetIndex < allSentences.length && !allSentences[targetIndex]?.trim()) {
        targetIndex++;
      }

      if (targetIndex >= allSentences.length) {
        // Completed all sentences in the active view
        activeUtteranceRef.current = null;
        retriedSentenceIndexRef.current = null;
        setIsPlaying(false);
        setIsPaused(false);
        setCurrentSentenceIndex(0);
        if (onPageCompleteRef.current) {
          onPageCompleteRef.current();
        }
        return;
      }

      // Synchronize the canonical sentence index before starting synthesis so frame 1 highlights and scrolls to the target sentence
      currentIndexRef.current = targetIndex;
      setCurrentSentenceIndex(targetIndex);

      const synth = window.speechSynthesis;
      const cancelExisting = options?.cancelExisting ?? true;
      const hasActiveOrPendingUtterance = Boolean(synth.speaking || synth.pending);
      if (cancelExisting || hasActiveOrPendingUtterance) {
        synth.cancel();
      }

      if (options?.overrideVoice === undefined) {
        retriedSentenceIndexRef.current = null;
      }

      const sentenceText = allSentences[targetIndex];
      const utterance = new SpeechSynthesisUtterance(sentenceText);
      utterance.rate = rateRef.current;
      utterance.pitch = 1.0;

      // JIT voice resolution: if selectedVoiceRef is missing, populate immediately before speaking
      if (!selectedVoiceRef.current && options?.overrideVoice === undefined) {
        populateVoices();
      }

      const voiceToUse =
        options?.overrideVoice !== undefined ? options.overrideVoice : selectedVoiceRef.current;
      if (voiceToUse) {
        utterance.voice = voiceToUse;
        utterance.lang =
          normalizeSpeechLang(voiceToUse.lang) || normalizeSpeechLang(language) || 'en-US';
      } else {
        utterance.lang = normalizeSpeechLang(language) || 'en-US';
      }

      utterance.onstart = () => {
        setIsPlaying(true);
        setIsPaused(false);
        setCurrentSentenceIndex(targetIndex);
      };

      utterance.onend = () => {
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
        }
        if (!isPlayingRef.current || isPausedRef.current) return;

        // Natural micro-pause between sentences without calling cancel() on Chromium/iOS WebKit
        const delay = 40;
        timeoutRef.current = setTimeout(() => {
          timeoutRef.current = null;
          if (!isPlayingRef.current || isPausedRef.current) return;
          speakSentenceRef.current(targetIndex + 1, { cancelExisting: false });
        }, delay);
      };

      utterance.onerror = (e) => {
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
        }
        // Ignore user-initiated cancellation or interruption
        if (e.error === 'canceled' || e.error === 'interrupted') return;

        if (
          (e.error === 'network' || e.error === 'synthesis-failed') &&
          retriedSentenceIndexRef.current !== targetIndex &&
          isPlayingRef.current &&
          !isPausedRef.current
        ) {
          const allVoices = synth.getVoices?.() ?? [];
          const fallbackVoice = selectBestLocalFallbackVoice(
            allVoices,
            language,
            voiceToUse?.voiceURI || voiceToUse?.name
          );
          if (fallbackVoice) {
            retriedSentenceIndexRef.current = targetIndex;
            selectedVoiceRef.current = fallbackVoice;
            setSelectedVoice(fallbackVoice);
            speakSentenceRef.current(targetIndex, {
              cancelExisting: true,
              overrideVoice: fallbackVoice,
            });
            return;
          }
        }

        isPlayingRef.current = false;
        isPausedRef.current = false;
        setIsPlaying(false);
        setIsPaused(false);
      };

      // Pin utterance reference to prevent V8/JSC garbage collection from dropping onend callbacks
      activeUtteranceRef.current = utterance;
      synth.speak(utterance);
    },
    [language, populateVoices]
  );

  useLayoutEffect(() => {
    speakSentenceRef.current = speakSentence;
  }, [speakSentence]);

  // Page / Text Change Detection: reconcile synchronously in commit phase so a deferred passive
  // effect never overwrites an immediate play(startIndex) call right after a chapter/page restore.
  const prevTextRef = useRef(text);
  useLayoutEffect(() => {
    if (prevTextRef.current !== text) {
      prevTextRef.current = text;

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }

      setCurrentSentenceIndex(0);
      currentIndexRef.current = 0;

      // If user was actively listening when the page flipped, continue narrating new page from sentence 0
      if (isPlayingRef.current) {
        speakSentence(0);
      }
    }
  }, [text, speakSentence]);

  // Public controls
  const play = useCallback((startIndex?: number) => {
    if (!selectedVoiceRef.current) {
      populateVoices();
    }
    prevTextRef.current = textRef.current;
    const target = startIndex !== undefined ? Math.max(0, startIndex) : currentIndexRef.current;
    isPlayingRef.current = true;
    isPausedRef.current = false;
    currentIndexRef.current = target;
    setIsPlaying(true);
    setIsPaused(false);
    speakSentence(target);
  }, [speakSentence, populateVoices]);

  const pause = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
      isPausedRef.current = true;
      isPlayingRef.current = false;
      setIsPaused(true);
      setIsPlaying(false);
    }
  }, []);

  const resume = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (window.speechSynthesis.paused) {
        isPausedRef.current = false;
        isPlayingRef.current = true;
        setIsPaused(false);
        setIsPlaying(true);
        window.speechSynthesis.resume();
      } else {
        play(currentIndexRef.current);
      }
    }
  }, [play]);

  const skipNext = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    const isAtEnd = currentIndexRef.current >= sentencesRef.current.length - 1;
    if (isAtEnd) {
      if (onNextPageRef.current) {
        onNextPageRef.current();
      }
    } else {
      const nextIdx = currentIndexRef.current + 1;
      currentIndexRef.current = nextIdx;
      setCurrentSentenceIndex(nextIdx);
      if (isPlayingRef.current) {
        speakSentence(nextIdx);
      }
    }
  }, [speakSentence]);

  const skipPrev = useCallback(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    const isAtStart = currentIndexRef.current <= 0;
    if (isAtStart) {
      if (onPreviousPageRef.current) {
        onPreviousPageRef.current();
      }
    } else {
      const prevIdx = currentIndexRef.current - 1;
      currentIndexRef.current = prevIdx;
      setCurrentSentenceIndex(prevIdx);
      if (isPlayingRef.current) {
        speakSentence(prevIdx);
      }
    }
  }, [speakSentence]);

  useEffect(() => {
    if (prevDefaultRateRef.current === normalizedDefaultRate) return;
    prevDefaultRateRef.current = normalizedDefaultRate;
    if (!hasUserModifiedRateRef.current) {
      rateRef.current = normalizedDefaultRate;
      setRateState(normalizedDefaultRate);
    }
  }, [normalizedDefaultRate]);

  const setRate = useCallback((newRate: number) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    hasUserModifiedRateRef.current = true;
    rateRef.current = newRate;
    setRateState(newRate);
    if (onRateChange) {
      onRateChange(newRate);
    }
    if (isPlayingRef.current && !isPausedRef.current) {
      // Re-trigger current sentence with updated rate immediately
      speakSentence(currentIndexRef.current);
    }
  }, [speakSentence, onRateChange]);

  const setVoice = useCallback((voiceOrUri: SpeechSynthesisVoice | string) => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    const nextVoice =
      typeof voiceOrUri === 'string'
        ? availableVoices.find((v) => v.voiceURI === voiceOrUri || v.name === voiceOrUri) || null
        : voiceOrUri;

    if (nextVoice) {
      hasUserSelectedVoiceRef.current = true;
      selectedVoiceRef.current = nextVoice;
      setSelectedVoice(nextVoice);
      if (onVoiceChange) {
        onVoiceChange(nextVoice.voiceURI);
      }
    }

    if (isPlayingRef.current && !isPausedRef.current) {
      // Re-trigger current sentence with updated voice immediately
      speakSentence(currentIndexRef.current);
    }
  }, [availableVoices, speakSentence, onVoiceChange]);

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      activeUtteranceRef.current = null;
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  // MediaSession Lock Screen & Bluetooth Earbud Integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    if (isPlaying || isPaused) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: bookTitle,
        artist: bookAuthor,
        album: 'Bookarium Public Domain Archive',
      });

      navigator.mediaSession.setActionHandler('play', () => resume());
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('stop', () => stop());
      navigator.mediaSession.setActionHandler('nexttrack', () => skipNext());
      navigator.mediaSession.setActionHandler('previoustrack', () => skipPrev());
    } else {
      navigator.mediaSession.metadata = null;
    }

    return () => {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.setActionHandler('stop', null);
        navigator.mediaSession.setActionHandler('nexttrack', null);
        navigator.mediaSession.setActionHandler('previoustrack', null);
      }
    };
  }, [isPlaying, isPaused, bookTitle, bookAuthor, resume, pause, stop, skipNext, skipPrev]);

  const currentSentence = sentences[currentSentenceIndex] || '';
  const currentSentenceSpan = sentenceSpans[currentSentenceIndex] || null;
  const currentSentenceOffsetRatio =
    text && text.length > 0 && currentSentenceSpan ? currentSentenceSpan.start / text.length : 0;

  return useMemo(
    () => ({
      isSupported,
      isPlaying,
      isPaused,
      currentSentenceIndex,
      totalSentences: sentences.length,
      sentences,
      sentenceSpans,
      currentSentence,
      currentSentenceSpan,
      currentSentenceOffsetRatio,
      rate,
      availableVoices,
      naturalVoices,
      standardVoices,
      selectedVoice,
      play,
      pause,
      resume,
      stop,
      skipNext,
      skipPrev,
      setRate,
      setVoice,
    }),
    [
      isSupported,
      isPlaying,
      isPaused,
      currentSentenceIndex,
      sentences,
      sentenceSpans,
      currentSentence,
      currentSentenceSpan,
      currentSentenceOffsetRatio,
      rate,
      availableVoices,
      naturalVoices,
      standardVoices,
      selectedVoice,
      play,
      pause,
      resume,
      stop,
      skipNext,
      skipPrev,
      setRate,
      setVoice,
    ]
  );
}
