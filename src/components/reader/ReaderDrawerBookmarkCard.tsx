'use client';

import React from 'react';
import { Bookmark, Trash2, ArrowRight } from 'lucide-react';
import { BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import type { DrawerPinnedBookmark } from './ReaderAnnotationsDrawer';

export interface ReaderDrawerBookmarkCardProps {
  pinnedBookmark: DrawerPinnedBookmark;
  isViewingPinnedBookmarkPage?: boolean;
  onJumpBookmark?: () => void;
  onRequestClearBookmark?: () => void;
}

/**
 * Renders the pinned Silk Ribbon Bookmark card at the top of `ReaderAnnotationsDrawer` with live
 * section/page/line coordinates, current-page badge, quote preview, and jump/clear actions.
 */
export const ReaderDrawerBookmarkCard: React.FC<ReaderDrawerBookmarkCardProps> = ({
  pinnedBookmark,
  isViewingPinnedBookmarkPage = false,
  onJumpBookmark,
  onRequestClearBookmark,
}) => {
  return (
    <div
      data-testid="drawer-bookmark-item"
      className={`rounded-xl border border-stone-200 dark:border-stone-800 border-l-4 p-3.5 flex flex-col gap-2.5 transition-all shadow-xs ${BOOKMARK_DRAWER_TOKEN.drawerCardClass}`}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
          <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 font-semibold text-stone-700 dark:text-stone-300">
            Sec {pinnedBookmark.chapterIndex + 1} · Page {pinnedBookmark.chapterPage} · Line{' '}
            {pinnedBookmark.bookmarkRow + 1}
          </span>
          <span
            data-testid="drawer-bookmark-badge"
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${BOOKMARK_DRAWER_TOKEN.badgeClass}`}
          >
            <Bookmark className="w-2.5 h-2.5 fill-current" />
            <span>{BOOKMARK_DRAWER_TOKEN.label}</span>
          </span>
          {isViewingPinnedBookmarkPage && (
            <span
              data-testid="drawer-bookmark-active-badge"
              className="px-2 py-0.5 rounded-md bg-stone-200/70 dark:bg-stone-800/90 text-stone-700 dark:text-stone-300 font-semibold"
            >
              On this page
            </span>
          )}
        </div>
        {onRequestClearBookmark && (
          <button
            type="button"
            data-testid="drawer-bookmark-clear-btn"
            aria-label="Clear bookmark"
            onClick={onRequestClearBookmark}
            className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/40 text-stone-400 hover:text-rose-600 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {pinnedBookmark.bookmarkText ? (
        <blockquote
          data-testid="drawer-bookmark-quote-text"
          onClick={onJumpBookmark}
          className={`font-serif italic text-sm text-foreground/90 leading-relaxed ${
            onJumpBookmark
              ? `cursor-pointer hover:underline ${BOOKMARK_DRAWER_TOKEN.quoteHoverUnderlineClass} underline-offset-2`
              : ''
          }`}
        >
          &ldquo;{pinnedBookmark.bookmarkText}&rdquo;
        </blockquote>
      ) : pinnedBookmark.chapterTitle ? (
        <p data-testid="drawer-bookmark-chapter-fallback" className="text-xs font-serif text-foreground/80">
          Pinned in {pinnedBookmark.chapterTitle}
        </p>
      ) : null}

      {onJumpBookmark && (
        <button
          type="button"
          data-testid="drawer-bookmark-jump-btn"
          onClick={onJumpBookmark}
          className={`flex items-center gap-1 text-[11px] font-medium ${BOOKMARK_DRAWER_TOKEN.jumpLinkClass} hover:underline pt-0.5 self-start cursor-pointer`}
        >
          <span>Jump to bookmark</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};
