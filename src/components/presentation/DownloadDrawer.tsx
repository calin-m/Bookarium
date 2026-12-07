'use client';

/**
 * @module src/components/presentation/DownloadDrawer
 * @scope Jurisdictional-gated book export and IndexedDB offline-bundle management modal (`DownloadDrawer`) supporting `.txt`, `.html`, `.epub`, and `.html.zip` downloads plus client-side `EPUB <-> HTML` cross-conversion (`src/lib/epub/export-rich-formats.ts`).
 * @invariant Enforce `useBookCopyright` clearance before exposing export formats, read IndexedDB `.txt`/`archiveBlob`/`coverBlob` caches before network requests to `API_ENDPOINTS.INTERNAL_API_CONTENT` (bounded by `MAX_EXPORT_COVER_BYTES` and `COVER_FETCH_TIMEOUT_MS`), distinguish `contentFormat`-unavailable formats (`Unavailable`) from `.mobi` (`Coming Soon`), surface `OfflineStorageLimitError` cleanly, render `ContentAdvisoryBanner` non-blockingly, and confirm offline eviction via `RemoveOfflineBookModal`.
 * @rationale Unifying browser exports, rich cross-conversion, and persistent offline volumes behind copyright and R2/IndexedDB guards eliminates direct third-party asset fetches and accidental local library deletion.
 * @adr ADR-016, ADR-020, ADR-069, ADR-082, ADR-084
 */

import React from 'react';
import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { Download, FileText, Globe, Smartphone, ShieldCheck, AlertTriangle, HardDriveDownload, CheckCircle2, Loader2, Trash2, WifiOff, Info } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { formatAuthorNames } from '@/lib/utils';
import { API_ENDPOINTS } from '@/config/api-endpoints';
import { getOfflineBook, getOfflineBookCover, getOfflineBookRecord } from '@/lib/offline-storage';
import {
  buildExportFilename,
  type BookExportExtension,
  type ExportBookMetadata,
  type ExportCoverAsset,
} from '@/lib/gutenberg/export-shared';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import {
  CopyBookLinkIndicator,
  CopyBookLinkBlock,
} from '@/components/ui/CursorTooltip';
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

const MAX_EXPORT_COVER_BYTES = 2 * 1024 * 1024;
const COVER_FETCH_TIMEOUT_MS = 3000;

const EXPORT_SUCCESS_LABELS: Record<DownloadableExportExtension, string> = {
  '.txt': 'Plain text (.txt) download started.',
  '.html': 'Web HTML (.html) edition download started.',
  '.epub': 'EPUB (.epub) e-book download started.',
};

const FORMAT_ARIA_LABELS: Record<DownloadableExportExtension, string> = {
  '.txt': 'plain text (.txt)',
  '.html': 'Web HTML (.html)',
  '.epub': 'EPUB (.epub)',
};

function detectCoverMimeType(
  contentTypeHeader: string | null,
  bytes: Uint8Array
): 'image/jpeg' | 'image/png' | null {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  const normalized = (contentTypeHeader ?? '').split(';')[0].trim().toLowerCase();
  if (normalized === 'image/png') return 'image/png';
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'image/jpeg';
  return null;
}

function buildExportMetadataFromBook(book: CatalogBook): ExportBookMetadata {
  return {
    id: book.id,
    title: book.title,
    authors: book.authors,
    translators: book.translators,
    languages: book.languages,
    subjects: book.subjects,
    bookshelves: book.bookshelves,
  };
}

function triggerBlobDownload(parts: BlobPart[], mimeType: string, filename: string): boolean {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return false;
  }
  const blob = new Blob(parts, { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(objectUrl);
  }
  return true;
}

