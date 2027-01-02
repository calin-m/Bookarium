'use client';

/**
 * @module src/components/presentation/BookCardTopicPills
 * @scope Single-row mobile/desktop subject & shelf tag pills with `+N` overflow trigger and upward-opening Framer popover dialog (`role="dialog"`, `id="book-card-topics-popover-${bookId}"`) for `BookCard`.
 * @invariant Preserve exact popover ARIA attributes (`aria-haspopup="true"`, `aria-expanded`, `aria-controls`), native `<button type="button">` semantics when `onTopicClick` is supplied, focus-in to the Close button on open and focus-restore to the active `+N` trigger on `Escape`/Close dismissal, and `pointerdown` / `Escape` dismissal cleanup while isolating popover state from the rest of `BookCard`.
 * @rationale Moving tag resolution and popover listeners out of `BookCard` isolates open/close re-renders across 12–48 mounted catalog cards.
 * @adr ADR-080, ADR-093
 */

import React from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { motionTokens } from '@/components/motion/motion-config';
import { resolveBookTags } from '@/lib/book-tags';
import { Badge } from '@/components/ui/Badge';

export interface BookCardTopicPillsProps {
  bookId: number;
  bookTitle: string;
  subjects: string[];
  bookshelves: string[];
  onTopicClick?: (topic: string) => void;
}

export const BookCardTopicPills: React.FC<BookCardTopicPillsProps> = ({
  bookId,
  bookTitle,
  subjects,
  bookshelves,
  onTopicClick,
}) => {
  const tagSet = React.useMemo(
    () => resolveBookTags(subjects, bookshelves),
    [subjects, bookshelves]
  );

  const [isTagPopoverOpen, setIsTagPopoverOpen] = React.useState(false);
  const popoverRef = React.useRef<HTMLDivElement>(null);
  const activeTriggerRef = React.useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = React.useRef<HTMLButtonElement>(null);

  const closePopover = React.useCallback((restoreFocus = false) => {
    setIsTagPopoverOpen(false);
    if (restoreFocus) {
      activeTriggerRef.current?.focus();
    }
  }, []);

  React.useEffect(() => {
    if (!isTagPopoverOpen) return;
    closeBtnRef.current?.focus();
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        closePopover(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closePopover(true);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isTagPopoverOpen, closePopover]);

  return (
    <div className="relative">
      <div className="flex items-center gap-1 sm:gap-1.5 flex-nowrap overflow-hidden min-h-[26px] py-0.5">
        {/* Mobile Single Primary Tag */}
        {tagSet.primaryMobile.map((tag) =>
          onTopicClick ? (
            <button
              key={`mobile-${tag}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTopicClick(tag);
              }}
              className="sm:hidden inline-flex items-center min-h-6 rounded-full font-medium text-[9px] border border-border text-foreground font-mono uppercase transition-colors shadow-2xs py-1 px-1.5 shrink-0 cursor-pointer hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              {tag}
            </button>
          ) : (
            <Badge
              key={`mobile-${tag}`}
              variant="outline"
              size="sm"
              className="sm:hidden text-[9px] border-border text-foreground font-mono uppercase transition-colors shadow-2xs py-0.5 px-1.5 shrink-0"
            >
              {tag}
            </Badge>
          )
        )}

        {/* Desktop Up to 2 Primary Tags */}
        {tagSet.primaryDesktop.map((tag) =>
          onTopicClick ? (
            <button
              key={`desktop-${tag}`}
              type="button"
              title={`Filter catalog by ${tag}`}
              onClick={(e) => {
                e.stopPropagation();
                onTopicClick(tag);
              }}
              className="hidden sm:inline-flex items-center min-h-6 rounded-full font-medium text-[10px] border border-border text-foreground font-mono uppercase transition-colors shadow-2xs py-1 px-2 shrink-0 cursor-pointer hover:text-primary focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              {tag}
            </button>
          ) : (
            <Badge
              key={`desktop-${tag}`}
              variant="outline"
              size="sm"
              className="hidden sm:inline-flex text-[10px] border-border text-foreground font-mono uppercase transition-colors shadow-2xs py-0.5 px-2 shrink-0"
            >
              {tag}
            </Badge>
          )
        )}

        {/* Mobile +N Count Badge */}
        {tagSet.overflowMobile > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              activeTriggerRef.current = e.currentTarget;
              setIsTagPopoverOpen((prev) => !prev);
            }}
            aria-expanded={isTagPopoverOpen}
            aria-haspopup="true"
            aria-controls={isTagPopoverOpen ? `book-card-topics-popover-${bookId}` : undefined}
            className="sm:hidden inline-flex items-center justify-center min-h-6 px-1.5 py-1 text-[9px] font-mono font-bold rounded-full hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`View ${tagSet.overflowMobile} more topics for ${bookTitle}`}
            title="Click to view all topics"
          >
            +{tagSet.overflowMobile}
          </button>
        )}

        {/* Desktop +N Count Badge */}
        {tagSet.overflowDesktop > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              activeTriggerRef.current = e.currentTarget;
              setIsTagPopoverOpen((prev) => !prev);
            }}
            aria-expanded={isTagPopoverOpen}
            aria-haspopup="true"
            aria-controls={isTagPopoverOpen ? `book-card-topics-popover-${bookId}` : undefined}
            className="hidden sm:inline-flex items-center justify-center min-h-6 px-1.5 py-1 text-[10px] font-mono font-bold rounded-full hover:bg-muted text-muted-foreground hover:text-foreground border border-border transition-colors shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            aria-label={`View ${tagSet.overflowDesktop} more topics for ${bookTitle}`}
            title="Click to view all topics"
          >
            +{tagSet.overflowDesktop}
          </button>
        )}
      </div>

      {/* Unabridged Tag Popover (Sibling to inner pills strip, opens upwards cleanly without clipping) */}
      <AnimatePresence>
        {isTagPopoverOpen && (
          <motion.div
            key={`book-card-tags-popover-${bookId}`}
            id={`book-card-topics-popover-${bookId}`}
            role="dialog"
            aria-label={`All topics for ${bookTitle}`}
            ref={popoverRef}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 4 }}
            transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.smooth }}
            className="absolute bottom-full left-0 right-0 sm:right-auto sm:w-64 mb-1.5 z-30 p-2.5 bg-popover text-popover-foreground backdrop-blur-md border border-border rounded-xl shadow-xl space-y-1.5 text-left origin-bottom-left"
          >
            <div className="flex items-center justify-between border-b border-border pb-1">
              <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-muted-foreground">
                All Topics ({tagSet.allTags.length})
              </span>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => closePopover(true)}
                className="text-muted-foreground hover:text-foreground min-w-6 min-h-6 flex items-center justify-center p-1 rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Close topic list"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
            <div className="max-h-[min(320px,65vh)] overflow-y-auto py-0.5 flex flex-wrap gap-1">
              {tagSet.allTags.map((tag) =>
                onTopicClick ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      onTopicClick(tag);
                      setIsTagPopoverOpen(false);
                    }}
                    className="inline-block text-[10px] px-2 py-0.5 rounded-md bg-muted text-foreground border border-border font-sans cursor-pointer hover:bg-muted/80 hover:text-primary active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary transition-colors"
                  >
                    {tag}
                  </button>
                ) : (
                  <span
                    key={tag}
                    className="inline-block text-[10px] px-2 py-0.5 rounded-md bg-muted text-foreground border border-border font-sans"
                  >
                    {tag}
                  </span>
                )
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
