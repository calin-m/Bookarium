'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageSquare, Copy, Trash2, Check, X, Feather, Pencil, Crop, Share2, BookA, Loader2 } from 'lucide-react';
import type { HighlightColor, FellowAnnotation } from '@/stores/useAnnotationStore';
import { isPlaceholderUsername } from '@/stores/useFellowshipStore';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import { useHasMounted } from '@/hooks/useHasMounted';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { useVisualViewportKeyboard } from '@/hooks/useVisualViewportKeyboard';
import { useDictionaryLookup } from '@/hooks/queries/useDictionaryLookup';
import { extractSingleLookupWord } from '@/lib/dictionary-lookup';
import { Textarea } from '@/components/ui/Textarea';
import { motionTokens } from '@/components/motion/motion-config';
import { ScholarIdentityLink } from '@/components/profile/ScholarIdentityLink';

export interface TextHighlightPopoverProps {
  isOpen: boolean;
  selectedText: string;
  position: { top: number; left: number; bottom?: number } | null;
  activeColor?: HighlightColor;
  existingNote?: string;
  existingAnnotationId?: string;
  fellowAnnotation?: FellowAnnotation | null;
  isFellowOnly?: boolean;
  isSpeechOpen?: boolean;
  bookLanguage?: string;
  onSelectColor: (color: HighlightColor) => void;
  onSaveNote?: (note: string) => void;
  onDelete?: () => void;
  onAdjustSelection?: () => void;
  onCopyQuote?: () => void;
  onShareQuote?: () => void;
  onClose: () => void;
  theme?: ReaderTheme;
}

import { ANNOTATION_COLOR_LIST } from '@/config/annotation-tokens';

export const HIGHLIGHT_COLORS: Array<{
  id: HighlightColor;
  label: string;
  pillClass: string;
  activeRing: string;
}> = ANNOTATION_COLOR_LIST.map((c) => ({
  id: c.id,
  label: c.detailedLabel,
  pillClass: c.popoverPillClass,
  activeRing: c.popoverActiveRing,
}));

