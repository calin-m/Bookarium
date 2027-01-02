'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Gauge } from 'lucide-react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { cleanVoiceName, normalizeSpeechLang } from '@/lib/speech-utils';
import { cn } from '@/lib/utils';
import { Select } from '@/components/ui/Select';
import { motionTokens } from '@/components/motion/motion-config';

const SPEED_PRESETS = [0.85, 1.0, 1.15, 1.25, 1.5, 2.0] as const;

export interface SpeechVoiceAndSpeedControlsProps {
  theme: ReaderTheme;
  rate: number;
  availableVoices: SpeechSynthesisVoice[];
  naturalVoices: SpeechSynthesisVoice[];
  standardVoices: SpeechSynthesisVoice[];
  selectedVoice: SpeechSynthesisVoice | null;
  onVoiceChange: (voiceURI: string) => void;
  onRateChange: (rate: number) => void;
}

/**
 * Renders the voice synthesizer selector (`Natural & Neural` / `Standard Voices` optgroups)
 * and popover playback speed selector (`0.85x`–`2.0x`) for the expanded Read Aloud bar.
 */
export const SpeechVoiceAndSpeedControls: React.FC<SpeechVoiceAndSpeedControlsProps> = ({
  theme,
  rate,
  availableVoices,
  naturalVoices,
  standardVoices,
  selectedVoice,
  onVoiceChange,
  onRateChange,
}) => {
  const [isSpeedMenuOpen, setIsSpeedMenuOpen] = useState(false);
  const speedMenuRef = useRef<HTMLDivElement>(null);
  const speedTriggerRef = useRef<HTMLButtonElement>(null);
  const activeTheme = getReaderTheme(theme);

  useEffect(() => {
    if (!isSpeedMenuOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSpeedMenuOpen(false);
        speedTriggerRef.current?.focus();
      }
    };

    const handlePointerDownOutside = (e: PointerEvent | MouseEvent) => {
      if (speedMenuRef.current && !speedMenuRef.current.contains(e.target as Node)) {
        setIsSpeedMenuOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDownOutside);
    };
  }, [isSpeedMenuOpen]);

  return (
    <div className="flex items-center gap-1.5 w-full sm:w-auto sm:ml-auto">
      {/* Voice Selector */}
      {availableVoices.length > 0 && (
        <Select
          wrapperClassName="flex-1 min-w-0 sm:max-w-[190px]"
          value={selectedVoice?.voiceURI || ''}
          onChange={(e) => onVoiceChange(e.target.value)}
          aria-label="Narrator voice"
          style={{ colorScheme: theme === 'light' ? 'light' : 'dark' }}
          className={cn(
            'w-full min-h-[40px] py-1.5 pl-2 pr-5 text-base sm:text-[11px] font-mono truncate rounded-lg border focus:outline-hidden focus:ring-1 focus:ring-primary max-w-full',
            activeTheme.border,
            activeTheme.pill
          )}
        >
          {naturalVoices.length > 0 && (
            <optgroup label="🌟 Natural & Neural">
              {naturalVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {cleanVoiceName(voice.name)} ({normalizeSpeechLang(voice.lang)}) ✨
                </option>
              ))}
            </optgroup>
          )}

          {standardVoices.length > 0 && (
            <optgroup label="🔈 Standard Voices">
              {standardVoices.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {cleanVoiceName(voice.name)} ({normalizeSpeechLang(voice.lang)})
                </option>
              ))}
            </optgroup>
          )}

          {naturalVoices.length === 0 &&
            standardVoices.length === 0 &&
            availableVoices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {cleanVoiceName(voice.name)} ({normalizeSpeechLang(voice.lang)})
              </option>
            ))}
        </Select>
      )}

      {/* Speed Preset Selector */}
      <div className="relative" ref={speedMenuRef}>
        <button
          ref={speedTriggerRef}
          type="button"
          onClick={() => setIsSpeedMenuOpen((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' && !isSpeedMenuOpen) {
              e.preventDefault();
              setIsSpeedMenuOpen(true);
              requestAnimationFrame(() => {
                const firstItem = speedMenuRef.current?.querySelector<HTMLElement>('[role="menuitemradio"]');
                firstItem?.focus();
              });
            }
          }}
          className={cn(
            'px-2.5 py-1.5 min-h-[40px] rounded-lg border text-[11px] font-mono font-bold flex items-center gap-1 transition-all active:scale-95 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
            activeTheme.button
          )}
          aria-label={`Speech rate: ${rate}x`}
          aria-haspopup="menu"
          aria-expanded={isSpeedMenuOpen}
        >
          <Gauge className="w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <span>{rate}x</span>
        </button>

        <AnimatePresence>
          {isSpeedMenuOpen && (
            <motion.div
              key="speech-speed-menu"
              role="menu"
              aria-label="Playback speed"
              initial={{ opacity: 0, scale: 0.94, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 4 }}
              transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
              onKeyDown={(e) => {
                if (
                  e.key !== 'ArrowDown' &&
                  e.key !== 'ArrowUp' &&
                  e.key !== 'Home' &&
                  e.key !== 'End'
                ) {
                  return;
                }
                const items = Array.from(
                  e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')
                );
                if (items.length === 0) return;
                e.preventDefault();
                const currentIdx = items.indexOf(document.activeElement as HTMLElement);
                let nextIdx = 0;
                if (e.key === 'ArrowDown') {
                  nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
                } else if (e.key === 'ArrowUp') {
                  nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
                } else if (e.key === 'Home') {
                  nextIdx = 0;
                } else if (e.key === 'End') {
                  nextIdx = items.length - 1;
                }
                items[nextIdx]?.focus();
              }}
              className={cn(
                'absolute bottom-full right-0 mb-2 p-1 rounded-xl border shadow-xl flex flex-col gap-0.5 z-50 min-w-[70px] origin-bottom-right',
                activeTheme.border,
                activeTheme.drawerBg
              )}
            >
              {SPEED_PRESETS.map((speed) => (
                <button
                  key={speed}
                  type="button"
                  role="menuitemradio"
                  aria-checked={rate === speed}
                  onClick={() => {
                    onRateChange(speed);
                    setIsSpeedMenuOpen(false);
                    speedTriggerRef.current?.focus();
                  }}
                  className={cn(
                    'px-2.5 py-1 text-[11px] font-mono rounded-md text-left transition-colors cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary',
                    rate === speed
                      ? `${activeTheme.activePill} font-bold`
                      : theme === 'sepia'
                        ? 'hover:bg-[#402a1d]'
                        : 'hover:bg-stone-100 dark:hover:bg-stone-800'
                  )}
                >
                  {speed}x
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
