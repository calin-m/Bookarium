'use client';

/**
 * @module src/components/compendium/CompendiumBookDossier
 * @scope Full-page inline bibliographic dossier (`CompendiumBookDossier`) for `/compendium?book=<ID>`, surfacing cover art, all available formats/actions (including lazy-loaded progress-free `<ReaderShareModal />`), clickable authors & translators, subjects & bookshelves, relational cross-language editions (`isOriginal`), lazy-loaded featured quotes, regional-conglomerate 4-rule Public Domain Passport (with `"Your Region"` pill, contributor death-year anchor, and collapsible `Covered Countries & Exceptions` chip breakdown), and 1-click MLA/APA/Chicago/BibTeX citations.
 * @invariant Render inline inside `/compendium`'s `max-w-7xl` `<main>` canvas (zero new SSR route, zero SEO cannibalization with `/read/[id]`, native document scroll on phones/tablets, sticky 2-column desktop rail), hydrate from `initialBook` or fetch `/api/books?ids=<id>&include_restricted_metadata=true&include_quotes=true` in a single request (skipping `useFeaturedQuotes` whenever `Array.isArray(book.quotes)` is already present), keep `useBookCopyright` clearance enforced on `Read Online`/`Save Offline`/`Download Formats`, reuse `<ReaderShareModal allowProgressToggle={false} showSymposiumSection={false} />` lazy-loaded on Share click, guard `Escape` exit while Share or Formats drawers are open, disable noisy Tier-2 fallback search inside `useBookTranslations` (`enableFallbackSearch: false`), load `useFeaturedQuotes([book.id])` strictly while open when inline quotes are absent, delegate the 4-rule Public Domain Passport to `<CompendiumPublicDomainPassport />`, and construct every navigation link via `ROUTES.*` or `encodeURIComponent`.
 * @rationale Keeping deep bibliographic metadata, statutory copyright reasoning, translations, and scholarly citations in an on-demand dossier prevents cluttering main catalog cards and avoids minting redundant SSR pages.
 * @adr ADR-036, ADR-080, ADR-089, ADR-093
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { ArrowLeft, Globe, Quote, WifiOff } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { useThemeStore } from '@/stores/useThemeStore';
import { useBookshelfStore, useIsBookFavorite, useIsBookSaved } from '@/stores/useBookshelfStore';
import { useBookCopyright } from '@/hooks/useBookCopyright';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import { useOfflineCoverImage } from '@/hooks/useOfflineCoverImage';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useBooks, useFeaturedQuotes } from '@/hooks/queries/useBooks';
import { useBookTranslations } from '@/hooks/queries/useBookTranslations';
import { formatAuthorLifespan, isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorDisplayName } from '@/lib/seo-hubs';
import { buildR2CoverUrl, formatAuthorNames } from '@/lib/utils';
import { CompendiumDossierActionRail } from '@/components/compendium/CompendiumDossierActionRail';
import { CompendiumPublicDomainPassport } from '@/components/compendium/CompendiumPublicDomainPassport';
import { CompendiumAcademicCitations } from '@/components/compendium/CompendiumAcademicCitations';
import { Skeleton } from '@/components/ui/Skeleton';

const DownloadDrawer = dynamic(
  () => import('@/components/presentation/DownloadDrawer').then((mod) => mod.DownloadDrawer),
  { ssr: false }
);

const ReaderShareModal = dynamic(
  () => import('@/components/reader/ReaderShareModal').then((mod) => mod.ReaderShareModal),
  { ssr: false }
);

export interface CompendiumBookDossierProps {
  bookId: number | null;
  initialBook?: CatalogBook | null;
  backLabel?: string;
  onClose: () => void;
  onSelectBook?: (bookId: number) => void;
  onSelectAuthor?: (authorName: string) => void;
}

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
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [hasOpenedShareModal, setHasOpenedShareModal] = useState(false);
  const [prevPassportBookId, setPrevPassportBookId] = useState<number | null>(bookId);
  const [isDownloadDrawerOpen, setIsDownloadDrawerOpen] = useState(false);

  if (bookId !== prevPassportBookId) {
    setPrevPassportBookId(bookId);
    setIsShareModalOpen(false);
  }
  const [hasOpenedDownloadDrawer, setHasOpenedDownloadDrawer] = useState(false);

  const isOpen = typeof bookId === 'number' && bookId > 0;
  const shouldFetchBook = Boolean(isOpen && (!initialBook || initialBook.id !== bookId));

  const { data: fetchedBatch, isLoading: isFetchingBook } = useBooks(
    {
      ids: bookId ?? undefined,
      includeRestrictedMetadata: true,
      includeQuotes: true,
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

  const hasInlineQuotes = Boolean(book && Array.isArray(book.quotes));
  const { data: quotesMap, isLoading: isLoadingQuotes } = useFeaturedQuotes(
    book && isOpen && !isNetworkOffline && !hasInlineQuotes ? [book.id] : []
  );
  const passages = hasInlineQuotes
    ? (book?.quotes ?? [])
    : book
      ? (quotesMap?.[book.id] ?? [])
      : [];

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDownloadDrawerOpen && !isShareModalOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, bookId, isDownloadDrawerOpen, isShareModalOpen, onClose]);

  if (!isOpen) return null;

  const handleOfflineToggle = () => {
    if (!book || isRestricted || isUnavailableOffline) return;
    if (isOffline) {
      void removeBook(book.id);
    } else {
      void downloadBook(book);
    }
  };

  const authorSummary = book ? formatAuthorNames(book.authors) || 'Anonymous' : '';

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
        <div
          role="status"
          className="space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-7 shadow-booksaw"
        >
          <span className="sr-only">Hydrating catalog record #{bookId}…</span>
          <div className="space-y-2">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-1/3" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6">
            <div className="space-y-3">
              <Skeleton className="aspect-[2/3] w-full rounded-xl" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
            <div className="space-y-4">
              <Skeleton className="h-4 w-32" />
              <div className="flex flex-wrap gap-2">
                <Skeleton className="h-7 w-28" />
                <Skeleton className="h-7 w-32" />
              </div>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          </div>
        </div>
      ) : !book ? (
        <div className="py-20 text-center space-y-3 rounded-2xl border border-border bg-card">
          <p className="text-sm font-serif text-foreground">
            Edition #{bookId} could not be loaded.
          </p>
          {isNetworkOffline && (
            <p className="text-xs font-mono text-amber-700 dark:text-amber-400 sepia:text-amber-300 inline-flex items-center gap-1.5">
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
          <CompendiumDossierActionRail
            book={book}
            country={country}
            isRestricted={isRestricted}
            isOffline={isOffline}
            isDownloadingOffline={isDownloadingOffline}
            isUnavailableOffline={isUnavailableOffline}
            activeCoverUrl={activeCoverUrl}
            imageError={imageError}
            onImageLoad={handleImageLoad}
            onImageError={handleImageError}
            isFavorite={isFavorite}
            isSaved={isSaved}
            onToggleFavorite={() => toggleFavoriteBook(book)}
            onToggleSave={() => toggleSaveBook(book)}
            onToggleOffline={handleOfflineToggle}
            onOpenFormats={() => {
              setHasOpenedDownloadDrawer(true);
              setIsDownloadDrawerOpen(true);
            }}
            onOpenShare={() => {
              setHasOpenedShareModal(true);
              setIsShareModalOpen(true);
            }}
          />

          {/* Right Content Column: Full Bibliographic Record */}
          <div className="min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-6 shadow-booksaw">
            {/* Contributors: Authors & Translators */}
            <section className="space-y-3">
              <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                Contributors
              </h2>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  {(book.authors?.length ? book.authors : [{ name: 'Anonymous' }]).map((author, idx) => {
                    const display = formatAuthorDisplayName(author.name) || author.name;
                    const years =
                      formatAuthorLifespan(author.birth_year, author.death_year, {
                        useUnknownBounds: true,
                        wrapInParens: true,
                      }) ?? '';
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
                        formatAuthorLifespan(translator.birth_year, translator.death_year, {
                          useUnknownBounds: true,
                          wrapInParens: true,
                        }) ?? '';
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
                <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold">
                  Subjects & Archive Shelves
                </h2>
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
                <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-primary" />
                  Multilingual Editions ({translations.length})
                </h2>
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
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 sepia:text-emerald-300 font-semibold">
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
            <CompendiumPublicDomainPassport
              book={book}
              country={country}
              isRestricted={isRestricted}
              restrictionReason={evaluation.reason}
            />

            {/* Featured Quotes */}
            {(isLoadingQuotes || passages.length > 0) && (
              <section className="space-y-3 border-t border-border pt-4">
                <h2 className="text-xs font-mono uppercase tracking-widest text-muted-foreground font-semibold flex items-center gap-1.5">
                  <Quote className="w-3.5 h-3.5 text-primary" />
                  Featured Passages
                </h2>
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
            <CompendiumAcademicCitations book={book} />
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
