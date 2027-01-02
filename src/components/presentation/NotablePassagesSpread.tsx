import React from 'react';
import { Quote, Loader2, Sparkles, ShieldAlert, FileArchive } from 'lucide-react';
import type { BookContentFormat } from '@/types/book.types';
import type { CopyrightEvaluationResult } from '@/lib/copyright-engine';
import { resolveSpreadQuoteLayout } from '@/lib/gutenberg/passages';

export interface NotablePassagesSpreadProps {
  passage: {
    openingLine?: string;
    secondaryQuote?: string;
    leftPageQuote2?: string;
    quoteExcerpt: string;
    rightPageQuote2?: string;
    tertiaryQuote?: string;
  };
  title?: string;
  hasContentAdvisory?: boolean;
  cardHeight?: number;
  isRestricted?: boolean;
  isUnavailableOffline?: boolean;
  contentFormat?: BookContentFormat;
  country?: string;
  isLoading?: boolean;
  evaluation?: CopyrightEvaluationResult;
  headerAction?: React.ReactNode;
}

export const NotablePassagesSpread: React.FC<NotablePassagesSpreadProps> = ({
  passage,
  title,
  hasContentAdvisory,
  cardHeight,
  isRestricted = false,
  isUnavailableOffline = false,
  contentFormat,
  country,
  isLoading = false,
  evaluation,
  headerAction,
}) => {
  const isNonTxtFormat = Boolean(contentFormat && contentFormat !== 'txt');
  const { rightQuotes, rightLineClampClass } = resolveSpreadQuoteLayout(passage, {
    title,
    hasContentAdvisory,
    cardHeight,
  });
  const cleanPrimary = rightQuotes[0] || '';
  const cleanSecondary = rightQuotes[1];
  const cleanTertiary = rightQuotes[2];
  const rightQuotesCount = rightQuotes.length || 1;

  return (
    <div className="flex-1 min-h-0 flex flex-col justify-between overflow-y-auto no-scrollbar">
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono tracking-widest uppercase text-muted-foreground pb-1 border-b border-border shrink-0">
        <span>Notable Passages</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {isRestricted ? (
            <span className="text-amber-700 dark:text-amber-400 sepia:text-amber-300 font-bold uppercase" data-testid="notable-passages-restricted-badge">
              Protected ({country || 'Restricted'})
            </span>
          ) : isUnavailableOffline ? (
            <span className="text-amber-700 dark:text-amber-400 sepia:text-amber-300 font-bold uppercase" data-testid="notable-passages-offline-unavailable-badge">
              Not Downloaded
            </span>
          ) : isNonTxtFormat ? (
            <span className="text-muted-foreground font-bold uppercase" data-testid="notable-passages-format-badge">
              {contentFormat === 'epub'
                ? 'EPUB Archive'
                : contentFormat === 'html_zip'
                  ? 'HTML Archive'
                  : 'Archive Unavailable'}
            </span>
          ) : isLoading ? (
            <span className="flex items-center gap-1.5 text-primary font-bold uppercase" data-testid="notable-passages-extracting-badge">
              <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none shrink-0" />
              <span>Extracting Passages…</span>
            </span>
          ) : (
            <span className="text-success font-bold uppercase">Public Domain</span>
          )}
          {headerAction}
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col justify-around gap-2.5 py-1">
        {isRestricted ? (
          /* Jurisdictional Copyright Protection Presentation */
          <div
            data-testid="notable-passage-restricted-card"
            className="rounded-lg bg-amber-500/10 border border-amber-500/30 p-4 sm:p-5 flex flex-col justify-between flex-1 min-h-[160px] text-foreground"
          >
            <div>
              <div className="flex items-center gap-2 mb-2 text-amber-800 dark:text-amber-300 sepia:text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase">
                  Jurisdictional Protection Notice
                </span>
              </div>
              <p className="font-sans text-xs sm:text-[13px] leading-relaxed text-pretty text-foreground mb-3 font-medium">
                {evaluation?.reason || `This volume is protected by copyright in ${country || 'your jurisdiction'}.`}
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed font-sans">
                In compliance with international copyright treaties (Berne Convention) and Project Gutenberg licensing, unabridged text streaming and chapter passage extraction are withheld in your jurisdiction.
              </p>
            </div>

            {evaluation?.publicDomainYear && (
              <div className="pt-2 border-t border-amber-500/20 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                <span className="uppercase tracking-wider">Public Domain Entry:</span>
                <span className="font-bold text-amber-700 dark:text-amber-400 sepia:text-amber-300">
                  {evaluation.publicDomainYear}
                </span>
              </div>
            )}
          </div>
        ) : isNonTxtFormat ? (
          <div
            data-testid="notable-passage-format-notice"
            className="rounded-lg bg-muted/40 border border-border p-4 sm:p-5 flex flex-col justify-between flex-1 min-h-[160px] text-foreground"
          >
            <div>
              <div className="flex items-center gap-2 mb-2 text-primary">
                <FileArchive className="w-4 h-4 shrink-0" />
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase">
                  {contentFormat === 'epub'
                    ? 'Original EPUB Edition'
                    : contentFormat === 'html_zip'
                      ? 'Original HTML Archive'
                      : 'Text Edition Unavailable'}
                </span>
              </div>
              <p className="font-sans text-xs sm:text-[13px] leading-relaxed text-pretty text-foreground mb-2 font-medium">
                {contentFormat === 'epub'
                  ? 'This volume is archived in its original EPUB format.'
                  : contentFormat === 'html_zip'
                    ? 'This volume is archived as an original HTML package.'
                    : 'No readable plain-text or archive edition is currently archived for this volume.'}
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed font-sans">
                {contentFormat === 'none'
                  ? 'Passage previews and Focus Reader text are unavailable for this catalog record.'
                  : 'Automated passage extraction is unavailable for this format; open the reader to read in full or download the original file.'}
              </p>
            </div>
          </div>
        ) : isLoading ? (
          /* Active Chapter Extraction & Loading Presentation */
          <div
            data-testid="notable-passage-loading"
            className="rounded-lg bg-card/75 border border-primary/25 shadow-xs p-4 sm:p-5 flex flex-col justify-between flex-1 min-h-[160px]"
          >
            <div>
              <div className="flex items-center gap-2 mb-2 text-primary">
                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none shrink-0 text-primary" />
                <span className="text-[11px] font-mono font-bold tracking-wider uppercase">
                  Extracting Volume Passages…
                </span>
              </div>
              <p className="font-serif italic text-foreground leading-relaxed text-pretty text-xs sm:text-[13px] mb-3">
                {passage.quoteExcerpt}
              </p>
            </div>

            <div className="space-y-2 pt-2 border-t border-border/50">
              <div className="space-y-1.5 opacity-70">
                <div className="h-1.5 w-full rounded-full bg-primary/20 animate-pulse motion-reduce:animate-none" />
                <div className="h-1.5 w-4/5 rounded-full bg-primary/15 animate-pulse motion-reduce:animate-none" />
                <div className="h-1.5 w-2/3 rounded-full bg-primary/10 animate-pulse motion-reduce:animate-none" />
              </div>
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-muted-foreground pt-0.5">
                <Sparkles className="w-3 h-3 text-amber-500 animate-pulse motion-reduce:animate-none shrink-0" />
                <span>Scanning narrative chapters for authentic dialogue</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Primary Quote Box */}
            <div
              data-testid="notable-passage-primary"
              className={`rounded-lg bg-card/60 border border-border shadow-xs ${
                rightQuotesCount === 1 ? 'p-4 sm:p-4.5' : 'p-2.5 sm:p-3'
              }`}
            >
              <Quote className={`${rightQuotesCount === 1 ? 'w-4 h-4' : 'w-3.5 h-3.5'} text-primary/60 mb-1.5 shrink-0`} />
              <p
                className={`font-serif italic text-foreground leading-relaxed text-pretty ${
                  rightQuotesCount === 1 ? 'text-xs sm:text-sm' : 'text-xs sm:text-[13px]'
                } ${rightLineClampClass}`}
              >
                &ldquo;{cleanPrimary}&rdquo;
              </p>
            </div>

            {/* Secondary Book Quote Box */}
            {cleanSecondary && (
              <div
                data-testid="notable-passage-secondary"
                className={`rounded-lg bg-card/60 border border-border shadow-xs ${
                  rightQuotesCount === 2 ? 'p-3 sm:p-3.5' : 'p-2.5 sm:p-3'
                }`}
              >
                <Quote className="w-3.5 h-3.5 text-primary/60 mb-1.5 shrink-0" />
                <p
                  className={`font-serif italic text-foreground leading-relaxed text-pretty text-xs sm:text-[13px] ${rightLineClampClass}`}
                >
                  &ldquo;{cleanSecondary}&rdquo;
                </p>
              </div>
            )}

            {/* Tertiary Book Quote Box */}
            {cleanTertiary && (
              <div
                data-testid="notable-passage-tertiary"
                className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs"
              >
                <Quote className="w-3.5 h-3.5 text-amber-500/70 mb-1 shrink-0" />
                <p className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed text-pretty ${rightLineClampClass}`}>
                  &ldquo;{cleanTertiary}&rdquo;
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

