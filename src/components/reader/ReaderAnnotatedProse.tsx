'use client';

/**
 * @module src/components/reader/ReaderAnnotatedProse
 * @scope Wrapper-free plain-text prose renderer (`ReaderAnnotatedProse`) and archival chapter header (`ReaderSectionBanner`) for Focus Reader and 3D curl overlay sheets.
 * @invariant Emit plain text nodes and inline `<mark>` highlight/TTS spans directly inside `[data-testid="reader-content-body"]` (zero outer wrapper elements when plain text has no active speech/annotation highlights), isolate overlay preview DOM (`isOverlayPreview`) from interactive click handlers, and preserve exact character slicing for `computeAnnotationSpans`.
 * @rationale Keeping rendered plain text wrapper-free preserves 1:1 character offsets for `Range.getClientRects()` bookmark row positioning, text-selection anchors, and TTS narration spans.
 * @adr ADR-019, ADR-068, ADR-086
 */

import React from 'react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import type { FellowAnnotation } from '@/stores/useAnnotationStore';
import { getReaderTheme } from '@/config/reader-themes';
import { ANNOTATION_COLOR_CONFIG } from '@/config/annotation-tokens';
import { computeAnnotationSpans, type AnyAnnotation } from '@/lib/reader-annotator';

export interface ReaderSectionBannerProps {
  sectionIndex: number;
  sectionTitle?: string;
  totalChapters: number;
  bookTitle?: string;
  bookAuthor?: string;
  borderClassName: string;
}

/**
 * Renders the archival opening frontispiece for Section 0 (when book metadata is available)
 * or standardized chapter header banners across live reading and 3D curl overlay sheets.
 */
export const ReaderSectionBanner: React.FC<ReaderSectionBannerProps> = ({
  sectionIndex,
  sectionTitle,
  totalChapters,
  bookTitle,
  bookAuthor,
  borderClassName,
}) => {
  if (sectionIndex === 0 && (bookTitle || bookAuthor)) {
    return (
      <header className={`mb-12 pb-8 border-b text-center ${borderClassName}`}>
        <span className="inline-block text-[10px] sm:text-[11px] font-mono uppercase tracking-widest text-primary-600 dark:text-primary-400 font-bold mb-3 px-2.5 py-0.5 rounded-full border border-primary-500/30">
          Public Domain Edition • Project Gutenberg Source
        </span>
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-inherit mb-3">
          {bookTitle || sectionTitle}
        </h1>
        {bookAuthor && (
          <p className="text-base sm:text-lg italic text-muted-foreground">by {bookAuthor}</p>
        )}
      </header>
    );
  }
  if (sectionTitle) {
    return (
      <header className={`mb-10 pb-6 border-b text-center ${borderClassName}`}>
        <span className="text-[11px] font-mono uppercase tracking-widest text-primary-600 dark:text-primary-400 font-bold block mb-2">
          Section {sectionIndex + 1} of {totalChapters}
        </span>
        <h2 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight text-inherit">
          {sectionTitle}
        </h2>
      </header>
    );
  }
  return null;
};

export interface ReaderAnnotatedProseProps {
  text: string;
  annotations: AnyAnnotation[];
  highlightedSentence?: string;
  theme: ReaderTheme;
  onSelectAnnotation?: (
    annotation: AnyAnnotation,
    position?: { top: number; left: number; bottom?: number },
    overlappingFellow?: FellowAnnotation
  ) => void;
  priorityAnnotationId?: string;
  isOverlayPreview?: boolean;
}

/**
 * Pure wrapper-free annotated prose renderer emitting raw text nodes, speech-highlighted slices,
 * and layered personal/fellow `<mark>` spans directly inside `[data-testid="reader-content-body"]`
 * or `ReaderPageCurlOverlay` sheets so DOM text-offset geometry stays 1:1 invariant.
 */
