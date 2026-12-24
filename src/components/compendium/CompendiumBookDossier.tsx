'use client';

/**
 * @module src/components/compendium/CompendiumBookDossier
 * @scope Accessible slide-over/modal bibliographic dossier (`CompendiumBookDossier`) for `/compendium?book=<ID>`, surfacing cover art, all available formats/actions, clickable authors & translators, subjects & bookshelves, relational cross-language editions (`isOriginal`), lazy-loaded featured quotes, 4-rule Public Domain Passport, and 1-click MLA/APA/Chicago/BibTeX citations.
 * @invariant Hydrate from the in-memory `initialBook` when supplied or fetch `/api/books?ids=<id>&include_restricted_metadata=true` on cold deep-links, keep `useBookCopyright` clearance enforced on `Read Online`/`Save Offline`/`Download Formats`, disable noisy Tier-2 fallback search inside `useBookTranslations` (`enableFallbackSearch: false`), load `useFeaturedQuotes([book.id])` strictly while open, and construct every navigation link via `ROUTES.*` or `encodeURIComponent`.
 * @rationale Keeping deep bibliographic metadata, statutory copyright reasoning, translations, and scholarly citations in an on-demand dossier prevents cluttering main catalog cards and avoids minting redundant SSR pages.
 * @adr ADR-036, ADR-080, ADR-089, ADR-093
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  X,
  BookOpen,
  Download,
  Heart,
  Library,
  Lock,
  WifiOff,
  CheckCircle2,
  Quote,
  Globe,
  FileText,
  Copy,
  Check,
  Scale,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { useReaderStore } from '@/stores/useReaderStore';
import { useBookshelfStore, useIsBookFavorite, useIsBookSaved } from '@/stores/useBookshelfStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useOfflineCoverImage } from '@/hooks/useOfflineCoverImage';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useBooks, useFeaturedQuotes } from '@/hooks/queries/useBooks';
import { useBookTranslations } from '@/hooks/queries/useBookTranslations';
import {
  buildAcademicCitations,
  buildPublicDomainPassport,
  type AcademicCitations,
} from '@/lib/compendium-utils';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorDisplayName } from '@/lib/seo-hubs';
import { buildR2CoverUrl, formatAuthorNames } from '@/lib/utils';
import {
  CopyBookLinkIndicator,
  handleCopyBookLinkClick,
} from '@/components/ui/CursorTooltip';
import { Button } from '@/components/ui/Button';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';

const DownloadDrawer = dynamic(
  () => import('@/components/presentation/DownloadDrawer').then((mod) => mod.DownloadDrawer),
  { ssr: false }
);

type CitationStyle = keyof AcademicCitations;

const CITATION_TABS: ReadonlyArray<{ id: CitationStyle; label: string }> = [
  { id: 'mla', label: 'MLA' },
  { id: 'apa', label: 'APA' },
  { id: 'chicago', label: 'Chicago' },
  { id: 'bibtex', label: 'BibTeX' },
];

export interface CompendiumBookDossierProps {
  bookId: number | null;
  initialBook?: CatalogBook | null;
  onClose: () => void;
  onSelectBook?: (bookId: number) => void;
  onSelectAuthor?: (authorName: string) => void;
}

const FORMAT_LABELS: Record<string, string> = {
  txt: 'Plain Text (.txt)',
  epub: 'EPUB Archive (.epub)',
  html_zip: 'Illustrated HTML (.html)',
  none: 'Metadata Only',
};

export const CompendiumBookDossier: React.FC<CompendiumBookDossierProps> = ({
  bookId,
  initialBook = null,
  onClose,
  onSelectBook,
  onSelectAuthor,
}) => {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('mla');
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [isDownloadDrawerOpen, setIsDownloadDrawerOpen] = useState(false);
  const [hasOpenedDownloadDrawer, setHasOpenedDownloadDrawer] = useState(false);
  const citationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isOpen = typeof bookId === 'number' && bookId > 0;
  const shouldFetchBook = Boolean(isOpen && (!initialBook || initialBook.id !== bookId));

  const { data: fetchedBatch, isLoading: isFetchingBook } = useBooks(
    {
      ids: bookId ?? undefined,
      includeRestrictedMetadata: true,
    },
    { enabled: shouldFetchBook }
  );

  const book: CatalogBook | null = useMemo(() => {
    if (!isOpen) return null;
    if (initialBook && initialBook.id === bookId) return initialBook;
    return fetchedBatch?.results?.find((entry) => entry.id === bookId) ?? null;
  }, [isOpen, initialBook, bookId, fetchedBatch]);

  const { isOffline: isNetworkOffline } = useNetworkStatus();
  const {
    isBookOffline,
    downloadBook,
    removeBook,
    downloadingBookId,
  } = useOfflineBooks();
  const isOffline = book ? isBookOffline(book.id) : false;
  const isDownloadingOffline = book ? downloadingBookId === book.id : false;
  const isUnavailableOffline = isNetworkOffline && !isOffline;

  const {
    imageError,
    activeCoverUrl,
    handleImageError,
    handleImageLoad,
  } = useOfflineCoverImage(book?.id ?? 0, isOffline, book ? buildR2CoverUrl(book.id) : undefined);

  const { country, evaluation, isRestricted } = useBookCopyright(book);
  const isSaved = useIsBookSaved(book?.id ?? -1);
  const isFavorite = useIsBookFavorite(book?.id ?? -1);
  const toggleSaveBook = useBookshelfStore((s) => s.toggleSaveBook);
  const toggleFavoriteBook = useBookshelfStore((s) => s.toggleFavoriteBook);

  const primaryAuthorRaw = book?.authors?.[0]?.name || '';
  const { translations } = useBookTranslations(
    book?.title,
    primaryAuthorRaw,
    book?.id,
    book?.languages,
    Boolean(isOpen && book && !isNetworkOffline),
    undefined,
    { enableFallbackSearch: false }
  );

  const { data: quotesMap, isLoading: isLoadingQuotes } = useFeaturedQuotes(
    book && isOpen && !isNetworkOffline ? [book.id] : []
  );
  const passages = book ? quotesMap?.[book.id] ?? [] : [];

  const passport = useMemo(
    () => (book ? buildPublicDomainPassport(book, country) : null),
    [book, country]
  );

  const citations = useMemo(() => {
    if (!book) return null;
    const canonicalUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`;
    return buildAcademicCitations(book, canonicalUrl);
  }, [book]);

  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus?.();
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (citationTimerRef.current) clearTimeout(citationTimerRef.current);
    };
  }, []);

  if (!isOpen) return null;

  const handleCopyCitation = () => {
    if (!citations) return;
    const text = citations[citationStyle];
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedCitation(true);
    if (citationTimerRef.current) clearTimeout(citationTimerRef.current);
    citationTimerRef.current = setTimeout(() => setCopiedCitation(false), 1800);
  };

  const handleOfflineToggle = () => {
    if (!book || isRestricted || isUnavailableOffline) return;
    if (isOffline) {
      void removeBook(book.id);
    } else {
      void downloadBook(book);
    }
  };

  const authorSummary = book ? formatAuthorNames(book.authors) || 'Anonymous' : '';
  const availableFormats: Array<{ code: string; label: string; isNative: boolean }> = book
    ? [
        { code: 'txt', label: 'Plain Text (.txt)', isNative: book.content_format === 'txt' },
        { code: 'epub', label: 'EPUB (.epub)', isNative: book.content_format === 'epub' },
        {
          code: 'html_zip',
          label: 'Web HTML (.html)',
          isNative: book.content_format === 'html_zip',
        },
      ]
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-background/70 backdrop-blur-xs"
      data-testid="compendium-book-dossier-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="compendium-dossier-title"
        data-testid="compendium-book-dossier"
        className="relative w-full max-w-2xl h-full overflow-y-auto bg-card text-foreground border-l border-border shadow-2xl p-5 sm:p-7 space-y-6"
      >
        {/* Top Bar */}
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
              Bibliographic Dossier • Archive #{bookId}
            </p>
            <h2
              id="compendium-dossier-title"
              className="text-xl sm:text-2xl font-serif font-bold tracking-tight mt-1 text-balance"
            >
              {book?.title || (isFetchingBook ? 'Loading edition details…' : `Volume #${bookId}`)}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close book dossier"
            data-testid="compendium-dossier-close"
            className="h-9 w-9 shrink-0 rounded-full border border-border bg-background hover:border-primary/50 hover:text-primary flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!book && isFetchingBook ? (
          <div className="py-16 text-center text-sm font-mono text-muted-foreground">
            Hydrating catalog record #{bookId}…
          </div>
        ) : !book ? (
          <div className="py-16 text-center space-y-3">
            <p className="text-sm font-serif text-foreground">
              Edition #{bookId} could not be loaded.
            </p>
            {isNetworkOffline && (
              <p className="text-xs font-mono text-amber-700 dark:text-amber-400 inline-flex items-center gap-1.5">
                <WifiOff className="w-3.5 h-3.5" />
                Connect to the internet to inspect uncached volumes.
              </p>
            )}
          </div>
        ) : (
          <>
            {/* Hero Cover + Primary Actions */}
            <div className="flex flex-col sm:flex-row gap-5">
              <div className="w-28 sm:w-32 aspect-[2/3] shrink-0 rounded-lg overflow-hidden bg-muted border border-border shadow-sm mx-auto sm:mx-0">
                {activeCoverUrl && !imageError ? (
                  <img
                    src={activeCoverUrl}
                    alt={`Cover of ${book.title}`}
                    onLoad={handleImageLoad}
                    onError={handleImageError}
                    className={`w-full h-full object-cover ${
                      isRestricted ? 'grayscale opacity-80' : ''
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center">
                    <BookOpen className="w-6 h-6 text-primary/50 mb-1" />
                    <span className="text-[10px] font-mono text-muted-foreground line-clamp-3">
                      {book.title}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                    #{book.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                    {FORMAT_LABELS[book.content_format ?? 'txt'] ?? 'Plain Text'}
                  </span>
                  {typeof book.download_count === 'number' && book.download_count > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-muted border border-border text-muted-foreground">
                      {book.download_count.toLocaleString('en-US')} reads
                    </span>
                  )}
                  {isRestricted ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400">
                      <Lock className="w-3 h-3" />
                      Protected ({country})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" />
                      Public Domain ({country})
                    </span>
                  )}
                </div>

                {/* Primary Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isRestricted || isUnavailableOffline ? (
                    <Button variant="outline" size="sm" disabled className="gap-1.5 opacity-60">
                      {isRestricted ? <Lock className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                      {isRestricted ? 'Restricted' : 'Offline Only'}
                    </Button>
                  ) : (
                    <Link
                      href={ROUTES.READ(book.id)}
                      prefetch={false}
                      onClick={() => useReaderStore.getState().openReader(book)}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-mono uppercase tracking-wider font-bold hover:opacity-90 transition-opacity"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      Read Online
                    </Link>
                  )}

                  {!isRestricted && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      data-testid="dossier-download-btn"
                      onClick={() => {
                        setHasOpenedDownloadDrawer(true);
                        setIsDownloadDrawerOpen(true);
                      }}
                    >
                      <Download className="w-3.5 h-3.5" />
                      Formats
                    </Button>
                  )}

                  {!isRestricted && book.content_format !== 'none' && (
                    <OfflineToggleIconButton
                      variant="bookmark-card"
                      isOffline={isOffline}
                      isDownloading={isDownloadingOffline}
                      isUnavailableOffline={isUnavailableOffline}
                      onClick={handleOfflineToggle}
                      dataTestId="dossier-offline-toggle-btn"
                      ariaLabel={
                        isOffline
                          ? `Remove offline copy of ${book.title}`
                          : `Save ${book.title} for offline reading`
                      }
                      title={isOffline ? 'Remove offline copy' : 'Save for offline reading'}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => toggleFavoriteBook(book)}
                    aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                    data-testid="dossier-favorite-btn"
                    className={`h-8 w-8 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                      isFavorite
                        ? 'bg-destructive border-destructive text-destructive-foreground'
                        : 'bg-background border-border text-muted-foreground hover:text-destructive'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleSaveBook(book)}
                    aria-label={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
                    data-testid="dossier-bookshelf-btn"
                    className={`h-8 w-8 rounded border flex items-center justify-center transition-colors cursor-pointer ${
                      isSaved
                        ? 'bg-primary border-primary text-primary-foreground'
                        : 'bg-background border-border text-muted-foreground hover:text-primary'
                    }`}
                  >
                    <Library className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    data-testid={`dossier-copy-link-${book.id}`}
                    data-copy-book-id={book.id}
                    data-tooltip={`${book.title} — by ${authorSummary}`}
                    aria-label={`Copy share link for ${book.title}`}
                    onClick={(e) => handleCopyBookLinkClick(e, book.id)}
                    className="group/copy inline-flex items-center gap-1 h-8 px-2.5 rounded border border-border bg-background text-xs font-mono text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                  >
                    <span>Share</span>
                    <CopyBookLinkIndicator bookId={book.id} className="ml-0" />
                  </button>
                </div>

                {/* Available Formats Row */}
                {book.content_format !== 'none' && (
                  <div className="space-y-1 pt-1">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                      Available Export Formats
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {availableFormats.map((fmt) => (
                        <span
                          key={fmt.code}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border ${
                            fmt.isNative
                              ? 'border-primary/40 bg-primary/10 text-primary font-semibold'
                              : 'border-border bg-background text-muted-foreground'
                          }`}
                        >
                          <FileText className="w-3 h-3" />
                          {fmt.label}
                          {fmt.isNative ? ' (Source)' : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Contributors: Authors & Translators */}
            <section className="space-y-3 border-t border-border pt-4">
              <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                Contributors
              </h3>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {(book.authors?.length ? book.authors : [{ name: 'Anonymous' }]).map((author, idx) => {
                    const display = formatAuthorDisplayName(author.name) || author.name;
                    const years =
                      typeof author.birth_year === 'number' || typeof author.death_year === 'number'
                        ? ` (${author.birth_year ?? '?'}–${author.death_year ?? '?'})`
                        : '';
                    const isPlaceholder = isPlaceholderAuthor(author.name);
                    if (isPlaceholder) {
                      return (
                        <span
                          key={`author-${idx}`}
                          className="px-2.5 py-1 rounded-lg border border-border bg-background text-xs font-sans text-muted-foreground"
                        >
                          {display}
                        </span>
                      );
                    }
                    return (
                      <Link
                        key={`author-${author.name}-${idx}`}
                        href={ROUTES.COMPENDIUM_AUTHOR(author.name)}
                        prefetch={false}
                        onClick={(e) => {
                          if (onSelectAuthor) {
                            e.preventDefault();
                            onSelectAuthor(author.name);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-border bg-background hover:border-primary/50 hover:text-primary text-xs font-sans transition-colors"
                      >
                        <span className="font-semibold">{display}</span>
                        <span className="text-muted-foreground">{years}</span>
                        <span className="ml-1.5 text-[10px] font-mono uppercase text-primary/80">
                          Author
                        </span>
                      </Link>
                    );
                  })}
                </div>

                {Array.isArray(book.translators) && book.translators.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {book.translators.map((translator, idx) => {
                      const display = formatAuthorDisplayName(translator.name) || translator.name;
                      const years =
                        typeof translator.birth_year === 'number' ||
                        typeof translator.death_year === 'number'
                          ? ` (${translator.birth_year ?? '?'}–${translator.death_year ?? '?'})`
                          : '';
                      return (
                        <Link
                          key={`translator-${translator.name}-${idx}`}
                          href={ROUTES.COMPENDIUM_AUTHOR(translator.name)}
                          prefetch={false}
                          onClick={(e) => {
                            if (onSelectAuthor) {
                              e.preventDefault();
                              onSelectAuthor(translator.name);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg border border-border bg-background hover:border-primary/50 hover:text-primary text-xs font-sans transition-colors"
                        >
                          <span>{display}</span>
                          <span className="text-muted-foreground">{years}</span>
                          <span className="ml-1.5 text-[10px] font-mono uppercase text-muted-foreground">
                            Translator
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Subjects & Bookshelves */}
            {(book.subjects?.length > 0 || book.bookshelves?.length > 0) && (
              <section className="space-y-3 border-t border-border pt-4">
                <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                  Subjects & Archive Shelves
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {book.subjects?.slice(0, 12).map((subject) => (
                    <Link
                      key={`sub-${subject}`}
                      href={`/?topic=${encodeURIComponent(subject)}`}
                      prefetch={false}
                      className="px-2.5 py-1 rounded-full text-[11px] font-mono border border-border bg-background hover:border-primary/50 hover:text-primary transition-colors"
                    >
                      {subject}
                    </Link>
                  ))}
                  {book.bookshelves?.slice(0, 8).map((shelf) => (
                    <Link
                      key={`shelf-${shelf}`}
                      href={`/?bookshelf=${encodeURIComponent(shelf)}`}
                      prefetch={false}
                      className="px-2.5 py-1 rounded-full text-[11px] font-mono border border-primary/30 bg-primary/5 text-primary hover:bg-primary/10 transition-colors"
                    >
                      {shelf}
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Multilingual Editions */}
            {translations.length > 1 && (
              <section className="space-y-3 border-t border-border pt-4">
                <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-primary" />
                  Multilingual Editions ({translations.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {translations.map((edition) => (
                    <button
                      key={`tr-${edition.bookId}-${edition.languageCode}`}
                      type="button"
                      disabled={edition.isCurrent}
                      onClick={() => onSelectBook?.(edition.bookId)}
                      className={`text-left p-2.5 rounded-lg border text-xs transition-colors ${
                        edition.isCurrent
                          ? 'border-primary/50 bg-primary/5 text-foreground cursor-default'
                          : 'border-border bg-background hover:border-primary/50 cursor-pointer'
                      }`}
                    >
                      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        {edition.languageLabel}
                        {edition.isOriginal && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold">
                            Original
                          </span>
                        )}
                        {edition.isCurrent && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary font-semibold">
                            Current
                          </span>
                        )}
                      </span>
                      <span className="block font-serif font-semibold truncate mt-0.5">
                        {edition.title}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* 4-Rule Public Domain Passport */}
            {passport && (
              <section className="space-y-3 border-t border-border pt-4" data-testid="dossier-copyright-passport">
                <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-primary" />
                  Public Domain Passport
                </h3>
                {isRestricted && evaluation.reason && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5">
                    {evaluation.reason}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {passport.entries.map((entry) => (
                    <div
                      key={entry.rule}
                      className={`p-3 rounded-lg border text-xs space-y-1 ${
                        entry.isUserJurisdiction
                          ? 'border-primary/50 bg-primary/5'
                          : 'border-border bg-background'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {entry.label}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase font-bold ${
                            entry.isAllowed
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {entry.isAllowed ? 'Cleared' : 'Restricted'}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        {entry.isAllowed && entry.enteredPublicDomainYear
                          ? `Entered public domain in ${entry.enteredPublicDomainYear}`
                          : !entry.isAllowed && entry.publicDomainYear
                            ? `Projected public domain: ${entry.publicDomainYear}`
                            : entry.statutoryBasis}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Featured Quotes */}
            {(isLoadingQuotes || passages.length > 0) && (
              <section className="space-y-3 border-t border-border pt-4">
                <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Quote className="w-3.5 h-3.5 text-primary" />
                  Featured Passages
                </h3>
                {isLoadingQuotes ? (
                  <p className="text-xs font-mono text-muted-foreground">Loading passages…</p>
                ) : (
                  <div className="space-y-2">
                    {passages.slice(0, 4).map((passage, idx) => (
                      <blockquote
                        key={`quote-${idx}`}
                        className="border-l-2 border-primary/50 pl-3 py-1 text-sm font-serif italic text-foreground/90"
                      >
                        “{passage.quoteExcerpt}”
                      </blockquote>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Academic Citations */}
            {citations && (
              <section className="space-y-3 border-t border-border pt-4" data-testid="dossier-citations">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                    Academic Citations
                  </h3>
                  <div className="flex items-center gap-1">
                    {CITATION_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setCitationStyle(tab.id);
                          setCopiedCitation(false);
                        }}
                        className={`px-2 py-1 rounded text-[10px] font-mono uppercase font-semibold border transition-colors cursor-pointer ${
                          citationStyle === tab.id
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="relative rounded-lg border border-border bg-background p-3 pr-20">
                  <pre className="text-xs font-mono whitespace-pre-wrap break-words text-foreground/90">
                    {citations[citationStyle]}
                  </pre>
                  <button
                    type="button"
                    onClick={handleCopyCitation}
                    data-testid="dossier-copy-citation-btn"
                    className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-card text-[10px] font-mono uppercase hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                  >
                    {copiedCitation ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        {hasOpenedDownloadDrawer && book && (
          <DownloadDrawer
            book={book}
            isOpen={isDownloadDrawerOpen}
            onClose={() => setIsDownloadDrawerOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
