'use client';

import React from 'react';
import Link from 'next/link';
import { Quote } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { ContentAdvisoryBanner } from '@/components/presentation/ContentAdvisoryBanner';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { CopyBookLinkButton } from '@/components/ui/CursorTooltip';
import {
  CompendiumAuthorLinks,
  type CompendiumAuthorInput,
} from '@/components/ui/CompendiumAuthorLinks';
import { resolveSpreadQuoteLayout } from '@/lib/gutenberg/passages';

export interface OpenBookLeftPageSpreadProps {
  bookId: number;
  title: string;
  authorDisplay: string;
  authors?: ReadonlyArray<CompendiumAuthorInput> | string | null;
  authorPrefix?: string;
  authorSuffix?: string;
  isOffline?: boolean;
  onNavigate?: () => void;
  passage: {
    openingLine: string;
    secondaryQuote?: string;
    leftPageQuote2?: string;
    chapterLabel?: string;
    commentary?: string;
  };
  rightHeaderLabel: string;
  primarySubject: string;
  fullPrimarySubject?: string;
  subjectMaxWidthClass?: string;
  cardHeight?: number;
  hasCommentary?: boolean;
  isRestricted?: boolean;
  isUnavailableOffline?: boolean;
  country?: string;
  contentAdvisory?: {
    isMature: boolean;
    matchedSubject?: string;
  };
  restrictedBadgeTestId?: string;
  offlineBadgeTestId?: string;
  advisoryTestId?: string;
  enableCopyMeta?: boolean;
  copyMetaTestId?: string;
  copyTooltipAuthor?: string;
  bodyTestId?: string;
  quotesContainerTestId?: string;
  secondaryQuoteTestId?: string;
  tertiaryQuoteTestId?: string;
  quoteRevealClass?: string;
  scrollableBody?: boolean;
}

/**
 * Shared inside-left open-book spread component rendered on the back face of
 * the 3D cover and incoming turning leaf in both `BookPreviewModal` and `HeroFeaturedBook3D`.
 */
export const OpenBookLeftPageSpread: React.FC<
  OpenBookLeftPageSpreadProps
