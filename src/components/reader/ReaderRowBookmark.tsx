'use client';

import React, { useRef } from 'react';
import { Bookmark } from 'lucide-react';

export interface ReaderRowBookmarkProps {
  bookmarkElRef?: React.RefObject<HTMLDivElement | null>;
  side?: 'left' | 'right';
  effectiveStartRow: number;
  effectiveEndRow: number;
  bookmarkSpanRows: number;
  estimatedMaxBookmarkRows: number;
  lineStepPx: number;
  isBookmarkActive: boolean;
  isDraggingBookmark: boolean;
  getMaxBookmarkRows: () => number;
  computeRowFromClientY: (clientY: number) => number;
  onStartDrag: () => void;
  onEmitRowChange: (nextRow: number) => void;
}

export const ReaderRowBookmark: React.FC<ReaderRowBookmarkProps> = ({
  bookmarkElRef,
  side = 'left',
  effectiveStartRow,
  effectiveEndRow,
  bookmarkSpanRows,
  estimatedMaxBookmarkRows,
  lineStepPx,
  isBookmarkActive,
  isDraggingBookmark,
  getMaxBookmarkRows,
  computeRowFromClientY,
  onStartDrag,
  onEmitRowChange,
}) => {
  const lastPointerDownAtRef = useRef<number>(0);
  const isRightSide = side === 'right';

  const isSynthesizedAfterPointer = () => {
    const elapsed = Date.now() - lastPointerDownAtRef.current;
    return lastPointerDownAtRef.current > 0 && elapsed < 100;
  };

  const bookmarkAnnouncement =
    effectiveStartRow > 0
      ? effectiveEndRow > effectiveStartRow
        ? `Bookmark at lines ${effectiveStartRow + 1} to ${effectiveEndRow + 1}`
        : `Bookmark at line ${effectiveStartRow + 1}`
      : '';

  return (
    <>
      <span
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="reader-bookmark-live-status"
      >
        {bookmarkAnnouncement}
      </span>

      {/* Click-to-Snap Margin Rail */}
      <div
        data-testid="reader-bookmark-rail"
        data-prevent-swipe
        aria-hidden="true"
        title="Click to snap reading bookmark to this line"
        onClick={(e) => {
          e.stopPropagation();
          onEmitRowChange(computeRowFromClientY(e.clientY));
        }}
        className={`absolute top-0 bottom-0 w-10 sm:w-12 z-10 cursor-pointer group/rail select-none ${
          isRightSide ? 'left-full ml-0' : 'right-full mr-0'
        }`}
      >
        <div className="mx-auto h-full w-px bg-transparent group-hover/rail:bg-primary/20 transition-colors" />
      </div>

      {/* Draggable Row-Snapping Bookmark Ribbon & Guide Line */}
      <div
        ref={bookmarkElRef}
        role="slider"
        tabIndex={0}
        aria-label="Reading line bookmark"
        aria-valuemin={1}
        aria-valuemax={estimatedMaxBookmarkRows + 1}
        aria-valuenow={effectiveStartRow + 1}
        aria-valuetext={
          effectiveEndRow > effectiveStartRow
            ? `Lines ${effectiveStartRow + 1} to ${effectiveEndRow + 1}`
            : `Line ${effectiveStartRow + 1}`
        }
        data-testid="reader-page-bookmark"
        data-bookmark-row={effectiveStartRow}
        data-bookmark-end-row={effectiveEndRow}
        data-prevent-swipe
        title={
          effectiveStartRow > 0
            ? effectiveEndRow > effectiveStartRow
              ? `Bookmarked at Lines ${effectiveStartRow + 1}–${effectiveEndRow + 1} (drag to move, double-click to reset)`
              : `Bookmarked at Line ${effectiveStartRow + 1} (drag to move, double-click to reset)`
            : 'Drag down to bookmark your reading line on this page'
        }
        onPointerDown={(e) => {
          e.stopPropagation();
          lastPointerDownAtRef.current = Date.now();
          onStartDrag();
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
          if (isSynthesizedAfterPointer()) return;
          onStartDrag();
        }}
        onTouchStart={(e) => {
          e.stopPropagation();
          if (isSynthesizedAfterPointer()) return;
          onStartDrag();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onEmitRowChange(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            onEmitRowChange(Math.min(getMaxBookmarkRows(), effectiveStartRow + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            onEmitRowChange(Math.max(0, effectiveStartRow - 1));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onEmitRowChange(0);
          } else if (e.key === 'End') {
            e.preventDefault();
            onEmitRowChange(getMaxBookmarkRows());
          }
        }}
        style={{
          top: `${effectiveStartRow * lineStepPx}px`,
          height: `${bookmarkSpanRows * lineStepPx}px`,
        }}
        className={`absolute left-0 right-0 z-10 pointer-events-none select-none focus:outline-none group/bookmark ${
          isDraggingBookmark ? 'transition-none' : 'transition-[top,height] duration-150 ease-out'
        }`}
      >
        {/* Interactive Margin Ribbon Tab (Sleek Icon Handle with Translucent Idle Resting State) */}
        <div
          data-testid="reader-bookmark-tab"
          data-prevent-swipe
          className={`pointer-events-auto absolute top-1/2 -translate-y-1/2 flex items-center justify-center p-1 sm:p-1.5 border transition-all cursor-grab active:cursor-grabbing backdrop-blur-xs shadow-2xs after:absolute after:-top-1.5 after:-bottom-1.5 after:content-[''] group-focus-visible/bookmark:opacity-100 group-focus-visible/bookmark:ring-2 group-focus-visible/bookmark:ring-primary ${
            isRightSide
              ? 'left-full ml-0.5 sm:ml-2 origin-left rounded-r-md rounded-l-xs after:-left-2 after:right-0 sm:after:-right-1'
              : 'right-full mr-0.5 sm:mr-2 origin-right rounded-l-md rounded-r-xs after:left-0 sm:after:-left-1 after:-right-2'
          } ${
            isDraggingBookmark
              ? 'bg-primary text-primary-foreground border-primary scale-110 opacity-100 shadow-md'
              : isBookmarkActive
                ? 'bg-primary/25 hover:bg-primary text-primary hover:text-primary-foreground border-primary/40 hover:border-primary opacity-35 hover:opacity-100 group-hover/bookmark:opacity-100 scale-100 hover:scale-105'
                : 'bg-card/75 text-primary border-primary/30 opacity-60 sm:opacity-50 hover:!opacity-100 group-hover/bookmark:opacity-90'
          }`}
        >
          <Bookmark className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-current shrink-0" />
        </div>

        {/* Subtle Full-Width Row Guide Line & Highlight */}
        <div
          data-testid="reader-bookmark-guide-line"
          className={`w-full h-full rounded-xs border-b transition-opacity duration-150 ${
            isBookmarkActive
              ? 'opacity-100 border-primary/45 bg-primary/[0.04] dark:bg-primary/[0.08] sepia:bg-primary/[0.08]'
              : 'opacity-0 border-transparent bg-transparent'
          }`}
        />
      </div>
    </>
  );
};

