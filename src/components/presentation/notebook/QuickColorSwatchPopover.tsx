'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Palette } from 'lucide-react';
import { motionTokens } from '@/components/motion/motion-config';
import type { HighlightColor } from '@/stores/useAnnotationStore';
import {
  ANNOTATION_COLOR_LIST,
  type AnnotationColorTheme,
} from '@/config/annotation-tokens';

export const HIGHLIGHT_COLOR_SWATCHES = ANNOTATION_COLOR_LIST.map((c) => ({
  id: c.id,
  label: c.label,
  pillClass: c.notebookSwatchClass,
  activeRing: c.notebookActiveRing,
}));

export const HIGHLIGHT_CARD_COLORS: Record<
  HighlightColor,
  { border: string; bg: string; text: string; tintHex: string }
> = Object.fromEntries(
  ANNOTATION_COLOR_LIST.map((c: AnnotationColorTheme) => [
    c.id,
    {
      border: c.cardBorderClass,
      bg: c.cardBgClass,
      text: c.cardTextClass,
      tintHex: c.cardTintHex,
    },
  ])
) as Record<HighlightColor, { border: string; bg: string; text: string; tintHex: string }>;

export interface QuickColorSwatchPopoverProps {
  annotationId: string;
  activeColor: HighlightColor;
  savedColor: HighlightColor;
  isEditing?: boolean;
  onSelectColor: (id: string, color: HighlightColor) => Promise<void> | void;
}

/**
 * Self-contained highlight shade badge & quick-picker popover for `NotebookQuoteCard`
 * with outside-pointer and `Escape`-key dismissal.
 */
export const QuickColorSwatchPopover: React.FC<
  QuickColorSwatchPopoverProps
> = ({
  annotationId,
  activeColor,
  savedColor,
  isEditing = false,
  onSelectColor,
}) => {
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false);
  const [prevIsEditing, setPrevIsEditing] = useState(isEditing);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const swatchRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (isEditing !== prevIsEditing) {
    setPrevIsEditing(isEditing);
    if (isEditing) {
      setIsColorPickerOpen(false);
    }
  }

  useEffect(() => {
    if (!isColorPickerOpen) return;

    const selectedIdx = Math.max(
      0,
      HIGHLIGHT_COLOR_SWATCHES.findIndex((c) => c.id === savedColor)
    );
    swatchRefs.current[selectedIdx]?.focus();

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(`[data-testid="color-badge-container-${annotationId}"]`)
      ) {
        return;
      }
      setIsColorPickerOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsColorPickerOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isColorPickerOpen, annotationId, savedColor]);

  const handleRadioKeyDown = async (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    const count = HIGHLIGHT_COLOR_SWATCHES.length;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (idx + 1) % count;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (idx - 1 + count) % count;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = count - 1;
    }
    if (nextIdx === -1) return;
    e.preventDefault();
    e.stopPropagation();
    const targetColor = HIGHLIGHT_COLOR_SWATCHES[nextIdx].id;
    swatchRefs.current[nextIdx]?.focus();
    await onSelectColor(annotationId, targetColor);
  };

  const colorStyle =
    HIGHLIGHT_CARD_COLORS[activeColor] || HIGHLIGHT_CARD_COLORS.yellow;

  return (
    <div
      className="relative shrink-0"
      data-testid={`color-badge-container-${annotationId}`}
    >
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsColorPickerOpen((prev) => !prev);
        }}
        data-testid={`color-badge-btn-${annotationId}`}
        aria-label={`Highlight color: ${activeColor}. Click to change color.`}
        aria-haspopup="true"
        aria-expanded={isColorPickerOpen}
        aria-controls={isColorPickerOpen ? `quick-color-popover-${annotationId}` : undefined}
        title="Click to change highlight color"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider transition-all hover:scale-105 active:scale-95 cursor-pointer select-none border border-current/15 hover:border-current/35 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${colorStyle.bg} ${colorStyle.text}`}
      >
        <span>{activeColor}</span>
        <Palette className="w-2.5 h-2.5 opacity-70" />
      </button>

      <AnimatePresence>
        {isColorPickerOpen && (
          <motion.div
            key={`quick-color-popover-${annotationId}`}
            id={`quick-color-popover-${annotationId}`}
            role="radiogroup"
            aria-label="Highlight color"
            data-testid={`quick-color-popover-${annotationId}`}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.92, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -4 }}
            transition={{ duration: 0.12, ease: motionTokens.ease.smooth }}
            className="absolute right-0 top-full mt-1.5 z-20 p-1.5 rounded-xl border border-border bg-card shadow-booksaw flex items-center gap-1.5 backdrop-blur-md origin-top-right"
          >
            {HIGHLIGHT_COLOR_SWATCHES.map((c, idx) => {
              const isSelected = savedColor === c.id;
              return (
                <button
                  key={c.id}
                  ref={(el) => {
                    swatchRefs.current[idx] = el;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  aria-label={`Change highlight color to ${c.label}`}
                  title={`Change to ${c.label}`}
                  onClick={async (e) => {
                    e.stopPropagation();
                    await onSelectColor(annotationId, c.id);
                    setIsColorPickerOpen(false);
                    triggerRef.current?.focus();
                  }}
                  onKeyDown={(e) => {
                    void handleRadioKeyDown(e, idx);
                  }}
                  data-testid={`quick-color-btn-${annotationId}-${c.id}`}
                  className={`w-7 h-7 rounded-full border transition-transform hover:scale-110 active:scale-95 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${c.pillClass} ${
                    isSelected ? c.activeRing : ''
                  }`}
                />
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
