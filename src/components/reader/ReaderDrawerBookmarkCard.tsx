'use client';

import React from 'react';
import { Bookmark, Trash2, ArrowRight } from 'lucide-react';
import { BOOKMARK_DRAWER_TOKEN } from '@/config/annotation-tokens';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import type { DrawerPinnedBookmark } from './ReaderAnnotationsDrawer';

export interface ReaderDrawerBookmarkCardProps {
  pinnedBookmark: DrawerPinnedBookmark;
  isViewingPinnedBookmarkPage?: boolean;
  onJumpBookmark?: () => void;
  onRequestClearBookmark?: () => void;
  theme?: ReaderTheme;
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
  theme = 'light',
}) => {
  const activeTheme = getReaderTheme(theme);

  return (
    <div
      data-testid="drawer-bookmark-item"
      className={`rounded-xl border ${activeTheme.border} ${activeTheme.drawerBg} border-l-4 p-3.5 flex flex-col gap-2.5 transition-all shadow-xs ${BOOKMARK_DRAWER_TOKEN.drawerCardClass}`}
    >
      <div className={`flex items-center justify-between gap-2 text-xs ${activeTheme.textMuted}`}>
        <div className="flex items-center gap-1.5 flex-wrap font-mono text-[11px]">
          <span className={`px-2 py-0.5 rounded-md font-semibold border ${activeTheme.pill}`}>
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
              className={`px-2 py-0.5 rounded-md border font-semibold ${activeTheme.pill}`}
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
            className={`p-1.5 rounded-md ${activeTheme.textMuted} hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 sepia:hover:text-rose-300 transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {pinnedBookmark.bookmarkText ? (
        <blockquote
          data-testid="drawer-bookmark-quote-text"
          role={onJumpBookmark ? 'button' : undefined}
          tabIndex={onJumpBookmark ? 0 : undefined}
          onClick={onJumpBookmark}
          onKeyDown={
            onJumpBookmark
              ? (e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onJumpBookmark();
                  }
                }
              : undefined
          }
          className={`font-serif italic text-sm opacity-95 leading-relaxed rounded-sm ${
            onJumpBookmark
              ? `cursor-pointer hover:underline ${BOOKMARK_DRAWER_TOKEN.quoteHoverUnderlineClass} underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`
              : ''
          }`}
        >
          &ldquo;{pinnedBookmark.bookmarkText}&rdquo;
        </blockquote>
      ) : pinnedBookmark.chapterTitle ? (
        <p data-testid="drawer-bookmark-chapter-fallback" className="text-xs font-serif opacity-85">
          Pinned in {pinnedBookmark.chapterTitle}
        </p>
      ) : null}

      {onJumpBookmark && (
        <button
          type="button"
          data-testid="drawer-bookmark-jump-btn"
          onClick={onJumpBookmark}
          className={`flex items-center gap-1 text-[11px] font-medium ${BOOKMARK_DRAWER_TOKEN.jumpLinkClass} hover:underline pt-0.5 self-start cursor-pointer active:scale-95 rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
        >
          <span>Jump to bookmark</span>
          <ArrowRight className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};
