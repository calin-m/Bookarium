'use client';

/**
 * @module src/components/presentation/BookIdCopyChip
 * @scope Compact `#<bookId>` clipboard copy button (`data-testid="book-card-copy-id-${bookId}"`) with timed confirmation state via `useCopyFeedback`.
 * @invariant Stop propagation on click and `Enter`/`Space` keydown so copying a book ID never triggers parent card navigation or preview modals.
 * @rationale Isolating per-card copy feedback state keeps `BookCard` cleaner and avoids re-rendering full cards when a reader copies an archive ID.
 * @adr ADR-080, ADR-093
 */

import React from 'react';
import { Check, Copy } from 'lucide-react';
import { COPY_FEEDBACK_DURATION_MS } from '@/components/ui/CursorTooltip';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';

export interface BookIdCopyChipProps {
  bookId: number;
}

export const BookIdCopyChip: React.FC<BookIdCopyChipProps> = ({ bookId }) => {
  const { copiedKey, copyWithFeedback } = useCopyFeedback<'book-id'>(COPY_FEEDBACK_DURATION_MS);
  const isIdCopied = copiedKey === 'book-id';

  return (
    <button
      type="button"
      data-testid={`book-card-copy-id-${bookId}`}
      onClick={(e) => {
        copyWithFeedback('book-id', `#${bookId}`, e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.stopPropagation();
        }
      }}
      className={`group/id inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9px] sm:text-[10px] font-mono font-medium shrink-0 whitespace-nowrap transition-colors cursor-pointer ${
        isIdCopied
          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400'
          : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted/70 hover:text-primary'
      }`}
      aria-label={isIdCopied ? `Copied #${bookId}` : `Copy book ID #${bookId}`}
      title={isIdCopied ? `Copied #${bookId}` : `Copy #${bookId} to search by ID`}
    >
      {isIdCopied ? (
        <>
          <Check className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <span>#{bookId}</span>
          <Copy
            className="w-2.5 h-2.5 shrink-0 opacity-60 group-hover/id:opacity-100 transition-opacity"
            aria-hidden="true"
          />
        </>
      )}
    </button>
  );
};