export const ReaderAnnotatedProse: React.FC<ReaderAnnotatedProseProps> = ({
  text,
  annotations,
  highlightedSentence,
  theme,
  onSelectAnnotation,
  priorityAnnotationId,
  isOverlayPreview = false,
}) => {
  if (!highlightedSentence && (!annotations || annotations.length === 0)) {
    return text;
  }

  const speechHighlightClass = getReaderTheme(theme).speechHighlight;
  const renderSliceWithSpeechHighlight = (rawSlice: string, keyPrefix: string): React.ReactNode => {
    if (!highlightedSentence || !rawSlice.includes(highlightedSentence)) {
      return rawSlice;
    }
    return (
      <React.Fragment key={keyPrefix}>
        {rawSlice.split(highlightedSentence).map((part, pIdx, pArr) => (
          <React.Fragment key={pIdx}>
            {part}
            {pIdx < pArr.length - 1 && (
              <mark
                data-testid={isOverlayPreview ? 'curl-speech-highlight' : 'speech-highlight'}
                className={`rounded-xs px-1 transition-colors duration-200 ${speechHighlightClass}`}
              >
                {highlightedSentence}
              </mark>
            )}
          </React.Fragment>
        ))}
      </React.Fragment>
    );
  };

  const cleanSpans = computeAnnotationSpans(
    text,
    annotations || [],
    priorityAnnotationId ? { priorityAnnotationId } : undefined
  );

  if (cleanSpans.length === 0) {
    return renderSliceWithSpeechHighlight(text, 'text-full');
  }

  const elements: React.ReactNode[] = [];
  let currentIndex = 0;

  cleanSpans.forEach((span, i) => {
    if (span.start > currentIndex) {
      elements.push(
        renderSliceWithSpeechHighlight(text.slice(currentIndex, span.start), `text-${i}`)
      );
    }

    const colorConfig =
      ANNOTATION_COLOR_CONFIG[span.annotation.color] || ANNOTATION_COLOR_CONFIG.yellow;
    const isFellowOnly = Boolean(span.fellowAnnotation && !span.selfAnnotation);
    const hasOverlap = Boolean(span.selfAnnotation && span.fellowAnnotation);

    const highlightClass = isFellowOnly
      ? 'bg-amber-500/15 border-b-2 border-dashed border-amber-600/75 dark:border-amber-400/75 rounded-xs px-0.5 cursor-pointer transition-colors hover:bg-amber-500/25 text-inherit'
      : hasOverlap
      ? 'py-[3.5px] px-0.5 bg-amber-500/20 dark:bg-amber-500/25 border-b-2 border-dashed border-amber-600/85 dark:border-amber-400/85 rounded-xs cursor-pointer transition-colors text-inherit'
      : colorConfig.surfaceHighlightClass;

    elements.push(
      <mark
        key={`ann-${span.annotation.id}-${i}`}
        data-testid={
          isOverlayPreview
            ? isFellowOnly
              ? 'curl-fellow-annotation-highlight'
              : 'curl-user-annotation-highlight'
            : isFellowOnly
              ? 'fellow-annotation-highlight'
              : 'user-annotation-highlight'
        }
        data-annotation-id={isOverlayPreview ? undefined : span.annotation.id}
        data-annotation-color={span.annotation.color}
        data-fellow-username={span.fellowAnnotation?.fellowUsername}
        data-fellow-display-name={span.fellowAnnotation?.fellowDisplayName}
        onClick={
          isOverlayPreview
            ? undefined
            : (e) => {
                e.stopPropagation();
                // If the user has an active non-collapsed text selection (e.g. dragged to select text inside <mark>),
                // allow handleSelection to handle it without being clobbered by whole-annotation click.
                const sel = typeof window !== 'undefined' ? window.getSelection() : null;
                if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) {
                  return;
                }

                const rect = e.currentTarget.getBoundingClientRect();
                const pos = {
                  top: rect.top,
                  bottom: rect.bottom,
                  left: rect.left + rect.width / 2,
                };
                if (hasOverlap && span.selfAnnotation && span.fellowAnnotation) {
                  onSelectAnnotation?.(span.selfAnnotation, pos, span.fellowAnnotation);
                } else {
                  onSelectAnnotation?.(span.annotation, pos);
                }
              }
        }
        className={highlightClass}
      >
        {hasOverlap ? (
          <span
            data-testid={
              isOverlayPreview ? 'curl-overlapping-inner-highlight' : 'overlapping-inner-highlight'
            }
            className={`py-[0.5px] px-0.5 rounded-xs ring-1 ring-inset ${colorConfig.overlapRingClass} ${colorConfig.surfaceHighlightClass}`}
          >
            {text.slice(span.start, span.end)}
          </span>
        ) : (
          text.slice(span.start, span.end)
        )}
        {span.fellowAnnotation && span.isFellowEnd !== false && (
          <sup
            data-testid={
              isOverlayPreview ? 'curl-fellow-highlight-badge' : 'fellow-highlight-badge'
            }
            className="ml-0.5 inline-flex items-center px-1 py-0 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/30 select-none"
          >
            {span.fellowAnnotation.fellowDisplayName || `@${span.fellowAnnotation.fellowUsername}`}
          </sup>
        )}
      </mark>
    );

    currentIndex = span.end;
  });

  if (currentIndex < text.length) {
    elements.push(renderSliceWithSpeechHighlight(text.slice(currentIndex), 'text-end'));
  }

  return <>{elements}</>;
};
