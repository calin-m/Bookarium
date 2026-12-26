'use client';

/**
 * @module src/components/presentation/DownloadDrawer
 * @scope Jurisdictional-gated book export and IndexedDB offline-bundle management modal (`DownloadDrawer`) delegating file resolution and download execution to `src/lib/book-export-runner.ts` (`executeBookExport`) while managing cancellation aborts and IndexedDB persistence UI.
 * @invariant Enforce `useBookCopyright` clearance before exposing export formats, delegate `.txt`, `.html`, `.epub`, and `EPUB <-> HTML` cross-conversion downloads to `executeBookExport` (`src/lib/book-export-runner.ts`, which prioritizes IndexedDB offline storage before same-origin `API_ENDPOINTS.INTERNAL_API_CONTENT` within `MAX_EXPORT_COVER_BYTES` and `COVER_FETCH_TIMEOUT_MS`), abort in-flight exports via `exportAbortControllerRef` on drawer close, `!isOpen`, book switches, or unmount, distinguish `contentFormat`-unavailable formats (`Unavailable`) from `.mobi` (`Coming Soon`), surface `OfflineStorageLimitError` cleanly, render `ContentAdvisoryBanner` non-blockingly, and confirm offline eviction via `RemoveOfflineBookModal`.
 * @rationale Unifying browser exports, rich cross-conversion, cancellation-safe aborts, and persistent offline volumes behind copyright and R2/IndexedDB guards eliminates direct third-party asset fetches, post-dismiss downloads, and accidental local library deletion.
 * @adr ADR-020, ADR-069, ADR-082, ADR-084, ADR-089
 */

import React from 'react';
import Link from 'next/link';
import { QueryClientContext } from '@tanstack/react-query';
import { Download, FileText, Globe, Smartphone, ShieldCheck, AlertTriangle, HardDriveDownload, CheckCircle2, Loader2, Trash2, WifiOff, Info } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { formatAuthorNames } from '@/lib/utils';
import type { BookExportExtension } from '@/lib/gutenberg/export-shared';
import {
  EXPORT_SUCCESS_LABELS,
  executeBookExport,
  isAbortException,
} from '@/lib/book-export-runner';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { CopyBookLinkButton } from '@/components/ui/CursorTooltip';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useOfflineToggleConfirm } from '@/hooks/useOfflineToggleConfirm';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useThemeStore } from '@/stores/useThemeStore';
import { CopyrightNoticeBanner } from '@/components/presentation/CopyrightNoticeBanner';
import { ContentAdvisoryBanner } from '@/components/presentation/ContentAdvisoryBanner';
import { evaluateContentAdvisory } from '@/lib/content-advisory';
import { RemoveOfflineBookModal } from '@/components/ui/RemoveOfflineBookModal';

export interface DownloadDrawerProps {
  book: CatalogBook | null;
  isOpen: boolean;
  onClose: () => void;
}

type DownloadableExportExtension = BookExportExtension;

interface DownloadOptionItem {
  format: string;
  description: string;
  icon: React.ReactNode;
  extension: DownloadableExportExtension | '.mobi';
  recommended: boolean;
  isAvailable: boolean;
  unavailableLabel?: 'Coming Soon' | 'Unavailable';
}

const FORMAT_ARIA_LABELS: Record<DownloadableExportExtension, string> = {
  '.txt': 'plain text (.txt)',
  '.html': 'Web HTML (.html)',
  '.epub': 'EPUB (.epub)',
};

