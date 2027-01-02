'use client';

import React from 'react';
import { Trash2, Edit3, ArrowRight, Check, X, Feather, Copy } from 'lucide-react';
import type { Annotation, FellowAnnotation, HighlightColor } from '@/stores/useAnnotationStore';
import type { ReaderTheme } from '@/stores/useReaderStore';
import { getReaderTheme } from '@/config/reader-themes';
import { computeSharedQuoteSegments, isFellowAnnotation } from '@/lib/reader-annotator';
import { formatFellowScholarLabel } from '@/stores/useFellowshipStore';
import { ScholarIdentityLink } from '@/components/profile/ScholarIdentityLink';
import {
  ANNOTATION_COLOR_CONFIG,
  FELLOW_NOTEBOOK_CARD_TOKEN,
} from '@/config/annotation-tokens';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import { Textarea } from '@/components/ui/Textarea';
import type { DrawerDisplayItem } from './ReaderAnnotationsDrawer';

export interface ReaderAnnotationCardProps {
  item: DrawerDisplayItem;
  isFellow: boolean;
  isEditingNote: boolean;
  editingNoteText: string;
  onChangeEditingNoteText: (value: string) => void;
  onStartEdit: (annotation: Annotation) => void;
  onSaveEdit: (id: string) => void;
  onCancelEdit: () => void;
  onRequestDelete: (annotation: Annotation) => void;
  onJump: (item: DrawerDisplayItem) => void;
  isSavingFellow: boolean;
  savingFellowText: string;
  onChangeSavingFellowText: (value: string) => void;
  onStartReplyFellow: (item: DrawerDisplayItem) => void;
  onCancelReplyFellow: () => void;
  onSaveFellowAnnotation?: (
    fellow: FellowAnnotation,
    note?: string,
    color?: HighlightColor
  ) => Promise<void> | void;
  theme?: ReaderTheme;
  bookTitle?: string;
}

/**
 * Renders an individual personal, fellow, or paired marginalia card inside `ReaderAnnotationsDrawer`,
 * preserving inline note editing, fellow-note saving/replying, shared-overlap segment styling,
 * citation copying, `.notebook-card-tint` washes, and passage jump controls.
 */