async function resolvePlainTextForExport(
  targetBookId: number,
  isOfflineCached: boolean,
  isNetworkOffline: boolean,
  queryClient: QueryClient | undefined
): Promise<string> {
  let text: string | null = isOfflineCached ? await getOfflineBook(targetBookId) : null;

  if (!text || text.trim().length === 0) {
    const cachedText = queryClient?.getQueryData<string>(['book-content', undefined, targetBookId]);
    if (cachedText && cachedText.trim().length > 0) {
      text = cachedText;
    }
  }

  if (!text || text.trim().length === 0) {
    if (isNetworkOffline) {
      throw new Error('Connect to the internet to download this volume.');
    }
    const res = await fetch(`${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${targetBookId}`);
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      const fallbackMessage =
        res.status === 451
          ? 'This title is restricted in your region under local copyright law.'
          : res.status === 404
            ? 'Plain text for this title is currently unavailable in archive storage.'
            : 'Unable to download plain text right now. Please try again.';
      throw new Error(payload?.error || fallbackMessage);
    }
    const fetchedText = await res.text();
    if (!fetchedText || fetchedText.trim().length === 0) {
      throw new Error('Received empty text from archive storage.');
    }
    text = fetchedText;
    queryClient?.setQueryData(['book-content', undefined, targetBookId], text);
  }

  return text;
}