> = ({
  bookId,
  title,
  authorDisplay,
  authors,
  authorPrefix,
  authorSuffix,
  isOffline = false,
  onNavigate,
  passage,
  rightHeaderLabel,
  primarySubject,
  fullPrimarySubject,
  subjectMaxWidthClass = 'max-w-[160px]',
  cardHeight,
  hasCommentary = false,
  isRestricted = false,
  isUnavailableOffline = false,
  country = 'US',
  contentAdvisory,
  restrictedBadgeTestId,
  offlineBadgeTestId,
  advisoryTestId,
  enableCopyMeta = false,
  copyMetaTestId,
  copyTooltipAuthor,
  bodyTestId,
  quotesContainerTestId,
  secondaryQuoteTestId,
  tertiaryQuoteTestId,
  quoteRevealClass = '',
  scrollableBody = false,
}) => {
  const isVeryLongTitle = title.length > 55;
  const isLongTitle = title.length > 36;
  const { leftQuotes, leftLineClampClass } = resolveSpreadQuoteLayout(
    passage,
    {
      title,
      hasContentAdvisory: Boolean(contentAdvisory?.isMature),
      hasCommentary,
      cardHeight,
    }
  );
  const cleanOpening = leftQuotes[0] || '';
  const cleanSecondary = leftQuotes[1];
  const cleanTertiary = leftQuotes[2];
  const hasSecondary = Boolean(cleanSecondary);

  const titleClassName = `font-serif font-bold leading-snug mb-0.5 text-foreground ${
    enableCopyMeta ? 'group-hover/copy:text-primary transition-colors ' : ''
  }text-balance ${
    isVeryLongTitle
      ? 'text-sm sm:text-base'
      : isLongTitle
      ? 'text-base sm:text-lg'
      : 'text-lg sm:text-xl'
  }`;

  return (
    <>
      <div
        data-testid={bodyTestId}
        className={`flex-1 min-h-0 flex flex-col justify-between ${
          scrollableBody ? 'overflow-y-auto no-scrollbar' : 'overflow-hidden'
        }`}
      >
        <div className={scrollableBody ? 'space-y-1.5 shrink-0' : 'shrink-0'}>
          <div
            className={`flex items-center justify-between text-[10px] font-mono tracking-widest uppercase text-primary font-bold ${
              scrollableBody ? 'pb-1' : 'mb-1.5 pb-1'
            } border-b border-border`}
          >
            {isRestricted ? (
              <BookStatusBadge
                status="restricted"
                variant="topline"
                country={country}
                size="md"
                iconClassName="text-amber-500"
                className="tracking-widest font-bold"
                testId={restrictedBadgeTestId}
              />
            ) : isUnavailableOffline ? (
              <BookStatusBadge
                status="offline"
                variant="topline"
                size="md"
                iconClassName="text-amber-500"
                className="tracking-widest font-bold"
                testId={offlineBadgeTestId}
              />
            ) : (
              <BookStatusBadge
                status="public-domain"
                variant="topline"
                size="md"
                className="tracking-widest font-bold"
              />
            )}
            <span>{rightHeaderLabel}</span>
          </div>

          {enableCopyMeta ? (
            <div className="rounded-md px-1 py-0.5 mb-1.5">
              <h3 className={titleClassName} title={title}>
                {!isOffline ? (
                  <Link
                    href={ROUTES.COMPENDIUM_BOOK(bookId)}
                    prefetch={false}
                    title={title}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate?.();
                    }}
                    className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                  >
                    {title}
                  </Link>
                ) : (
                  <span>{title}</span>
                )}
              </h3>
              <div className="text-xs font-mono italic text-muted-foreground flex items-center min-w-0 gap-0.5">
                <p className="truncate min-w-0" title={copyTooltipAuthor || authorDisplay}>
                  {authors || copyTooltipAuthor ? (
                    <CompendiumAuthorLinks
                      authors={authors ?? (copyTooltipAuthor ? [copyTooltipAuthor] : [])}
                      isOffline={isOffline}
                      prefix={authorPrefix}
                      suffix={authorSuffix}
                      onNavigate={onNavigate}
                    />
                  ) : (
                    <span>{authorDisplay}</span>
                  )}
                </p>
                <CopyBookLinkButton
                  bookId={bookId}
                  title={title}
                  author={copyTooltipAuthor || authorDisplay}
                  testId={copyMetaTestId}
                />
              </div>
            </div>
          ) : (
            <div>
              <h3 className={titleClassName} title={title}>
                {!isOffline ? (
                  <Link
                    href={ROUTES.COMPENDIUM_BOOK(bookId)}
                    prefetch={false}
                    title={title}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate?.();
                    }}
                    className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                  >
                    {title}
                  </Link>
                ) : (
                  <span>{title}</span>
                )}
              </h3>
              <p className="text-xs font-mono italic text-muted-foreground" title={authorDisplay}>
                {authors ? (
                  <CompendiumAuthorLinks
                    authors={authors}
                    isOffline={isOffline}
                    prefix={authorPrefix}
                    suffix={authorSuffix}
                    onNavigate={onNavigate}
                  />
                ) : (
                  <span>{authorDisplay}</span>
                )}
              </p>
            </div>
          )}

          {contentAdvisory?.isMature && (
            <ContentAdvisoryBanner
              matchedSubject={contentAdvisory.matchedSubject}
              compact={true}
              testId={advisoryTestId}
              className="my-1"
            />
          )}
        </div>

        <div
          data-testid={quotesContainerTestId}
          className={`flex-1 min-h-0 flex flex-col justify-around gap-2 py-0.5 ${
            scrollableBody ? '' : 'overflow-hidden'
          } ${quoteRevealClass}`.trim()}
        >
          {/* Lead Opening Line */}
          <div className="relative pl-2.5 sm:pl-3 border-l-2 border-primary/40">
            <p
              className={`font-serif italic text-foreground/90 leading-relaxed text-pretty ${
                !hasSecondary && !isLongTitle
                  ? 'text-xs sm:text-sm'
                  : isVeryLongTitle
                  ? 'text-xs'
                  : 'text-xs sm:text-[13px]'
              } ${leftLineClampClass}`}
            >
              &ldquo;{cleanOpening}&rdquo;
            </p>
          </div>

          {/* Secondary Quote Box */}
          {cleanSecondary && (
            <div
              data-testid={secondaryQuoteTestId}
              className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs"
            >
              <Quote className="w-3.5 h-3.5 text-primary/60 mb-1 shrink-0" />
              <p
                className={`font-serif italic text-foreground leading-relaxed text-pretty ${
                  isLongTitle ? 'text-xs' : 'text-xs sm:text-[13px]'
                } ${leftLineClampClass}`}
              >
                &ldquo;{cleanSecondary}&rdquo;
              </p>
            </div>
          )}

          {/* Tertiary Quote Box */}
          {cleanTertiary && (
            <div
              data-testid={tertiaryQuoteTestId}
              className="p-2.5 sm:p-3 rounded-lg bg-card/60 border border-border shadow-xs"
            >
              <Quote className="w-3.5 h-3.5 text-amber-500/70 mb-1 shrink-0" />
              <p
                className={`text-xs sm:text-[13px] font-serif italic text-foreground leading-relaxed text-pretty ${leftLineClampClass}`}
              >
                &ldquo;{cleanTertiary}&rdquo;
              </p>
            </div>
          )}
        </div>
      </div>

      <div className="pt-2 flex items-center justify-between text-[10px] font-mono text-muted-foreground border-t border-border mt-2 shrink-0">
        <span
          className={`truncate ${subjectMaxWidthClass}`}
          title={fullPrimarySubject || primarySubject}
        >
          {primarySubject}
        </span>
        <span className="opacity-60">p. 1</span>
      </div>
    </>
  );
};