export const DownloadDrawer: React.FC<DownloadDrawerProps> = ({ book, isOpen, onClose }) => {
  const queryClient = React.useContext(QueryClientContext);
  const { country, isRestricted, ruleDescription, publicDomainYear } = useBookCopyright(book);
  const { isBookOffline, downloadBook, removeBook, downloadingBookId, offlineError, clearOfflineError } = useOfflineBooks();
  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const activeTheme = useThemeStore((state) => state.theme);
  const {
    isRemoveOfflineModalOpen,
    requestRemoveOfflineBook,
    closeRemoveOfflineModal,
    confirmRemoveOfflineBook,
  } = useOfflineToggleConfirm<CatalogBook>({ removeBook });
  const [downloadingExport, setDownloadingExport] = React.useState<{
    bookId: number;
    extension: DownloadableExportExtension;
  } | null>(null);
  const [exportFeedback, setExportFeedback] = React.useState<{
    bookId: number;
    extension: DownloadableExportExtension;
    error: string | null;
    success: boolean;
  } | null>(null);
  const isMountedRef = React.useRef(true);
  const exportAbortControllerRef = React.useRef<AbortController | null>(null);
  const activeBookId = book?.id ?? null;

  const abortInFlightExport = React.useCallback(() => {
    if (exportAbortControllerRef.current) {
      exportAbortControllerRef.current.abort();
      exportAbortControllerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortInFlightExport();
    };
  }, [abortInFlightExport]);

  React.useEffect(() => {
    if (!isOpen) {
      abortInFlightExport();
    }
    return () => {
      abortInFlightExport();
    };
  }, [isOpen, activeBookId, abortInFlightExport]);

  if (!book) return null;

  const isOffline = isBookOffline(book.id);
  const isDownloadingThisBook = downloadingBookId === book.id;
  const activeExportFormat = downloadingExport?.bookId === book.id ? downloadingExport.extension : null;
  const isAnyExportDownloading = activeExportFormat !== null;
  const exportError = exportFeedback?.bookId === book.id ? exportFeedback.error : null;
  const exportSuccessFormat =
    exportFeedback?.bookId === book.id && exportFeedback.success && !exportFeedback.error
      ? exportFeedback.extension
      : null;

  const handleCloseDrawer = () => {
    abortInFlightExport();
    setExportFeedback(null);
    setDownloadingExport(null);
    clearOfflineError?.();
    onClose();
  };

  const contentAdvisory = evaluateContentAdvisory(book.subjects, book.bookshelves);

  const contentFormat = book.content_format ?? 'txt';
  const isPlainTextBook = contentFormat === 'txt';
  const canSaveOffline = contentFormat !== 'none';

  const handleDownloadFormat = async (extension: DownloadableExportExtension): Promise<void> => {
    if (isRestricted || isAnyExportDownloading) return;
    if (isNetworkOffline && !isOffline) return;

    const targetBookId = book.id;
    abortInFlightExport();
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    exportAbortControllerRef.current = controller;
    const exportSignal = controller?.signal;
    const isExportAborted = () => Boolean(exportSignal?.aborted || !isMountedRef.current);

    setDownloadingExport({ bookId: targetBookId, extension });
    setExportFeedback(null);

    try {
      const completed = await executeBookExport({
        book,
        extension,
        activeTheme,
        clientCountry: country,
        isOffline,
        isNetworkOffline,
        queryClient,
        signal: exportSignal,
        isAborted: isExportAborted,
      });
      if (!completed || isExportAborted()) return;

      if (isMountedRef.current) {
        setExportFeedback({ bookId: targetBookId, extension, error: null, success: true });
      }
    } catch (err) {
      if (isExportAborted() || isAbortException(err)) {
        return;
      }
      if (isMountedRef.current) {
        setExportFeedback({
          bookId: targetBookId,
          extension,
          error:
            err instanceof Error
              ? err.message
              : 'Unable to download book export right now. Please try again.',
          success: false,
        });
      }
    } finally {
      if (exportAbortControllerRef.current === controller) {
        exportAbortControllerRef.current = null;
      }
      if (isMountedRef.current) {
        setDownloadingExport((current) => (current?.bookId === targetBookId ? null : current));
      }
    }
  };

  const downloadOptions: DownloadOptionItem[] = [
    {
      format: 'Clean Plain Text',
      description: isPlainTextBook
        ? 'Unabridged UTF-8 plain text served directly from Bookarium.'
        : 'Plain text is not archived for this volume.',
      icon: <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400" />,
      extension: '.txt',
      recommended: isPlainTextBook,
      isAvailable: isPlainTextBook,
      unavailableLabel: 'Unavailable',
    },
    {
      format: 'EPUB E-Reader',
      description:
        contentFormat === 'epub'
          ? 'Original Project Gutenberg EPUB edition served directly from Bookarium.'
          : contentFormat === 'html_zip'
            ? 'Client-converted EPUB 3 package preserving illustrations, MathML, SVG & tables.'
            : isPlainTextBook
              ? 'Standard EPUB 3 package with chapters, cover art & Bookarium colophon for Apple Books, Kobo & Calibre.'
              : 'EPUB edition is not archived for this volume.',
      icon: <Smartphone className="w-4 h-4 text-primary" />,
      extension: '.epub',
      recommended: contentFormat === 'epub',
      isAvailable: contentFormat !== 'none',
      unavailableLabel: 'Unavailable',
    },
    {
      format: 'Kindle Format',
      description: 'In-house Kindle generator coming soon. Send-to-Kindle already accepts Bookarium EPUB exports.',
      icon: <Smartphone className="w-4 h-4 text-muted-foreground" />,
      extension: '.mobi',
      recommended: false,
      isAvailable: false,
      unavailableLabel: 'Coming Soon',
    },
    {
      format: 'Web HTML Archive',
      description:
        contentFormat === 'html_zip'
          ? 'Original Project Gutenberg HTML archive (.html.zip) served directly from Bookarium.'
          : contentFormat === 'epub'
            ? 'Client-converted standalone HTML edition with Day/Sepia/Dark theme, inline images & TOC.'
            : isPlainTextBook
              ? 'Self-contained HTML edition inheriting your Bookarium theme with Day/Sepia/Dark switcher, TOC & cover.'
              : 'HTML archive is not archived for this volume.',
      icon: <Globe className="w-4 h-4 text-sky-600 dark:text-sky-400 sepia:text-sky-400" />,
      extension: '.html',
      recommended: contentFormat === 'html_zip',
      isAvailable: contentFormat !== 'none',
      unavailableLabel: 'Unavailable',
    },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleCloseDrawer}
      title={isRestricted ? 'Regional Copyright Notice' : 'Download Hub'}
      maxWidth="lg"
    >
      <div className="p-4 sm:p-5 space-y-3.5 sm:space-y-4 bg-card text-foreground">
        {/* Book Slip Header Summary */}
        <div className="p-3 rounded-xl bg-muted/25 border border-border shadow-xs space-y-1">
          <div className="flex items-center gap-2">
            {isRestricted ? (
              <Badge variant="outline" size="sm" className="gap-1 text-[10px] font-mono bg-amber-500/15 text-amber-700 dark:text-amber-400 sepia:text-amber-400 border border-amber-500/30">
                <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 sepia:text-amber-400" />
                Protected in {country}
              </Badge>
            ) : (
              <Badge variant="primary" size="sm" className="gap-1 text-[10px] font-mono">
                <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400" />
                Public Domain
              </Badge>
            )}
            <span className="font-mono text-[10px] sm:text-[11px] text-muted-foreground">ID #{book.id}</span>
          </div>
          <div className="rounded-md -mx-1 px-1 py-0.5">
            <h3 className="font-serif font-bold text-sm sm:text-base text-foreground line-clamp-2 leading-snug">
              {!isNetworkOffline ? (
                <Link
                  href={ROUTES.COMPENDIUM_BOOK(book.id)}
                  prefetch={false}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                >
                  {book.title}
                </Link>
              ) : (
                <span>{book.title}</span>
              )}
            </h3>
            <div className="text-[11px] sm:text-xs text-muted-foreground font-serif italic flex items-center min-w-0 mt-0.5 gap-0.5">
              <p className="truncate min-w-0">
                <CompendiumAuthorLinks
                  authors={book.authors}
                  isOffline={isNetworkOffline}
                  prefix="By "
                  onNavigate={onClose}
                />
              </p>
              <CopyBookLinkButton
                bookId={book.id}
                title={book.title}
                author={formatAuthorNames(book.authors) || 'Anonymous'}
                testId={`download-drawer-copy-meta-${book.id}`}
              />
            </div>
          </div>
        </div>

        {contentAdvisory.isMature && (
          <ContentAdvisoryBanner
            matchedSubject={contentAdvisory.matchedSubject}
            compact={true}
          />
        )}

        {isRestricted ? (
          /* Legal Restriction Banner - Neutralize all download hyperlinks */
          <CopyrightNoticeBanner
            country={country}
            ruleDescription={ruleDescription}
            publicDomainYear={publicDomainYear}
            subtext="In strict accordance with international copyright treaties, direct download files are unavailable in your region."
          />
        ) : (
          /* Formats List */
          <div className="space-y-3 sm:space-y-3.5">
            {isNetworkOffline && (
              <div
                role="status"
                data-testid="download-drawer-offline-mode-banner"
                className="flex items-start gap-2.5 p-2.5 sm:p-3 rounded-xl border border-destructive/40 bg-destructive/10 text-destructive shadow-xs"
              >
                <WifiOff className="w-4 h-4 shrink-0 mt-0.5 text-destructive" />
                <div className="space-y-0.5 text-[11px] sm:text-xs">
                  <p className="font-mono font-bold uppercase tracking-wider">
                    Offline Mode Active
                  </p>
                  <p className="text-foreground/90 font-sans leading-snug">
                    {isOffline
                      ? 'This volume is cached locally: you can export it as Plain Text (.txt), Web HTML (.html), or EPUB (.epub) or remove it from your browser cache while offline.'
                      : 'New downloads (.txt, .html, .epub) and offline saves require an internet connection. You can only export or remove already-downloaded books while offline.'}
                  </p>
                </div>
              </div>
            )}

            {/* In-App Browser Offline Reading Cache */}
            <div className="space-y-1.5">
              <h4 className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                In-App Offline Reading
              </h4>
              <div
                className={`flex items-center justify-between p-2.5 sm:p-3 rounded-xl border transition-all gap-2.5 sm:gap-3 shadow-xs ${
                  isOffline
                    ? 'border-emerald-500/40 bg-emerald-500/5'
                    : isNetworkOffline
                      ? 'border-border bg-muted/30 opacity-60'
                      : 'border-border hover:border-primary/50 bg-card'
                }`}
                data-testid="download-drawer-offline-card"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`p-1.5 sm:p-2 rounded-lg shrink-0 ${
                      isOffline ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400' : 'bg-muted text-primary'
                    }`}
                  >
                    {isOffline ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <HardDriveDownload className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-serif font-semibold text-foreground">
                        Browser Offline Cache
                      </span>
                      {isOffline ? (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-400 font-bold uppercase">
                          Downloaded
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-primary/10 text-primary font-bold">
                          Instant Reader
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-muted-foreground font-sans whitespace-normal line-clamp-2 leading-snug">
                      {isOffline
                        ? 'Cached in browser storage for instant offline reading in Bookarium.'
                        : isNetworkOffline
                           ? 'Connect to the internet to save this volume for offline reading.'
                           : 'Save directly in your browser to read inside Bookarium without internet.'}
                    </p>
                  </div>
                </div>

                <div className="shrink-0">
                  {isDownloadingThisBook ? (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled
                      className="text-xs font-mono gap-1.5"
                      aria-label={`Downloading ${book.title} for offline reading`}
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none text-primary" />
                      <span>Saving...</span>
                    </Button>
                  ) : isOffline ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => requestRemoveOfflineBook(book)}
                      className="text-xs font-mono gap-1.5 text-muted-foreground hover:text-destructive hover:border-destructive/40 hover:bg-destructive/10"
                      aria-label={`Remove offline copy of ${book.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-destructive" />
                      <span>Remove</span>
                    </Button>
                  ) : (
                    <Button
                      variant={isNetworkOffline || !canSaveOffline ? 'outline' : 'primary'}
                      size="sm"
                      disabled={isNetworkOffline || !canSaveOffline}
                      onClick={() => downloadBook(book)}
                      className="text-xs font-mono font-bold gap-1.5"
                      title={
                        !canSaveOffline
                          ? 'No readable edition is currently archived for offline storage'
                          : undefined
                      }
                      aria-label={`Save ${book.title} for offline reading`}
                    >
                      <HardDriveDownload className="w-3.5 h-3.5" />
                      <span>{!canSaveOffline ? 'Unavailable' : 'Save Offline'}</span>
                    </Button>
                  )}
                </div>
              </div>
              {offlineError && (
                <p
                  role="alert"
                  data-testid="download-offline-error"
                  className="mt-2 text-xs text-destructive font-sans"
                >
                  {offlineError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <h4 className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
                Available Zero-DRM Formats
              </h4>

              <div
                data-testid="download-formats-grid"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5"
              >
                {downloadOptions.map((option) => {
                  const activeExt: DownloadableExportExtension | null =
                    option.isAvailable && option.extension !== '.mobi' ? option.extension : null;
                  const isRowOfflineLocked = Boolean(activeExt) && isNetworkOffline && !isOffline;
                  const isRowDimmed = !activeExt || isRowOfflineLocked;
                  const isDownloadingThisOption =
                    activeExt !== null && activeExportFormat === activeExt;
                  return (
                    <div
                      key={option.format}
                      data-testid={`download-format-row-${option.extension}`}
                      aria-disabled={!option.isAvailable ? true : undefined}
                      className={`flex items-center justify-between sm:flex-col sm:items-stretch sm:justify-between p-2.5 sm:p-3 rounded-xl border border-border transition-all gap-2.5 shadow-xs ${
                        !option.isAvailable
                          ? 'bg-muted/30 opacity-60 select-none'
                          : isRowOfflineLocked
                            ? 'bg-card opacity-50 pointer-events-none select-none'
                            : 'bg-card hover:border-primary/50'
                      }`}
                    >
                      <div className="flex items-center sm:items-start gap-2.5 min-w-0">
                        <div className="p-1.5 sm:p-2 rounded-lg bg-muted shrink-0">
                          {option.icon}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-xs font-serif font-semibold ${
                                isRowDimmed ? 'text-muted-foreground' : 'text-foreground'
                              }`}
                            >
                              {option.format}
                            </span>
                            <span className="px-1 py-0.5 rounded text-[9px] font-mono bg-muted text-muted-foreground">
                              {option.extension}
                            </span>
                            {option.recommended && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-primary/10 text-primary font-bold">
                                Default
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] sm:text-[11px] text-muted-foreground font-sans whitespace-normal line-clamp-2 mt-0.5 leading-snug">
                            {option.description}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 sm:pt-1 sm:flex sm:justify-end">
                        {activeExt === null ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled
                            className="text-xs font-mono opacity-75 cursor-not-allowed sm:w-full"
                            aria-label={`${option.format} (${option.extension}) ${(option.unavailableLabel || 'Coming Soon').toLowerCase()}`}
                          >
                            {option.unavailableLabel || 'Coming Soon'}
                          </Button>
                        ) : isRowOfflineLocked ? (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled
                            className="text-xs font-mono opacity-60 sm:w-full"
                          >
                            Offline
                          </Button>
                        ) : (
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isAnyExportDownloading}
                            onClick={() => {
                              void handleDownloadFormat(activeExt);
                            }}
                            className="text-xs font-mono font-bold gap-1.5 sm:w-full"
                            aria-label={`Download ${book.title} as ${FORMAT_ARIA_LABELS[activeExt]}`}
                          >
                            {isDownloadingThisOption ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                                <span>{activeExt === '.txt' ? 'Downloading...' : 'Generating...'}</span>
                              </>
                            ) : (
                              <>
                                <Download className="w-3.5 h-3.5" />
                                <span>Download</span>
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {exportError && (
                <div
                  role="alert"
                  data-testid="download-export-error"
                  className="flex items-start gap-2 p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-[11px] font-sans"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {exportSuccessFormat && !exportError && (
                <div
                  role="status"
                  data-testid="download-export-success"
                  className="flex items-center gap-2 p-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 sepia:text-emerald-300 text-[11px] font-mono"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{EXPORT_SUCCESS_LABELS[exportSuccessFormat]}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div className="px-3 py-2 rounded-lg bg-muted/50 border border-border text-[10px] font-mono text-muted-foreground leading-relaxed">
          <p className="flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Bookarium strictly complies with international copyright laws. Plain-text, Web HTML, and EPUB downloads plus offline volumes are served directly from Bookarium&apos;s archive or generated locally in your browser. Zero keys or logins required.
            </span>
          </p>
        </div>
      </div>

      <RemoveOfflineBookModal
        isOpen={isRemoveOfflineModalOpen}
        bookTitle={book.title}
        onClose={closeRemoveOfflineModal}
        onConfirm={confirmRemoveOfflineBook}
      />
    </Modal>
  );
};