async function resolveCoverAssetForExport(
  targetBookId: number,
  isOfflineCached: boolean,
  isNetworkOffline: boolean
): Promise<ExportCoverAsset | null> {
  try {
    const cachedCoverBlob = await getOfflineBookCover(targetBookId).catch(() => null);
    if (cachedCoverBlob && cachedCoverBlob.size > 0 && cachedCoverBlob.size <= MAX_EXPORT_COVER_BYTES) {
      const cachedBuffer = await cachedCoverBlob.arrayBuffer();
      const bytes = new Uint8Array(cachedBuffer);
      const mimeType = detectCoverMimeType(cachedCoverBlob.type, bytes);
      if (mimeType && bytes.length > 0 && bytes.length <= MAX_EXPORT_COVER_BYTES) {
        return { bytes, mimeType };
      }
    }
  } catch {
    // Ignore local cover decoding failures and proceed cleanly
  }

  if (isNetworkOffline) {
    return null;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutHandle = controller
    ? setTimeout(() => {
        controller.abort();
      }, COVER_FETCH_TIMEOUT_MS)
    : null;

  try {
    const res = await fetch(
      `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${targetBookId}&type=cover`,
      controller ? { signal: controller.signal } : undefined
    );
    if (!res.ok) return null;

    const contentLengthHeader = res.headers.get('content-length');
    if (contentLengthHeader) {
      const parsedLength = Number(contentLengthHeader);
      if (Number.isFinite(parsedLength) && parsedLength > MAX_EXPORT_COVER_BYTES) {
        return null;
      }
    }

    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_EXPORT_COVER_BYTES) {
      return null;
    }

    const mimeType = detectCoverMimeType(res.headers.get('content-type'), bytes);
    return mimeType ? { bytes, mimeType } : null;
  } catch {
    return null;
  } finally {
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
  }
}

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

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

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
    setExportFeedback(null);
    setDownloadingExport(null);
    clearOfflineError?.();
    onClose();
  };

  const contentAdvisory = evaluateContentAdvisory(book.subjects, book.bookshelves);

  const contentFormat = book.content_format ?? 'txt';
  const isPlainTextBook = contentFormat === 'txt';
  const canSaveOffline = contentFormat !== 'none';

  const resolveArchiveBytesForExport = async (
    targetBookId: number,
    archiveType: 'epub' | 'html_zip'
  ): Promise<Uint8Array> => {
    if (isOffline) {
      const offlineRecord = await getOfflineBookRecord(targetBookId).catch(() => null);
      if (offlineRecord?.archiveBlob && offlineRecord.archiveBlob.size > 0) {
        return new Uint8Array(await offlineRecord.archiveBlob.arrayBuffer());
      }
    }
    if (isNetworkOffline) {
      throw new Error('Connect to the internet to download this volume.');
    }
    const res = await fetch(
      `${API_ENDPOINTS.INTERNAL_API_CONTENT}?id=${targetBookId}&type=${archiveType}`
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(
        payload?.error ||
          (res.status === 451
            ? 'This title is restricted in your region under local copyright law.'
            : 'Unable to download archive right now. Please try again.')
      );
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0) {
      throw new Error('Received empty archive from storage.');
    }
    return bytes;
  };

  const handleDownloadFormat = async (extension: DownloadableExportExtension): Promise<void> => {
    if (isRestricted || isAnyExportDownloading) return;
    if (isNetworkOffline && !isOffline) return;

    const targetBookId = book.id;
    const exportMetadata = buildExportMetadataFromBook(book);
    setDownloadingExport({ bookId: targetBookId, extension });
    setExportFeedback(null);

    try {
      let triggered = false;

      if (contentFormat === 'epub' && extension === '.epub') {
        const bytes = await resolveArchiveBytesForExport(targetBookId, 'epub');
        triggered = triggerBlobDownload(
          [new Uint8Array(bytes)],
          'application/epub+zip',
          buildExportFilename(targetBookId, book.title, '.epub')
        );
      } else if (contentFormat === 'epub' && extension === '.html') {
        const bytes = await resolveArchiveBytesForExport(targetBookId, 'epub');
        const { buildRichHtmlFromArchive } = await import('@/lib/epub/export-rich-formats');
        const htmlResult = await buildRichHtmlFromArchive(bytes, 'epub', exportMetadata, {
          theme: activeTheme,
        });
        triggered = triggerBlobDownload(
          [htmlResult.content],
          htmlResult.mimeType,
          htmlResult.filename
        );
      } else if (contentFormat === 'html_zip' && extension === '.html') {
        const bytes = await resolveArchiveBytesForExport(targetBookId, 'html_zip');
        triggered = triggerBlobDownload(
          [new Uint8Array(bytes)],
          'application/zip',
          buildExportFilename(targetBookId, book.title, '.html').replace(/\.html$/, '.html.zip')
        );
      } else if (contentFormat === 'html_zip' && extension === '.epub') {
        const bytes = await resolveArchiveBytesForExport(targetBookId, 'html_zip');
        const { buildEpubFromHtmlZipArchive } = await import('@/lib/epub/export-rich-formats');
        const epubResult = await buildEpubFromHtmlZipArchive(bytes, exportMetadata);
        triggered = triggerBlobDownload(
          [new Uint8Array(epubResult.bytes)],
          epubResult.mimeType,
          epubResult.filename
        );
      } else {
        const [text, coverAsset] = await Promise.all([
          resolvePlainTextForExport(targetBookId, isOffline, isNetworkOffline, queryClient),
          extension === '.txt'
            ? Promise.resolve<ExportCoverAsset | null>(null)
            : resolveCoverAssetForExport(targetBookId, isOffline, isNetworkOffline),
        ]);

        if (extension === '.txt') {
          triggered = triggerBlobDownload(
            [text],
            'text/plain;charset=utf-8',
            buildExportFilename(targetBookId, book.title, '.txt')
          );
        } else if (extension === '.html') {
          const { buildBookHtmlDocument } = await import('@/lib/gutenberg/export-html');
          const htmlResult = buildBookHtmlDocument(text, exportMetadata, coverAsset, {
            theme: activeTheme,
          });
          triggered = triggerBlobDownload(
            [htmlResult.content],
            htmlResult.mimeType,
            htmlResult.filename
          );
        } else {
          const { buildBookEpubArchive } = await import('@/lib/gutenberg/export-epub');
          const epubResult = buildBookEpubArchive(text, exportMetadata, coverAsset);
          triggered = triggerBlobDownload(
            [new Uint8Array(epubResult.bytes)],
            epubResult.mimeType,
            epubResult.filename
          );
        }
      }

      if (!triggered) {
        throw new Error('File export is not supported in this browser environment.');
      }

      if (isMountedRef.current) {
        setExportFeedback({ bookId: targetBookId, extension, error: null, success: true });
      }
    } catch (err) {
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
          <CopyBookLinkBlock
            bookId={book.id}
            testId={`download-drawer-copy-meta-${book.id}`}
            tooltipText={`${book.title} — by ${formatAuthorNames(book.authors) || 'Anonymous'}`}
            ariaLabel={`Copy link to ${book.title} by ${formatAuthorNames(book.authors) || 'Anonymous'}`}
            className="rounded-md -mx-1 px-1 py-0.5 hover:bg-muted/60"
          >
            <h3 className="font-serif font-bold text-sm sm:text-base text-foreground group-hover/copy:text-primary transition-colors line-clamp-2 leading-snug">
              {book.title}
            </h3>
            <p className="text-[11px] sm:text-xs text-muted-foreground font-serif italic flex items-center min-w-0 mt-0.5">
              <span className="truncate">By {formatAuthorNames(book.authors) || 'Anonymous'}</span>
              <CopyBookLinkIndicator bookId={book.id} />
            </p>
          </CopyBookLinkBlock>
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
