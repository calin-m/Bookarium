'use client';

/**
 * @module src/components/compendium/CompendiumBookDossier
 * @scope Full-page inline bibliographic dossier (`CompendiumBookDossier`) for `/compendium?book=<ID>`, surfacing cover art, all available formats/actions (including lazy-loaded progress-free `<ReaderShareModal />`), clickable authors & translators, subjects & bookshelves, relational cross-language editions (`isOriginal`), lazy-loaded featured quotes, regional-conglomerate 4-rule Public Domain Passport (with `"Your Region"` pill, contributor death-year anchor, and collapsible `Covered Countries & Exceptions` chip breakdown), and 1-click MLA/APA/Chicago/BibTeX citations.
 * @invariant Render inline inside `/compendium`'s `max-w-7xl` `<main>` canvas (zero new SSR route, zero SEO cannibalization with `/read/[id]`, native document scroll on phones/tablets, sticky 2-column desktop rail), hydrate from `initialBook` or fetch `/api/books?ids=<id>&include_restricted_metadata=true`, keep `useBookCopyright` clearance enforced on `Read Online`/`Save Offline`/`Download Formats`, reuse `<ReaderShareModal allowProgressToggle={false} showSymposiumSection={false} />` lazy-loaded on Share click, guard `Escape` exit while Share or Formats drawers are open, disable noisy Tier-2 fallback search inside `useBookTranslations` (`enableFallbackSearch: false`), load `useFeaturedQuotes([book.id])` strictly while open, derive Passport regional groups directly from `getPassportRegionGroups()`, keep the country breakdown collapsed by default, and construct every navigation link via `ROUTES.*` or `encodeURIComponent`.
 * @rationale Keeping deep bibliographic metadata, statutory copyright reasoning, translations, and scholarly citations in an on-demand dossier prevents cluttering main catalog cards and avoids minting redundant SSR pages.
 * @adr ADR-036, ADR-080, ADR-089, ADR-093
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  ArrowLeft,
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
  ChevronDown,
  ChevronUp,
  Share2,
} from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';
import { useReaderStore } from '@/stores/useReaderStore';
import { useThemeStore } from '@/stores/useThemeStore';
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
import { getPassportRegionGroups } from '@/lib/copyright-engine';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorDisplayName } from '@/lib/seo-hubs';
import { buildR2CoverUrl, formatAuthorNames } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';

const DownloadDrawer = dynamic(
  () => import('@/components/presentation/DownloadDrawer').then((mod) => mod.DownloadDrawer),
  { ssr: false }
);

const ReaderShareModal = dynamic(
  () => import('@/components/reader/ReaderShareModal').then((mod) => mod.ReaderShareModal),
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
  backLabel?: string;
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
  backLabel = 'Back to Directory',
  onClose,
  onSelectBook,
  onSelectAuthor,
}) => {
  const appTheme = useThemeStore((s) => s.theme);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('mla');
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [showPassportCountries, setShowPassportCountries] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [hasOpenedShareModal, setHasOpenedShareModal] = useState(false);
  const [prevPassportBookId, setPrevPassportBookId] = useState<number | null>(bookId);
  const [isDownloadDrawerOpen, setIsDownloadDrawerOpen] = useState(false);

  if (bookId !== prevPassportBookId) {
    setPrevPassportBookId(bookId);
    setShowPassportCountries(false);
    setIsShareModalOpen(false);
  }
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
  const passportRegionGroups = useMemo(() => getPassportRegionGroups(), []);

  const citations = useMemo(() => {
    if (!book) return null;
    const canonicalUrl = `${SITE_CONFIG.SITE_URL}${ROUTES.READ(book.id)}`;
    return buildAcademicCitations(book, canonicalUrl);
  }, [book]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDownloadDrawerOpen && !isShareModalOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, isDownloadDrawerOpen, isShareModalOpen, onClose]);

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
    <article
      data-testid="compendium-book-dossier"
      aria-labelledby="compendium-dossier-title"
      className="space-y-8 pb-20"
    >
      {/* Top Bar: Back top-left (consistent with Directory & /copyright) */}
      <div className="flex items-center justify-between gap-4 flex-wrap pb-4 border-b border-border">
        <button
          ref={closeButtonRef}
          type="button"
          onClick={onClose}
          data-testid="compendium-dossier-close"
          className="text-xs font-mono uppercase tracking-wider text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
        <p className="text-[11px] font-mono uppercase tracking-widest text-primary font-semibold">
          Bibliographic Dossier • Archive #{bookId}
        </p>
      </div>

      {!book && isFetchingBook ? (
        <div className="py-20 text-center text-sm font-mono text-muted-foreground rounded-2xl border border-border bg-card">
          Hydrating catalog record #{bookId}…
        </div>
      ) : !book ? (
        <div className="py-20 text-center space-y-3 rounded-2xl border border-border bg-card">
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
        <div className="space-y-6">
          {/* Full-width Header (single h1 above the fold on phone, tablet & desktop) */}
          <div className="space-y-1.5">
            <h1
              id="compendium-dossier-title"
              className="text-2xl sm:text-4xl font-serif font-bold tracking-tight text-balance text-foreground"
            >
              {book.title}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground font-sans">
              {authorSummary}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-6 lg:gap-8 items-start">
          {/* Left Sticky Rail: Cover, Status & Clean 2-Tier Actions */}
          <aside className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-booksaw lg:sticky lg:top-24">
            <div className="w-44 sm:w-52 lg:w-full aspect-[2/3] rounded-xl overflow-hidden bg-muted border border-border shadow-sm mx-auto lg:mx-0">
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
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                  <BookOpen className="w-8 h-8 text-primary/50 mb-2" />
                  <span className="text-xs font-mono text-muted-foreground line-clamp-4">
                    {book.title}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-1.5 text-[11px] font-mono">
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
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 sepia:text-amber-300">
                  <Lock className="w-3 h-3" />
                  Protected ({country})
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300">
                  <CheckCircle2 className="w-3 h-3" />
                  Public Domain ({country})
                </span>
              )}
            </div>

            {/* Primary Actions: Clean 2-Tier Stack */}
            <div className="space-y-2 pt-1">
              {isRestricted || isUnavailableOffline ? (
                <Button variant="outline" size="sm" disabled className="w-full gap-1.5 opacity-60">
                  {isRestricted ? <Lock className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                  {isRestricted ? 'Restricted' : 'Offline Only'}
                </Button>
              ) : (
                <Link
                  href={ROUTES.READ(book.id)}
                  prefetch={false}
                  onClick={() => useReaderStore.getState().openReader(book)}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-mono uppercase tracking-wider font-bold hover:opacity-90 transition-opacity"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Read Online
                </Link>
              )}

              <div className={`grid gap-2 ${!isRestricted ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {!isRestricted && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full h-9 justify-center gap-1.5"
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

                <button
                  type="button"
                  data-testid={`dossier-share-btn-${book.id}`}
                  aria-label={`Share ${book.title}`}
                  onClick={() => {
                    setHasOpenedShareModal(true);
                    setIsShareModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-md border border-border bg-background text-xs font-mono text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Share</span>
                </button>
              </div>

              <div
                className={`grid gap-2 ${
                  !isRestricted && book.content_format !== 'none' ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                {!isRestricted && book.content_format !== 'none' && (
                  <OfflineToggleIconButton
                    variant="bookmark-card"
                    isOffline={isOffline}
                    isDownloading={isDownloadingOffline}
                    isUnavailableOffline={isUnavailableOffline}
                    onClick={handleOfflineToggle}
                    dataTestId="dossier-offline-toggle-btn"
                    className="w-full h-9 sm:w-full sm:h-9 rounded-md after:inset-0"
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
                  className={`w-full h-9 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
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
                  className={`w-full h-9 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                    isSaved
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'bg-background border-border text-muted-foreground hover:text-primary'
                  }`}
                >
                  <Library className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Available Formats Row */}
            {book.content_format !== 'none' && (
              <div className="space-y-1.5 pt-3 border-t border-border">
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
          </aside>

          {/* Right Content Column: Full Bibliographic Record */}
          <div className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6 shadow-booksaw">
            {/* Contributors: Authors & Translators */}
            <section className="space-y-3">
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
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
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
                <div className="space-y-1">
                  <h3 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                    <Scale className="w-3.5 h-3.5 text-primary" />
                    Public Domain Passport
                  </h3>
                  {passport.latestDeathYear !== null && (
                    <p
                      className="text-[11px] font-mono text-muted-foreground"
                      data-testid="dossier-passport-anchor"
                    >
                      Anchor: latest contributor death year{' '}
                      <span className="text-foreground font-semibold">
                        {passport.latestDeathYear}
                      </span>
                      {passport.anchorContributorLabel ? ` (${passport.anchorContributorLabel})` : ''}
                    </p>
                  )}
                </div>

                {isRestricted && evaluation.reason && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5">
                    {evaluation.reason}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {passport.entries.map((entry) => (
                    <div
                      key={entry.rule}
                      className={`p-3 rounded-lg border text-xs space-y-1.5 ${
                        entry.isUserJurisdiction
                          ? 'border-primary/50 bg-primary/5'
                          : 'border-border bg-background'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono font-semibold text-foreground leading-snug">
                          {entry.label}
                        </span>
                        <span
                          className={`text-[10px] font-mono uppercase font-bold shrink-0 ${
                            entry.isAllowed
                              ? 'text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300'
                              : 'text-amber-700 dark:text-amber-400 sepia:text-amber-300'
                          }`}
                        >
                          {entry.isAllowed ? 'Cleared' : 'Restricted'}
                        </span>
                      </div>

                      {entry.isUserJurisdiction && entry.userMembershipLabel && (
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            data-testid="dossier-passport-user-region"
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold bg-primary/15 text-primary border border-primary/25"
                          >
                            Your Region: {entry.userMembershipLabel}
                          </span>
                        </div>
                      )}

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

                {/* Collapsible Covered Countries & Exceptions Breakdown */}
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={showPassportCountries}
                    aria-controls="dossier-passport-regions-panel"
                    data-testid="dossier-passport-countries-toggle"
                    onClick={() => setShowPassportCountries((prev) => !prev)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-mono font-semibold text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors cursor-pointer"
                  >
                    <span>Covered Countries &amp; Exceptions</span>
                    {showPassportCountries ? (
                      <ChevronUp className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    )}
                  </button>

                  {showPassportCountries && (
                    <div
                      id="dossier-passport-regions-panel"
                      data-testid="dossier-passport-regions-panel"
                      className="px-3 pb-3 pt-2 border-t border-border space-y-3 text-[11px] max-h-64 overflow-y-auto overscroll-contain"
                    >
                      {passportRegionGroups.map((group) => (
                        <div key={group.id} className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-mono font-semibold text-foreground">
                              {group.label}
                              {group.countries.length > 0 ? ` · ${group.countries.length}` : ''}
                            </span>
                            <span className="text-[10px] font-mono text-muted-foreground">
                              {group.ruleLabel}
                            </span>
                          </div>
                          {group.note && (
                            <p className="text-[10px] font-sans text-muted-foreground leading-snug">
                              {group.note}
                            </p>
                          )}
                          {group.countries.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {group.countries.map((item) => {
                                const isActiveCountry = item.code === passport.userCountry;
                                return (
                                  <span
                                    key={`${group.id}-${item.code}`}
                                    data-testid={
                                      isActiveCountry
                                        ? `passport-country-active-${group.id}-${item.code}`
                                        : undefined
                                    }
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono border ${
                                      isActiveCountry
                                        ? 'border-primary/60 bg-primary/15 text-primary font-bold'
                                        : 'border-border bg-card text-muted-foreground'
                                    }`}
                                  >
                                    {item.name}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}

                      <p className="pt-2 border-t border-border text-[10px] font-sans text-muted-foreground leading-relaxed">
                        Special national exceptions (such as France&apos;s wartime prorogations or the UK&apos;s{' '}
                        <em>Peter Pan</em> perpetual royalty right) cannot be derived from country codes alone and are governed by our{' '}
                        <Link
                          href={ROUTES.COPYRIGHT}
                          prefetch={false}
                          className="text-primary font-medium hover:underline underline-offset-4"
                        >
                          Copyright &amp; Takedown Policy
                        </Link>
                        .
                      </p>
                    </div>
                  )}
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
                    {passages.slice(0, 6).map((passage, idx) => (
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
                <div className="rounded-lg border border-border bg-background overflow-hidden">
                  <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/30">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-semibold">
                      {citationStyle.toUpperCase()} Citation
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyCitation}
                      data-testid="dossier-copy-citation-btn"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-card text-[10px] font-mono uppercase hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                    >
                      {copiedCitation ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 sepia:text-emerald-300" />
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
                  <pre className="p-3 text-xs font-mono whitespace-pre-wrap break-words text-foreground/90">
                    {citations[citationStyle]}
                  </pre>
                </div>
              </section>
            )}
          </div>
        </div>
        </div>
      )}

      {hasOpenedDownloadDrawer && book && (
        <DownloadDrawer
          book={book}
          isOpen={isDownloadDrawerOpen}
          onClose={() => setIsDownloadDrawerOpen(false)}
        />
      )}

      {hasOpenedShareModal && book && (
        <ReaderShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          bookId={book.id}
          title={book.title}
          author={authorSummary}
          theme={appTheme}
          layout="modal"
          allowProgressToggle={false}
          showSymposiumSection={false}
          titleLabel="Share Book Card"
          cardKindLabel="book card"
        />
      )}
    </article>
  );
};
