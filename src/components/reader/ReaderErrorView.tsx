/**
 * @module src/components/reader/ReaderErrorView
 * @scope Focus Reader error, regional `HTTP 451` legal restriction, and non-plain-text archive fallback notice component (`ReaderErrorView`).
 * @invariant Evaluate `LegalRestrictionError` (`HTTP 451`) before `contentFormat !== 'txt'` archive notices so legally blocked `.epub`/`.html.zip` books render `reader-legal-restriction-view` instead of download prompts; render `reader-format-notice` with safe `/api/books/content?id=...&type=epub|html_zip` download links when rich fallback UI requires archive notice rendering (or unavailable notice for `'none'`), render `reader-legal-restriction-view` with restricting author/projected PD telemetry on `LegalRestrictionError`, and provide retry + offline-aware guidance + library return controls on network/offline errors.
 * @rationale Surfacing distinct legal-compliance, missing-format, and transient-error recovery paths keeps Core Principle 2 copyright enforcement transparent to readers.
 * @adr ADR-036, ADR-084, ADR-087, ADR-089
 */

import React from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw, ShieldAlert, ArrowLeft, FileArchive, Download } from 'lucide-react';
import type { BookContentFormat } from '@/types/book.types';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import type { ReaderThemeConfig } from '@/config/reader-themes';
import { LegalRestrictionError } from '@/hooks/queries/useBookContent';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { ROUTES } from '@/config/routes';

export interface ReaderErrorViewProps {
  activeTheme: ReaderThemeConfig;
  onRetry?: () => void;
  error?: unknown;
  bookTitle?: string;
  bookAuthor?: string;
  bookId?: number;
  contentFormat?: BookContentFormat;
}

