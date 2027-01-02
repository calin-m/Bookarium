import React from 'react';
import Link from 'next/link';
import { ROUTES } from '@/config/routes';
import type { ReaderThemeConfig } from '@/config/reader-themes';
import { isPlaceholderAuthor, isPlaceholderTitle } from '@/lib/book-metadata';

export interface ReaderRelatedBookLink {
  id: number;
  title: string;
  author: string;
}

export interface ReaderPrimaryGenreLink {
  slug: string;
  label: string;
}

export interface ReaderPrimaryAuthorLink {
  slug: string;
  name: string;
}

export interface ReaderCollectionHubLink {
  slug: string;
  label: string;
}

export interface ReaderSsrTranslationItem {
  bookId: number;
  title: string;
  languageCode: string;
  isOriginal?: boolean;
}

export interface ReaderLoadingViewProps {
  activeTheme: ReaderThemeConfig;
  bookTitle?: string;
  bookAuthor?: string;
  subjects?: string[];
  openingHook?: string;
  primaryGenreHub?: ReaderPrimaryGenreLink | null;
  primaryAuthorHub?: ReaderPrimaryAuthorLink | null;
  collectionLinks?: ReaderCollectionHubLink[];
  translations?: ReaderSsrTranslationItem[];
  relatedBooks?: ReaderRelatedBookLink[];
}

export const ReaderLoadingView: React.FC<ReaderLoadingViewProps> = ({
  activeTheme,
  bookTitle,
  bookAuthor,
  subjects = [],
  openingHook,
  primaryGenreHub = null,
  primaryAuthorHub = null,
  collectionLinks = [],
  translations = [],
  relatedBooks = [],
}) => {
  const hasAuthenticTitle = Boolean(bookTitle && !isPlaceholderTitle(bookTitle));
  const hasAuthenticAuthor = Boolean(bookAuthor && !isPlaceholderAuthor(bookAuthor));
  const displaySubjects = subjects.slice(0, 3);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      aria-busy="true"
      className={`flex-1 flex flex-col items-center overflow-y-auto overscroll-y-contain pt-[calc(6.5rem+env(safe-area-inset-top,0px))] pb-[calc(6rem+env(safe-area-inset-bottom,0px))] px-6 sm:px-8 text-center focus:outline-hidden ${activeTheme.surface}`}
      role="main"
      data-testid="reader-loading-view"
    >
      <div className="my-auto w-full flex flex-col items-center">
      {hasAuthenticTitle ? (
        <div className="max-w-xl mb-6 space-y-2.5" data-testid="reader-loading-metadata">
          <p className={`text-[11px] font-mono uppercase tracking-[0.2em] ${activeTheme.textMuted}`}>
            Public Domain Digital Edition
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-bold leading-snug text-balance">
            {bookTitle}
          </h1>
          {hasAuthenticAuthor && (
            <p className={`font-serif italic text-sm sm:text-base ${activeTheme.textMuted}`}>
              by{' '}
              {primaryAuthorHub ? (
                <Link
                  href={ROUTES.AUTHOR(primaryAuthorHub.slug)}
                  prefetch={false}
                  className="hover:text-primary underline-offset-4 hover:underline transition-colors"
                >
                  {primaryAuthorHub.name}
                </Link>
              ) : (
                bookAuthor
              )}
            </p>
          )}
          {(primaryGenreHub || collectionLinks.length > 0 || displaySubjects.length > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
              {primaryGenreHub && (
                <Link
                  href={ROUTES.GENRE(primaryGenreHub.slug)}
                  prefetch={false}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border border-primary/40 text-primary hover:bg-primary/10 transition-colors`}
                >
                  {primaryGenreHub.label}
                </Link>
              )}
              {collectionLinks.map((col) => (
                <Link
                  key={col.slug}
                  href={ROUTES.COLLECTION(col.slug)}
                  prefetch={false}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border border-border/80 hover:border-primary/50 hover:text-primary transition-colors ${activeTheme.textMuted}`}
                >
                  {col.label}
                </Link>
              ))}
              {displaySubjects
                .filter(
                  (subject) =>
                    !primaryGenreHub ||
                    subject.trim().toLowerCase() !== primaryGenreHub.label.trim().toLowerCase()
                )
                .map((subject) => (
                  <span
                    key={subject}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider border border-border/60 ${activeTheme.textMuted}`}
                  >
                    {subject}
                  </span>
                ))}
            </div>
          )}
          {openingHook && (
            <blockquote
              className={`pt-2 font-serif italic text-xs sm:text-sm leading-relaxed ${activeTheme.textMuted}`}
            >
              “{openingHook}”
            </blockquote>
          )}
        </div>
      ) : null}

      <div className="w-12 h-12 rounded-full border-2 border-primary-500 border-t-transparent animate-spin motion-reduce:animate-none mb-4" />
      <p className="font-serif text-base font-bold">
        Fetching Masterwork from Bookarium Archive...
      </p>
      <p className={`text-xs font-mono mt-1 ${activeTheme.textMuted}`}>
        Parsing typography AST, chapters, and volume pagination
      </p>
      <div
        aria-hidden="true"
        data-testid="reader-loading-prose-skeleton"
        className={`w-full max-w-md mt-6 pt-5 border-t space-y-2.5 animate-pulse motion-reduce:animate-none ${activeTheme.border}`}
      >
        <div className="h-2.5 rounded-full bg-current opacity-15 w-full" />
        <div className="h-2.5 rounded-full bg-current opacity-15 w-11/12 mx-auto" />
        <div className="h-2.5 rounded-full bg-current opacity-15 w-4/5 mx-auto" />
      </div>
      {translations.length > 0 && (
        <nav
          aria-label="Language editions"
          className={`w-full max-w-xl mt-4 pt-3 border-t ${activeTheme.border}`}
        >
          <p className={`text-[10px] font-mono uppercase tracking-widest mb-2 ${activeTheme.textMuted}`}>
            Other Language Editions
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-2 text-xs font-sans">
            {translations.slice(0, 6).map((ed) => (
              <li key={ed.bookId}>
                <Link
                  href={ROUTES.READ(ed.bookId)}
                  prefetch={false}
                  hrefLang={ed.languageCode}
                  className={`inline-block px-2.5 py-1 rounded-md border border-border/60 hover:border-primary/50 hover:text-primary transition-colors ${activeTheme.textMuted}`}
                >
                  {ed.languageCode.toUpperCase()} — {ed.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {relatedBooks.length > 0 && (
        <nav
          aria-label="Related classics"
          className={`w-full max-w-xl mt-6 pt-4 border-t ${activeTheme.border}`}
        >
          <p className={`text-[10px] font-mono uppercase tracking-widest mb-2 ${activeTheme.textMuted}`}>
            Related Free Classics
          </p>
          <ul className="flex flex-wrap items-center justify-center gap-2 text-xs font-sans">
            {relatedBooks.map((related) => (
              <li key={related.id}>
                <Link
                  href={ROUTES.READ(related.id)}
                  prefetch={false}
                  className={`inline-block px-2.5 py-1 rounded-md border border-border/60 hover:border-primary/50 hover:text-primary transition-colors ${activeTheme.textMuted}`}
                >
                  {related.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      </div>
    </main>
  );
};