export const TextHighlightPopover: React.FC<TextHighlightPopoverProps> = ({
  isOpen,
  selectedText,
  position,
  activeColor,
  existingNote = '',
  existingAnnotationId,
  fellowAnnotation = null,
  isFellowOnly = false,
  isSpeechOpen = false,
  bookLanguage,
  onSelectColor,
  onSaveNote,
  onDelete,
  onAdjustSelection,
  onCopyQuote,
  onShareQuote,
  onClose,
  theme = 'light',
}) => {
  const hasMounted = useHasMounted();
  const { keyboardHeight, isKeyboardOpen } = useVisualViewportKeyboard();
  const [isNoteExpanded, setIsNoteExpanded] = useState(Boolean(existingNote));
  const [isDefineExpanded, setIsDefineExpanded] = useState(false);
  const [isEditingNote, setIsEditingNote] = useState(!existingNote);
  const [noteText, setNoteText] = useState(existingNote);
  const { copiedKey, triggerCopied } = useCopyFeedback<'quote'>(1500);
  const copied = copiedKey === 'quote';
  const [activeSourceTab, setActiveSourceTab] = useState<'mine' | 'fellow'>(isFellowOnly ? 'fellow' : 'mine');
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);
  const [measuredSpeechBottomPx, setMeasuredSpeechBottomPx] = useState<number | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const lookupWord = !isFellowOnly ? extractSingleLookupWord(selectedText) : null;
  const dictionary = useDictionaryLookup({
    word: lookupWord,
    bookLanguage,
    enabled: isOpen && isDefineExpanded && Boolean(lookupWord),
  });

  const [prevProps, setPrevProps] = useState({ existingNote, isOpen, isFellowOnly, selectedText });
  if (
    prevProps.existingNote !== existingNote ||
    prevProps.isOpen !== isOpen ||
    prevProps.isFellowOnly !== isFellowOnly ||
    prevProps.selectedText !== selectedText
  ) {
    setPrevProps({ existingNote, isOpen, isFellowOnly, selectedText });
    setNoteText(existingNote);
    setIsNoteExpanded(Boolean(existingNote));
    setIsDefineExpanded(false);
    setIsEditingNote(!existingNote);
    setActiveSourceTab(isFellowOnly ? 'fellow' : 'mine');
    setMeasuredSize(null);
    setMeasuredSpeechBottomPx(null);
  }

  useEffect(() => {
    if (!isOpen || !isSpeechOpen || typeof document === 'undefined' || typeof window === 'undefined') {
      return;
    }
    const speechEl = document.querySelector<HTMLElement>('[data-testid="reader-speech-bar"]');
    if (!speechEl) return;

    const updateClearance = () => {
      const rect = speechEl.getBoundingClientRect();
      if (rect.height > 0 && rect.top > 0) {
        const nextBottom = Math.max(96, Math.ceil(window.innerHeight - rect.top + 12));
        setMeasuredSpeechBottomPx((prev) => (prev === nextBottom ? prev : nextBottom));
      } else {
        setMeasuredSpeechBottomPx(null);
      }
    };

    updateClearance();
    window.addEventListener('resize', updateClearance);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(updateClearance);
      ro.observe(speechEl);
    }
    return () => {
      window.removeEventListener('resize', updateClearance);
      ro?.disconnect();
    };
  }, [isOpen, isSpeechOpen]);

  useEffect(() => {
    if (!isOpen || typeof ResizeObserver === 'undefined') return;
    const el = popoverRef.current;
    if (!el) return;

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.round(entry.contentRect.width);
      const nextHeight = Math.round(entry.contentRect.height);
      if (nextWidth <= 0 || nextHeight <= 0) return;
      setMeasuredSize((prev) =>
        prev && prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isOpen, isNoteExpanded, isDefineExpanded, isEditingNote, activeSourceTab]);

  useDialogFocusTrap({
    isOpen: hasMounted && isOpen && Boolean(position),
    containerRef: popoverRef,
    onClose,
    autoFocus: 'container',
    lockBodyScroll: false,
    inertBackground: false,
  });

  // Click outside to close
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen, onClose]);

  const handleCopy = () => {
    if (onCopyQuote) {
      onCopyQuote();
    } else if (navigator.clipboard) {
      navigator.clipboard.writeText(selectedText);
    }
    triggerCopied('quote');
  };

  const handleSaveNote = () => {
    if (onSaveNote) {
      onSaveNote(noteText);
    }
    if (noteText.trim()) {
      setIsEditingNote(false);
    } else {
      setIsNoteExpanded(false);
      setIsEditingNote(true);
    }
  };

  if (!hasMounted) return null;

  const isTouchDevice =
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia) &&
    (window.matchMedia('(pointer: coarse)').matches ||
      (Boolean(window.innerWidth) && window.innerWidth < 640));

  const windowWidth = typeof window !== 'undefined' ? window.innerWidth : 800;
  const windowHeight = typeof window !== 'undefined' ? window.innerHeight : 600;

  const fallbackWidth = 340;
  const fallbackHeight = isNoteExpanded ? 130 : 54;
  const popoverWidth = measuredSize?.width || fallbackWidth;
  const popoverHeight = measuredSize?.height || fallbackHeight;
  const halfWidth = popoverWidth / 2;

  const anchorLeft = position?.left ?? 0;
  const anchorTop = position?.top ?? 0;

  // Center horizontally over the anchor point while preventing offscreen overflow
  const safeLeft = Math.max(
    12,
    Math.min(anchorLeft - halfWidth, windowWidth - popoverWidth - 12)
  );

  // Vertical placement for desktop: place above anchor unless near top header, otherwise place below, and clamp to viewport
  const anchorBottom = position?.bottom ?? anchorTop;
  const minTopClearance = 84;
  const showBelow = anchorTop < minTopClearance + popoverHeight + 12;
  const rawTop = showBelow ? anchorBottom + 12 : anchorTop - popoverHeight;
  const maxTop = Math.max(minTopClearance, windowHeight - popoverHeight - 16);
  const safeTop = Math.max(minTopClearance, Math.min(rawTop, maxTop));

  // Dynamic tactile dock offset: clear software virtual keyboard, live Read Aloud bar rect, or responsive footer
  const dockedBottom = isKeyboardOpen
    ? `calc(${keyboardHeight}px + 0.75rem + env(safe-area-inset-bottom, 0px))`
    : isSpeechOpen
      ? measuredSpeechBottomPx !== null
        ? `${measuredSpeechBottomPx}px`
        : windowWidth >= 768
          ? '9.75rem'
          : '11.5rem'
      : windowWidth >= 1024
        ? '4.75rem'
        : '6rem';

  const themeBg = getReaderTheme(theme).popoverBg;
  const subSurfaceClass =
    theme === 'sepia'
      ? 'bg-[#332219] border-[#462e22] text-[#fef6eb]'
      : theme === 'dark'
      ? 'bg-stone-800/80 border-stone-700/70 text-stone-200'
      : 'bg-stone-100/80 border-stone-200/70 text-stone-800';
  const mutedActionClass =
    theme === 'sepia'
      ? 'text-[#cbb39d] hover:text-[#fef6eb] hover:bg-[#402a1d]'
      : theme === 'dark'
      ? 'text-stone-400 hover:text-stone-100 hover:bg-stone-800'
      : 'text-stone-500 hover:text-stone-900 hover:bg-stone-100';
  const dividerBorderClass =
    theme === 'sepia'
      ? 'border-[#462e22]'
      : theme === 'dark'
      ? 'border-stone-700/60'
      : 'border-stone-200/60';
  const pillBtnSurfaceClass =
    theme === 'sepia'
      ? 'bg-[#402a1d] hover:bg-[#4a3022] text-[#fef6eb] border-[#563a2b]'
      : theme === 'dark'
      ? 'bg-stone-800 hover:bg-stone-700/80 text-stone-200 border-stone-700/80'
      : 'bg-stone-100 hover:bg-stone-200 text-stone-700 border-stone-200/80';

  return createPortal(
    <AnimatePresence>
      {isOpen && position && (
      <motion.div
        key="text-highlight-popover"
        ref={popoverRef}
        data-testid="text-highlight-popover"
        role="dialog"
        aria-label="Text selection tools"
        tabIndex={-1}
        initial={
          isTouchDevice
            ? { opacity: 0, scale: 0.96, y: 8 }
            : { opacity: 0, scale: 0.9, y: 6 }
        }
        animate={
          isTouchDevice
            ? { opacity: 1, scale: 1, y: 0 }
            : { opacity: 1, scale: 1, y: 0 }
        }
        exit={
          isTouchDevice
            ? { opacity: 0, scale: 0.96, y: 8 }
            : { opacity: 0, scale: 0.9, y: 4 }
        }
        transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
        style={
          isTouchDevice
            ? {
                position: 'fixed',
                bottom: dockedBottom,
                left: 0,
                right: 0,
                marginLeft: 'auto',
                marginRight: 'auto',
                width: 'fit-content',
                maxWidth: 'calc(100vw - 1.5rem)',
                maxHeight: 'calc(100dvh - 5.5rem)',
                overflowY: 'auto',
                zIndex: 10002,
              }
            : {
                position: 'fixed',
                top: safeTop,
                left: safeLeft,
                maxWidth: 'calc(100vw - 1.5rem)',
                zIndex: 10002,
              }
        }
        className={`rounded-xl border p-1.5 flex flex-col gap-1.5 text-xs font-sans select-none backdrop-blur-md focus:outline-hidden ${
          isTouchDevice && !isKeyboardOpen ? 'mb-[env(safe-area-inset-bottom,0px)]' : ''
        } ${themeBg}`}
      >
        {/* 2-Pill Overlap Switcher when both user and Fellow Scholar highlighted the same passage */}
        {fellowAnnotation && (
          <div
            data-testid="popover-overlap-switcher"
            className={`flex items-center gap-1 p-1 rounded-lg border mb-0.5 ${subSurfaceClass}`}
          >
            <button
              type="button"
              data-testid="overlap-tab-mine"
              onClick={() => setActiveSourceTab('mine')}
              className={`flex-1 px-2.5 py-1 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer active:scale-95 ${
                activeSourceTab === 'mine'
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : mutedActionClass
              }`}
            >
              My Note
            </button>
            <button
              type="button"
              data-testid="overlap-tab-fellow"
              onClick={() => setActiveSourceTab('fellow')}
              className={`flex-1 px-2.5 py-1 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer active:scale-95 truncate ${
                activeSourceTab === 'fellow'
                  ? 'bg-amber-700 text-white shadow-2xs'
                  : 'text-amber-700 dark:text-amber-400 sepia:text-amber-300 hover:bg-amber-500/10'
              }`}
            >
              {fellowAnnotation.fellowDisplayName &&
              fellowAnnotation.fellowDisplayName !== fellowAnnotation.fellowUsername
                ? `${fellowAnnotation.fellowDisplayName}'s Note`
                : `@${fellowAnnotation.fellowUsername}'s Note`}
            </button>
          </div>
        )}

        {/* Scholar Attribution View (when viewing Fellow's Marginalia) */}
        {fellowAnnotation && activeSourceTab === 'fellow' ? (
          <div
            data-testid="popover-fellow-attribution"
            className="p-2 flex flex-col gap-2 w-64 sm:w-72"
          >
            <div className={`flex items-center justify-between gap-2 border-b pb-1.5 ${dividerBorderClass}`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 sepia:text-amber-300 font-serif font-bold text-[10px] shrink-0">
                  <Feather className="w-3 h-3" />
                </span>
                <ScholarIdentityLink
                  username={fellowAnnotation.fellowUsername}
                  isPublic={fellowAnnotation.fellowIsPublic}
                  openInNewTab
                  testId="popover-fellow-identity-link"
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1.5 min-w-0 truncate"
                >
                  {fellowAnnotation.fellowDisplayName &&
                    fellowAnnotation.fellowDisplayName !== fellowAnnotation.fellowUsername && (
                      <span className="font-serif font-bold text-xs text-inherit truncate">
                        {fellowAnnotation.fellowDisplayName}
                      </span>
                    )}
                  <span className="font-mono font-bold text-xs text-amber-700 dark:text-amber-300 sepia:text-amber-300 truncate">
                    {!isPlaceholderUsername(fellowAnnotation.fellowUsername)
                      ? `@${fellowAnnotation.fellowUsername}`
                      : (!fellowAnnotation.fellowDisplayName ? 'Fellow Scholar' : '')}
                  </span>
                </ScholarIdentityLink>
                <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 sepia:text-amber-300 border border-amber-500/20 shrink-0">
                  Fellow
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-testid="highlight-copy-btn"
                  aria-label="Copy quote to clipboard"
                  title="Copy quote to clipboard"
                  onClick={handleCopy}
                  className={`min-w-6 min-h-6 inline-flex items-center justify-center p-1 rounded-md transition-colors cursor-pointer ${mutedActionClass}`}
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  aria-label="Close selection menu"
                  title="Close selection menu"
                  onClick={onClose}
                  className={`min-w-6 min-h-6 inline-flex items-center justify-center p-1 rounded-md transition-colors cursor-pointer ${mutedActionClass}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {fellowAnnotation.note ? (
              <p className="text-xs font-serif italic leading-relaxed text-inherit bg-amber-500/10 border border-amber-500/20 rounded-lg p-2.5 select-text">
                &ldquo;{fellowAnnotation.note}&rdquo;
              </p>
            ) : (
              <p className="text-[11px] font-serif italic opacity-75">
                Highlighted by{' '}
                {fellowAnnotation.fellowDisplayName ||
                  (!isPlaceholderUsername(fellowAnnotation.fellowUsername)
                    ? `@${fellowAnnotation.fellowUsername}`
                    : 'Fellow Scholar')}{' '}
                in Symposium
              </p>
            )}
            {existingAnnotationId ? (
              <div className={`flex items-center justify-between gap-1.5 mt-0.5 pt-1 border-t ${dividerBorderClass}`}>
                <span
                  data-testid="fellow-popover-saved-badge"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300 select-none px-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>In My Notebook</span>
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 mt-0.5">
                <button
                  type="button"
                  data-testid="fellow-popover-save-highlight-btn"
                  onClick={() => {
                    onSelectColor(fellowAnnotation?.color || 'yellow');
                    onClose();
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary font-mono text-[11px] font-bold border border-primary/30 transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Save Highlight</span>
                </button>
                <button
                  type="button"
                  data-testid="fellow-popover-add-own-note-btn"
                  onClick={() => {
                    setActiveSourceTab('mine');
                    setIsNoteExpanded(true);
                    setIsEditingNote(true);
                  }}
                  className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border font-mono text-[11px] font-bold transition-colors cursor-pointer active:scale-95 ${pillBtnSurfaceClass}`}
                >
                  <MessageSquare className="w-3.5 h-3.5 text-primary" />
                  <span>+ Add Note</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Main Action Bar: 7 Color Swatches + Note + Copy + Delete */}
            <div className="flex flex-wrap items-center gap-1.5">
              <div className={`flex items-center gap-1.5 sm:gap-1 pr-1.5 border-r ${dividerBorderClass}`}>
                {HIGHLIGHT_COLORS.map((c) => {
                  const isSelected = activeColor === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      data-testid={`highlight-color-${c.id}`}
                      aria-label={`Highlight with ${c.label}`}
                      title={`Highlight with ${c.label}`}
                      onClick={() => onSelectColor(c.id)}
                      className={`w-7 h-7 sm:w-6 sm:h-6 rounded-full border transition-transform hover:scale-110 active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary cursor-pointer ${c.pillClass} ${
                        isSelected ? c.activeRing : ''
                      }`}
                    />
                  );
                })}
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="highlight-add-note-btn"
                  aria-label="Add or edit note"
                  title={existingNote ? 'View or edit note' : 'Add note'}
                  onClick={() => {
                    if (isNoteExpanded && !existingNote) {
                      setIsNoteExpanded(false);
                    } else if (isNoteExpanded && existingNote) {
                      setIsEditingNote(!isEditingNote);
                    } else {
                      setIsDefineExpanded(false);
                      setIsNoteExpanded(true);
                      setIsEditingNote(!existingNote);
                    }
                  }}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                    isNoteExpanded || existingNote ? 'text-primary-600 dark:text-primary-400 sepia:text-amber-400 font-bold' : mutedActionClass
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                </button>

                {lookupWord && (
                  <button
                    type="button"
                    data-testid="highlight-define-btn"
                    aria-label={`Define ${lookupWord}`}
                    aria-pressed={isDefineExpanded}
                    title={`Define "${lookupWord}"`}
                    onClick={() => {
                      const nextOpen = !isDefineExpanded;
                      setIsDefineExpanded(nextOpen);
                      if (nextOpen) {
                        setIsNoteExpanded(false);
                      }
                    }}
                    className={`inline-flex items-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-mono transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                      isDefineExpanded
                        ? 'text-primary-600 dark:text-primary-400 sepia:text-amber-400 font-bold bg-primary/10'
                        : mutedActionClass
                    }`}
                  >
                    <BookA className="w-4 h-4" />
                    <span className="hidden sm:inline">Define</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="highlight-copy-btn"
                  aria-label="Copy quote to clipboard"
                  title="Copy quote to clipboard"
                  onClick={handleCopy}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${mutedActionClass}`}
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300" /> : <Copy className="w-4 h-4" />}
                </button>

                {onShareQuote && (
                  <button
                    type="button"
                    data-testid="highlight-share-quote-btn"
                    aria-label="Share quote card"
                    title="Share quote card"
                    onClick={onShareQuote}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${mutedActionClass}`}
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                )}

                {existingAnnotationId && !isFellowOnly && onAdjustSelection && (
                  <button
                    type="button"
                    data-testid="highlight-adjust-selection-btn"
                    aria-label="Adjust highlight selection boundaries"
                    title="Adjust selection boundaries"
                    onClick={onAdjustSelection}
                    className={`p-1.5 rounded-lg transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${mutedActionClass}`}
                  >
                    <Crop className="w-4 h-4" />
                  </button>
                )}

                {existingAnnotationId && onDelete && (
                  <button
                    type="button"
                    data-testid="highlight-delete-btn"
                    aria-label="Remove highlight"
                    title="Remove highlight"
                    onClick={onDelete}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Close selection menu"
                  title="Close selection menu"
                  onClick={onClose}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${mutedActionClass}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Inline Classic Dictionary Panel */}
            {isDefineExpanded && lookupWord && (
              <div
                data-testid="highlight-dictionary-panel"
                className={`pt-2 border-t ${dividerBorderClass} flex flex-col gap-1.5 w-64 sm:w-72 text-xs`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-serif font-semibold text-sm">{lookupWord}</span>
                    {dictionary.result && dictionary.result.matchedLemma !== lookupWord && (
                      <span className="ml-1.5 font-mono text-[10px] opacity-70">
                        ({dictionary.result.matchedLemma})
                      </span>
                    )}
                    {dictionary.result?.pos && (
                      <span className="ml-1.5 font-serif italic text-[11px] opacity-75">
                        {dictionary.result.pos}
                      </span>
                    )}
                  </div>
                  {dictionary.result && (
                    <span className="font-mono text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-border/60 opacity-75 shrink-0">
                      {dictionary.result.source === 'websters-1913' ? "Webster's 1913" : 'Classic Glossary'}
                    </span>
                  )}
                </div>

                {dictionary.isNonEnglish ? (
                  <p className="font-serif italic text-[11px] opacity-80">
                    English dictionary only.
                  </p>
                ) : dictionary.isLoading ? (
                  <div className="flex items-center gap-1.5 text-[11px] opacity-75 py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                    <span>Looking up definition…</span>
                  </div>
                ) : dictionary.result ? (
                  <ol className="list-decimal list-inside space-y-1 font-serif leading-relaxed text-[12px] select-text">
                    {dictionary.result.defs.map((def, idx) => (
                      <li key={idx}>{def}</li>
                    ))}
                  </ol>
                ) : (
                  <p className="font-serif italic text-[11px] opacity-80">
                    No definition found for &ldquo;{lookupWord}&rdquo;.
                  </p>
                )}
              </div>
            )}

            {/* Expandable Micro-Note Container */}
            {isNoteExpanded && (
              <div
                data-testid="highlight-note-container"
                className={`pt-1.5 border-t ${dividerBorderClass} flex flex-col gap-1.5 w-64 sm:w-72`}
              >
                {isEditingNote ? (
                  <>
                    <Textarea
                      variant="reader"
                      data-testid="highlight-note-textarea"
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Add a note..."
                      rows={2}
                      className={`resize-none ${
                        theme === 'sepia'
                          ? 'bg-[#e8d9be] border-[#cbb794] text-[#433422] placeholder:text-[#735c44]'
                          : theme === 'dark'
                          ? 'bg-stone-800/70'
                          : 'bg-stone-50/70'
                      }`}
                      autoFocus
                    />
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setNoteText(existingNote);
                          if (existingNote) {
                            setIsEditingNote(false);
                          } else {
                            setIsNoteExpanded(false);
                          }
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer active:scale-95 ${mutedActionClass}`}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        data-testid="highlight-save-note-btn"
                        onClick={handleSaveNote}
                        className="px-2.5 py-1 text-[11px] font-semibold rounded bg-primary-600 hover:bg-primary-700 text-white transition-colors cursor-pointer active:scale-95"
                      >
                        Save
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p
                      data-testid="highlight-note-display"
                      onClick={() => setIsEditingNote(true)}
                      className={`text-xs font-serif italic leading-relaxed text-inherit border rounded-lg p-2.5 select-text cursor-pointer hover:border-primary-500/40 transition-colors ${subSurfaceClass}`}
                      title="Click to edit note"
                    >
                      &ldquo;{existingNote}&rdquo;
                    </p>
                    <div className="flex items-center justify-end">
                      <button
                        type="button"
                        data-testid="highlight-edit-note-btn"
                        onClick={() => setIsEditingNote(true)}
                        className={`inline-flex items-center gap-1 py-1 px-2.5 rounded-lg border font-mono text-[11px] font-bold transition-colors cursor-pointer active:scale-95 ${pillBtnSurfaceClass}`}
                      >
                        <Pencil className="w-3 h-3 text-primary" />
                        <span>Edit</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
