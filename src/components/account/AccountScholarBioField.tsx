'use client';

import React from 'react';
import { BookOpen, Highlighter, X } from 'lucide-react';
import { SCHOLAR_BIO_MAX_LENGTH } from '@/config/site-config';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';

export interface AccountScholarBioFieldProps {
  isEditing: boolean;
  bio: string;
  bioBookId: number | null;
  bioBookTitle: string | null;
  bioBookAuthor: string | null;
  onBioChange: (value: string) => void;
  onClearBioAttribution: () => void;
  onOpenHighlightPicker: () => void;
}

export const AccountScholarBioField: React.FC<AccountScholarBioFieldProps> = ({
  isEditing,
  bio,
  bioBookId,
  bioBookTitle,
  bioBookAuthor,
  onBioChange,
  onClearBioAttribution,
  onOpenHighlightPicker,
}) => {
  return (
    <div className="space-y-1.5">
      {isEditing ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="scholar-bio-input"
              className="text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground"
            >
              Scholar Bio & Literary Motto
            </label>
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenHighlightPicker}
                data-testid="pick-highlight-bio-btn"
                className="font-mono text-xs h-7 px-2.5"
              >
                <Highlighter className="w-3.5 h-3.5 mr-1.5 text-primary" aria-hidden="true" />
                <span>Pick from Highlights</span>
              </Button>
              <span className="text-[11px] font-mono text-muted-foreground">
                {bio.length}/{SCHOLAR_BIO_MAX_LENGTH}
              </span>
            </div>
          </div>
          <Textarea
            id="scholar-bio-input"
            rows={3}
            maxLength={SCHOLAR_BIO_MAX_LENGTH}
            placeholder="Write a custom bio, literary motto, or pick a saved highlight..."
            value={bio}
            onChange={(e) => onBioChange(e.target.value)}
          />
          {bioBookId && bio.trim() && (
            <div
              data-testid="scholar-bio-attribution-edit-pill"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-primary/5 px-3 py-2 text-xs"
            >
              <span className="flex items-center gap-1.5 text-foreground min-w-0">
                <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                <span className="truncate font-sans">
                  Highlighted from{' '}
                  <span className="font-serif font-bold">
                    &ldquo;{bioBookTitle || `Volume #${bioBookId}`}&rdquo;
                  </span>
                  {bioBookAuthor ? ` by ${bioBookAuthor}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={onClearBioAttribution}
                aria-label="Remove highlighted book link"
                className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-muted-foreground hover:text-destructive transition-colors cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" aria-hidden="true" />
                <span>Remove book link</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <span className="block text-xs font-mono font-bold uppercase tracking-wider text-muted-foreground">
            Scholar Bio & Literary Motto
          </span>
          <div
            data-testid="scholar-bio-indicator"
            className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-sm font-sans text-foreground/90 leading-relaxed min-h-[72px] space-y-2"
          >
            {bio.trim() ? (
              <>
                <p className="whitespace-pre-line">{bio.trim()}</p>
                {bioBookId && (
                  <p
                    data-testid="scholar-bio-source-indicator"
                    className="text-xs text-muted-foreground flex items-center gap-1.5 pt-1 border-t border-border/60"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
                    <span>
                      From{' '}
                      <span className="font-serif font-semibold text-foreground">
                        {bioBookTitle || `Volume #${bioBookId}`}
                      </span>
                      {bioBookAuthor ? ` by ${bioBookAuthor}` : ''}
                    </span>
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground italic text-xs">
                No literary motto or scholar bio added yet.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
};