export const ReaderErrorView: React.FC<ReaderErrorViewProps> = ({
  activeTheme,
  onRetry,
  error,
  bookTitle,
  bookAuthor,
  bookId,
  contentFormat,
}) => {
  const { isOffline } = useNetworkStatus();
  const isNonTxtFormat = Boolean(contentFormat && contentFormat !== 'txt');
  const isLegalRestriction =
    error instanceof LegalRestrictionError ||
    (typeof error === 'object' &&
      error !== null &&
      'isLegalRestriction' in error &&
      Boolean((error as { isLegalRestriction: boolean }).isLegalRestriction));

  const details = isLegalRestriction ? (error as LegalRestrictionError).details : undefined;

  if (isLegalRestriction) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className={`flex-1 flex flex-col items-center overflow-y-auto overscroll-y-contain pt-[calc(6.5rem+env(safe-area-inset-top,0px))] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] px-6 sm:px-8 text-center focus:outline-hidden ${activeTheme.surface}`}
        role="main"
        data-testid="reader-legal-restriction-view"
      >
        <div className="my-auto w-full flex flex-col items-center">
        <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mb-6">
          <ShieldAlert className="w-8 h-8 text-amber-500" />
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 sepia:text-amber-400 font-mono text-[11px] uppercase tracking-wider font-semibold mb-4">
          <span>HTTP 451: Unavailable For Legal Reasons</span>
        </div>
        {(bookTitle || bookAuthor) && (
          <div className="mb-3 max-w-lg">
            {bookTitle && (
              <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {bookTitle}
              </h1>
            )}
            {bookAuthor && (
              <p className={`text-sm italic mt-1 ${activeTheme.textMuted}`}>
                by {bookAuthor}
              </p>
            )}
          </div>
        )}
        <h2 className="font-serif text-xl sm:text-2xl font-bold mb-3">
          Protected by Copyright in Your Jurisdiction
        </h2>
        <div className={`text-xs font-mono max-w-lg mb-6 space-y-2 ${activeTheme.textMuted}`}>
          <p>
            {details?.reason ||
              `This title remains protected under local copyright law in ${details?.country || 'your jurisdiction'}.`}
          </p>
          {details?.restrictingAuthor && (
            <p className="text-[11px] text-muted-foreground/80">
              Restricting Author: <span className="font-semibold text-foreground">{details.restrictingAuthor}</span>
              {details.restrictingDeathYear ? ` (d. ${details.restrictingDeathYear})` : ''}
              {details.publicDomainYear ? ` • Projected Public Domain: ${details.publicDomainYear}` : ''}
            </p>
          )}
          <p className="text-[10px] text-muted-foreground/70 pt-2 border-t border-border/40">
            Bookarium enforces strict public domain compliance under the Berne Convention and local statutes. Masterwork streaming is restricted in your region.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-mono font-bold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Library</span>
          </Link>
          <Link
            href={ROUTES.COPYRIGHT}
            prefetch={false}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-mono font-medium transition-colors cursor-pointer"
          >
            <span>Learn About Copyright Jurisdictions →</span>
          </Link>
        </div>
        </div>
      </main>
    );
  }

  if (isNonTxtFormat) {
    const isEpub = contentFormat === 'epub';
    const isHtmlZip = contentFormat === 'html_zip';
    const downloadHref =
      bookId && bookId > 0 && (isEpub || isHtmlZip)
        ? `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${bookId}&type=${isEpub ? 'epub' : 'html_zip'}`
        : null;

    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-testid="reader-format-notice"
        className={`flex-1 flex flex-col items-center overflow-y-auto overscroll-y-contain pt-[calc(6.5rem+env(safe-area-inset-top,0px))] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] px-6 sm:px-8 text-center focus:outline-hidden ${activeTheme.surface}`}
      >
        <div className="my-auto w-full flex flex-col items-center">
        <FileArchive className="w-10 h-10 text-primary mb-4" aria-hidden="true" />
        <h2 className="text-2xl font-serif font-bold mb-2">
          {isEpub
            ? 'Original EPUB Edition'
            : isHtmlZip
              ? 'Original HTML Archive'
              : 'Edition Currently Unavailable'}
        </h2>
        {bookTitle && (
          <p className="text-sm font-serif opacity-90 mb-3">
            {bookTitle}
            {bookAuthor ? ` — ${bookAuthor}` : ''}
          </p>
        )}
        <p className="text-sm opacity-75 max-w-md mb-6 leading-relaxed">
          {isEpub
            ? 'This volume is archived in its original EPUB format and is available for direct download rather than in-browser plain-text reading.'
            : isHtmlZip
              ? 'This volume is archived as an original HTML package and is available for direct download rather than in-browser plain-text reading.'
              : 'No readable plain-text or archive edition is currently archived for this catalog record.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {downloadHref && (
            <a
              href={downloadHref}
              download
              data-testid="reader-format-download-link"
              className="px-5 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 transition-opacity flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>{isEpub ? 'Download EPUB' : 'Download HTML Archive (.zip)'}</span>
            </a>
          )}
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className="px-5 py-2.5 rounded-lg border border-current/25 text-sm font-medium hover:bg-muted/20 transition-colors flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Return to Library
          </Link>
        </div>
        </div>
      </main>
    );
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className={`flex-1 flex flex-col items-center overflow-y-auto overscroll-y-contain pt-[calc(6.5rem+env(safe-area-inset-top,0px))] pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] px-6 sm:px-8 text-center focus:outline-hidden ${activeTheme.surface}`}
      role="main"
      data-testid="reader-error-view"
    >
      <div className="my-auto w-full flex flex-col items-center">
      <AlertCircle className="w-12 h-12 text-rose-500 mb-4" aria-hidden="true" />
      {(bookTitle || bookAuthor) && (
        <div className="mb-3 max-w-md">
          {bookTitle && (
            <h1 className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              {bookTitle}
            </h1>
          )}
          {bookAuthor && (
            <p className={`text-xs italic mt-1 ${activeTheme.textMuted}`}>
              by {bookAuthor}
            </p>
          )}
        </div>
      )}
      <h2 className="font-serif text-lg font-bold mb-2">
        {isOffline ? 'You Are Currently Offline' : 'Unable to Load Masterwork Text'}
      </h2>
      <p className={`text-xs font-mono max-w-md mb-6 ${activeTheme.textMuted}`}>
        {isOffline
          ? 'This volume has not been saved for offline reading on this device. Reconnect to the internet to stream it, or return to your library to open an offline-saved copy.'
          : "This unabridged edition could not be streamed from Bookarium's archive storage at this time. Please check your connection, retry, or open an offline-saved copy."}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-mono font-bold transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry Connection</span>
          </button>
        )}
        <Link
          href={ROUTES.HOME}
          prefetch={false}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-card hover:bg-muted text-foreground text-xs font-mono font-medium transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to Library</span>
        </Link>
      </div>
      </div>
    </main>
  );
};