export const ReaderAnnotationCard: React.FC<ReaderAnnotationCardProps> = ({
  item,
  isFellow,
  isEditingNote,
  editingNoteText,
  onChangeEditingNoteText,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onRequestDelete,
  onJump,
  isSavingFellow,
  savingFellowText,
  onChangeSavingFellowText,
  onStartReplyFellow,
  onCancelReplyFellow,
  onSaveFellowAnnotation,
  theme = 'light',
  bookTitle,
}) => {
  const activeTheme = getReaderTheme(theme);
  const { copiedKey, triggerCopied } = useCopyFeedback<'citation'>(2000);
  const isCopied = copiedKey === 'citation';

  const colorToken = ANNOTATION_COLOR_CONFIG[item.color] || ANNOTATION_COLOR_CONFIG.yellow;
  const cardTintHex = isFellow ? FELLOW_NOTEBOOK_CARD_TOKEN.cardTintHex : colorToken.cardTintHex;

  const handleCopyCitation = () => {
    const titlePart = bookTitle ? `${bookTitle} (` : '(';
    const citation = `"${item.selectedText}"\n— ${titlePart}Section ${item.chapterIndex + 1}, Page ${item.chapterPage})`;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      Promise.resolve(navigator.clipboard.writeText(citation)).catch(() => {});
    }
    triggerCopied('citation');
  };

  const segments = computeSharedQuoteSegments(
    item.selectedText,
    item.pairedFellowAnnotation?.selectedText
  );

  return (
    <div
      data-testid={`annotation-item-${item.id}`}
      style={{ '--notebook-card-tint': cardTintHex } as React.CSSProperties}
      className={`rounded-xl border ${activeTheme.border} ${activeTheme.drawerBg} notebook-card-tint border-l-4 p-3.5 flex flex-col gap-2.5 transition-all shadow-xs ${
        isFellow
          ? FELLOW_NOTEBOOK_CARD_TOKEN.borderClass
          : colorToken.cardBorderClass
      }`}
    >
      {/* Header: Section/Page Badge + Actions */}
      <div className={`flex items-center justify-between text-xs ${activeTheme.textMuted}`}>
        <div className="flex items-center gap-2 font-mono text-[11px] flex-wrap">
          <span className={`px-2 py-0.5 rounded-md font-semibold border ${activeTheme.pill}`}>
            Sec {item.chapterIndex + 1} · Page {item.chapterPage}
          </span>
          {item.pairedFellowAnnotation && (
            <span
              data-testid={`drawer-fellow-badge-${item.pairedFellowAnnotation.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 sepia:text-amber-300 border border-amber-500/30 font-bold"
            >
              <Feather className="w-2.5 h-2.5" />
              <ScholarIdentityLink
                username={item.pairedFellowAnnotation.fellowUsername}
                isPublic={item.pairedFellowAnnotation.fellowIsPublic}
                openInNewTab
                onClick={(e) => e.stopPropagation()}
              >
                {formatFellowScholarLabel(
                  item.pairedFellowAnnotation.fellowDisplayName,
                  item.pairedFellowAnnotation.fellowUsername
                )}
              </ScholarIdentityLink>
            </span>
          )}
          {isFellowAnnotation(item) && (
            <span
              data-testid={`drawer-fellow-badge-${item.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 sepia:text-amber-300 border border-amber-500/30 font-bold"
            >
              <Feather className="w-2.5 h-2.5" />
              <ScholarIdentityLink
                username={item.fellowUsername}
                isPublic={item.fellowIsPublic}
                openInNewTab
                onClick={(e) => e.stopPropagation()}
              >
                {formatFellowScholarLabel(item.fellowDisplayName, item.fellowUsername)}
              </ScholarIdentityLink>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-testid={`annotation-copy-btn-${item.id}`}
            aria-label={isCopied ? 'Citation copied' : 'Copy citation'}
            title={isCopied ? 'Citation copied' : 'Copy formatted citation'}
            onClick={handleCopyCitation}
            className={`p-1.5 rounded-md ${activeTheme.textMuted} ${activeTheme.drawerHover} transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          {!isFellow && (
            <>
              <button
                type="button"
                data-testid={`annotation-edit-btn-${item.id}`}
                aria-label="Edit note"
                onClick={() => onStartEdit(item as Annotation)}
                className={`p-1.5 rounded-md ${activeTheme.textMuted} ${activeTheme.drawerHover} transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                data-testid={`annotation-delete-btn-${item.id}`}
                aria-label="Delete highlight"
                onClick={() => onRequestDelete(item as Annotation)}
                className={`p-1.5 rounded-md ${activeTheme.textMuted} hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-400 sepia:hover:text-rose-300 transition-colors cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Highlighted Quote Text */}
      <blockquote
        data-testid="annotation-quote-text"
        role="button"
        tabIndex={0}
        onClick={() => onJump(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onJump(item);
          }
        }}
        className="font-serif italic text-sm opacity-95 leading-relaxed cursor-pointer hover:underline decoration-primary/40 underline-offset-2 rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
      >
        &ldquo;
        {segments.isExact ? (
          segments.fullQuote
        ) : (
          <>
            {segments.beforeText}
            <mark
              data-testid="shared-quote-overlap-span"
              className="bg-amber-500/25 border-b-2 border-dashed border-amber-600/75 dark:border-amber-400/75 sepia:border-amber-400/75 rounded-xs px-0.5 not-italic"
            >
              {segments.overlapText}
            </mark>
            {segments.afterText}
          </>
        )}
        &rdquo;
      </blockquote>

      {/* Note Section */}
      {!isFellow && isEditingNote ? (
        <div className="flex flex-col gap-1.5 pt-1">
          <Textarea
            variant="reader"
            data-testid="annotation-edit-textarea"
            value={editingNoteText}
            onChange={(e) => onChangeEditingNoteText(e.target.value)}
            placeholder="Write your note..."
            rows={2}
            autoFocus
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onCancelEdit}
              className={`px-2 py-1 text-[11px] rounded ${activeTheme.textMuted} ${activeTheme.drawerHover} cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
            >
              <X className="w-3.5 h-3.5 inline mr-0.5" /> Cancel
            </button>
            <button
              type="button"
              data-testid="annotation-save-edit-btn"
              onClick={() => onSaveEdit(item.id)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-primary text-primary-foreground hover:opacity-90 cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Check className="w-3.5 h-3.5 inline mr-0.5" /> Save
            </button>
          </div>
        </div>
      ) : item.note ? (
        <div
          data-testid="annotation-note-text"
          className={`text-xs ${activeTheme.pill} p-2 rounded-lg font-sans border border-l-2 ${
            isFellow ? 'border-l-amber-500' : 'border-l-primary-500'
          }`}
        >
          {item.note}
        </div>
      ) : null}

      {/* Paired Fellow Note Box */}
      {item.pairedFellowAnnotation && (
        <div
          data-testid={`drawer-paired-fellow-note-${item.pairedFellowAnnotation.id}`}
          className="text-xs opacity-95 bg-amber-500/10 p-2.5 rounded-lg font-sans border-l-2 border-amber-500 space-y-1"
        >
          <div className="text-[10px] font-mono text-amber-800 dark:text-amber-300 sepia:text-amber-300 font-bold flex items-center gap-1">
            <Feather className="w-2.5 h-2.5" />
            <ScholarIdentityLink
              username={item.pairedFellowAnnotation.fellowUsername}
              isPublic={item.pairedFellowAnnotation.fellowIsPublic}
              openInNewTab
              onClick={(e) => e.stopPropagation()}
            >
              {item.pairedFellowAnnotation.fellowDisplayName ||
                `@${item.pairedFellowAnnotation.fellowUsername}`}
            </ScholarIdentityLink>
          </div>
          {item.pairedFellowAnnotation.note ? (
            <p className="leading-relaxed whitespace-pre-wrap">{item.pairedFellowAnnotation.note}</p>
          ) : (
            <p className={`leading-relaxed italic text-[11px] ${activeTheme.textMuted}`}>
              Also saved and highlighted in this Literary Symposium.
            </p>
          )}
        </div>
      )}

      {/* Standalone Fellow Action: Save to My Notes or Reply */}
      {isFellow && onSaveFellowAnnotation && (
        isSavingFellow ? (
          <div className="flex flex-col gap-1.5 pt-1">
            <Textarea
              variant="reader"
              data-testid={`drawer-reply-textarea-${item.id}`}
              value={savingFellowText}
              onChange={(e) => onChangeSavingFellowText(e.target.value)}
              placeholder="Write a note to save with this highlight..."
              rows={2}
              autoFocus
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onCancelReplyFellow}
                className={`px-2 py-1 text-[11px] rounded ${activeTheme.textMuted} ${activeTheme.drawerHover} cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
              >
                <X className="w-3.5 h-3.5 inline mr-0.5" /> Cancel
              </button>
              <button
                type="button"
                data-testid={`drawer-save-fellow-with-note-btn-${item.id}`}
                onClick={async () => {
                  await onSaveFellowAnnotation(
                    item as FellowAnnotation,
                    savingFellowText,
                    item.matchingOwnAnnotation?.color
                  );
                  onCancelReplyFellow();
                }}
                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-primary text-primary-foreground hover:opacity-90 cursor-pointer active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Check className="w-3.5 h-3.5 inline mr-0.5" /> Save Note
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 pt-0.5">
            {item.matchingOwnAnnotation ? (
              <span
                data-testid={`drawer-fellow-saved-badge-${item.id}`}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 select-none"
              >
                <Check className="w-3 h-3" />
                <span>In My Notebook</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid={`drawer-save-fellow-note-btn-${item.id}`}
                onClick={async () => {
                  await onSaveFellowAnnotation(item as FellowAnnotation);
                }}
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${activeTheme.iconAccent} hover:underline cursor-pointer rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
              >
                <Check className="w-3 h-3" />
                <span>Save Highlight</span>
              </button>
            )}
            <span className="opacity-40 select-none">•</span>
            <button
              type="button"
              data-testid={`drawer-reply-fellow-note-btn-${item.id}`}
              onClick={() => onStartReplyFellow(item)}
              className={`inline-flex items-center gap-1 text-[11px] font-medium ${activeTheme.textMuted} hover:opacity-100 transition-opacity cursor-pointer rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
            >
              <Edit3 className="w-3 h-3" />
              <span>{item.matchingOwnAnnotation?.note ? 'Edit Note' : '+ Add Note'}</span>
            </button>
          </div>
        )
      )}

      {/* Jump to passage button */}
      <button
        type="button"
        data-testid={`annotation-jump-btn-${item.id}`}
        onClick={() => onJump(item)}
        className={`flex items-center gap-1 text-[11px] font-medium ${activeTheme.iconAccent} hover:underline pt-1 self-start cursor-pointer active:scale-95 rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary`}
      >
        <span>Jump to passage</span>
        <ArrowRight className="w-3 h-3" />
      </button>
    </div>
  );
};
