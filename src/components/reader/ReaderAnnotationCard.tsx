'use client';

import React from 'react';
import { Trash2, Edit3, ArrowRight, Check, X, Feather } from 'lucide-react';
import type { Annotation, FellowAnnotation, HighlightColor } from '@/stores/useAnnotationStore';
import { computeSharedQuoteSegments, isFellowAnnotation } from '@/lib/reader-annotator';
import { formatFellowScholarLabel } from '@/stores/useFellowshipStore';
import { ANNOTATION_COLOR_CONFIG } from '@/config/annotation-tokens';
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
}

/**
 * Renders an individual personal, fellow, or paired marginalia card inside `ReaderAnnotationsDrawer`,
 * preserving inline note editing, fellow-note saving/replying, shared-overlap segment styling,
 * and passage jump controls.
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
}) => {
  const segments = computeSharedQuoteSegments(
    item.selectedText,
    item.pairedFellowAnnotation?.selectedText
  );

  return (
    <div
      data-testid={`annotation-item-${item.id}`}
      className={`rounded-xl border border-stone-200 dark:border-stone-800 border-l-4 p-3.5 flex flex-col gap-2.5 transition-all shadow-xs ${
        isFellow
          ? 'border-l-amber-600 bg-amber-500/5'
          : (ANNOTATION_COLOR_CONFIG[item.color] || ANNOTATION_COLOR_CONFIG.yellow).drawerCardClass
      }`}
    >
      {/* Header: Section/Page Badge + Actions */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 font-semibold text-stone-700 dark:text-stone-300">
            Sec {item.chapterIndex + 1} · Page {item.chapterPage}
          </span>
          {item.pairedFellowAnnotation && (
            <span
              data-testid={`drawer-fellow-badge-${item.pairedFellowAnnotation.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 font-bold"
            >
              <Feather className="w-2.5 h-2.5" />
              <span>
                {formatFellowScholarLabel(
                  item.pairedFellowAnnotation.fellowDisplayName,
                  item.pairedFellowAnnotation.fellowUsername
                )}
              </span>
            </span>
          )}
          {isFellowAnnotation(item) && (
            <span
              data-testid={`drawer-fellow-badge-${item.id}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 font-bold"
            >
              <Feather className="w-2.5 h-2.5" />
              <span>{formatFellowScholarLabel(item.fellowDisplayName, item.fellowUsername)}</span>
            </span>
          )}
        </div>
        {!isFellow && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid={`annotation-edit-btn-${item.id}`}
              aria-label="Edit note"
              onClick={() => onStartEdit(item as Annotation)}
              className="p-1 rounded hover:bg-stone-200/60 dark:hover:bg-stone-800 text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid={`annotation-delete-btn-${item.id}`}
              aria-label="Delete annotation"
              onClick={() => onRequestDelete(item as Annotation)}
              className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/40 text-stone-400 hover:text-rose-600 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Highlighted Quote Text */}
      <blockquote
        data-testid="annotation-quote-text"
        onClick={() => onJump(item)}
        className="font-serif italic text-sm text-foreground/90 leading-relaxed cursor-pointer hover:underline decoration-primary/40 underline-offset-2"
      >
        &ldquo;
        {segments.isExact ? (
          segments.fullQuote
        ) : (
          <>
            {segments.beforeText}
            <mark
              data-testid="shared-quote-overlap-span"
              className="bg-amber-500/25 border-b-2 border-dashed border-amber-600/75 dark:border-amber-400/75 rounded-xs px-0.5 not-italic"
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
            placeholder="Enter personal note..."
            rows={2}
            autoFocus
          />
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={onCancelEdit}
              className="px-2 py-1 text-[11px] text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
            >
              <X className="w-3.5 h-3.5 inline mr-0.5" /> Cancel
            </button>
            <button
              type="button"
              data-testid="annotation-save-edit-btn"
              onClick={() => onSaveEdit(item.id)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded bg-primary-600 text-white hover:bg-primary-700"
            >
              <Check className="w-3.5 h-3.5 inline mr-0.5" /> Save
            </button>
          </div>
        </div>
      ) : item.note ? (
        <div
          data-testid="annotation-note-text"
          className={`text-xs text-stone-700 dark:text-stone-300 bg-black/5 dark:bg-white/5 p-2 rounded-lg font-sans border-l-2 ${
            isFellow ? 'border-amber-500' : 'border-primary-500'
          }`}
        >
          {item.note}
        </div>
      ) : null}

      {/* Paired Fellow Note Box */}
      {item.pairedFellowAnnotation && (
        <div
          data-testid={`drawer-paired-fellow-note-${item.pairedFellowAnnotation.id}`}
          className="text-xs text-stone-700 dark:text-stone-300 bg-amber-500/10 dark:bg-amber-950/20 p-2.5 rounded-lg font-sans border-l-2 border-amber-500 space-y-1"
        >
          <div className="text-[10px] font-mono text-amber-800 dark:text-amber-300 font-bold flex items-center gap-1">
            <Feather className="w-2.5 h-2.5" />
            <span>
              {item.pairedFellowAnnotation.fellowDisplayName ||
                `@${item.pairedFellowAnnotation.fellowUsername}`}
            </span>
          </div>
          {item.pairedFellowAnnotation.note ? (
            <p className="leading-relaxed whitespace-pre-wrap">{item.pairedFellowAnnotation.note}</p>
          ) : (
            <p className="leading-relaxed italic text-stone-500 dark:text-stone-400 text-[11px]">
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
              placeholder="Write your personal note to save with this highlight..."
              rows={2}
              autoFocus
            />
            <div className="flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={onCancelReplyFellow}
                className="px-2 py-1 text-[11px] text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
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
                className="px-2.5 py-1 text-[11px] font-semibold rounded bg-primary-600 text-white hover:bg-primary-700"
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
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 select-none"
              >
                <Check className="w-3 h-3" />
                <span>In My Notes</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid={`drawer-save-fellow-note-btn-${item.id}`}
                onClick={async () => {
                  await onSaveFellowAnnotation(item as FellowAnnotation);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:underline cursor-pointer"
              >
                <Check className="w-3 h-3" />
                <span>Save to My Notes</span>
              </button>
            )}
            <span className="text-stone-300 dark:text-stone-700 select-none">•</span>
            <button
              type="button"
              data-testid={`drawer-reply-fellow-note-btn-${item.id}`}
              onClick={() => onStartReplyFellow(item)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 transition-colors cursor-pointer"
            >
              <Edit3 className="w-3 h-3" />
              <span>{item.matchingOwnAnnotation?.note ? 'Edit My Note' : '+ Add My Note'}</span>
            </button>
          </div>
        )
      )}

      {/* Jump to passage button */}
      <button
        type="button"
        data-testid={`annotation-jump-btn-${item.id}`}
        onClick={() => onJump(item)}
        className="flex items-center gap-1 text-[11px] font-medium text-primary-600 dark:text-primary-400 hover:underline pt-1 self-start cursor-pointer"
      >
        <span>Jump to passage</span>
        <ArrowRight className="w-3 h-3" />
      </button>
    </div>
  );
};
