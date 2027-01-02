'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen, Library, BookMarked } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { Button } from '@/components/ui/Button';
import { CopyBookLinkButton } from '@/components/ui/CursorTooltip';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';
import { OfflineUnavailableNotice } from '@/components/presentation/OfflineUnavailableNotice';
import type { PublicBookshelfWithItems } from './PublicProfileView';

export interface PublicProfileBookshelvesSectionProps {
  bookshelves: PublicBookshelfWithItems[];
  isOffline: boolean;
  isBookOffline: (bookId: number) => boolean;
  renderBookSymposiumControl: (
    bookId: number,
    bookTitle: string,
    testIdPrefix: string
  ) => React.ReactNode;
}

/**
 * Displays curated public bookshelves published by a Public Scholar with offline availability
 * indicators, copyable volume deep-links, and inline Fellow Symposium quick controls.
 */
export const PublicProfileBookshelvesSection: React.FC<PublicProfileBookshelvesSectionProps> = ({
  bookshelves,
  isOffline,
  isBookOffline,
  renderBookSymposiumControl,
}) => {
  return (
    <section aria-label="Curated Public Bookshelves" className="space-y-6">
      <div className="flex items-center justify-between border-b border-border pb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary/10 border border-border text-primary flex items-center justify-center shadow-xs">
            <Library className="w-4 h-4" />
          </div>
          <h2 className="text-xl font-serif font-bold text-foreground">
            Public Bookshelves & Preserved Works
          </h2>
        </div>
        <span className="text-xs font-mono text-muted-foreground">
          {bookshelves.length} {bookshelves.length === 1 ? 'Shelf' : 'Shelves'}
        </span>
      </div>

      {bookshelves.length > 0 ? (
        <div className="space-y-6">
          {bookshelves.map((shelf) => (
            <div
              key={shelf.id}
              className="bg-card border border-border rounded-2xl p-6 shadow-booksaw space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <h3 className="text-lg font-serif font-bold text-foreground flex items-center gap-2">
                    <BookMarked className="w-4 h-4 text-primary" />
                    <span>{shelf.name}</span>
                  </h3>
                  {shelf.description && (
                    <p className="text-xs text-muted-foreground font-sans">{shelf.description}</p>
                  )}
                </div>
                <span className="text-[11px] font-mono text-muted-foreground px-2 py-0.5 rounded-md bg-muted border border-border">
                  {shelf.items.length} {shelf.items.length === 1 ? 'book' : 'books'}
                </span>
              </div>

              {shelf.items.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 pt-2">
                  {shelf.items.map((item) => {
                    const isBookCached = isBookOffline(item.book_id);
                    const isUnavailableOffline = isOffline && !isBookCached;

                    return (
                      <div
                        key={`item-${shelf.id}-${item.book_id}`}
                        className={`group border border-border rounded-xl p-4 bg-muted/20 hover:bg-card hover:shadow-booksaw-hover transition-all flex flex-col justify-between space-y-3 ${
                          isUnavailableOffline ? 'opacity-75 border-dashed' : ''
                        }`}
                      >
                        <div className="space-y-1 min-w-0 rounded-md -mx-1 px-1 py-0.5">
                          <div className="flex items-start justify-between gap-1.5">
                            <h4 className="font-serif font-bold text-sm text-foreground group-hover:text-primary transition-colors line-clamp-2">
                              {!isOffline ? (
                                <Link
                                  href={ROUTES.COMPENDIUM_BOOK(item.book_id)}
                                  prefetch={false}
                                  className="hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                                >
                                  {item.book_title}
                                </Link>
                              ) : (
                                <span>{item.book_title}</span>
                              )}
                            </h4>
                            {isUnavailableOffline && (
                              <OfflineUnavailableNotice
                                variant="badge"
                                testId={`public-shelf-offline-badge-${item.book_id}`}
                                className="px-1.5 rounded font-bold shrink-0 normal-case text-amber-600 dark:text-amber-400 sepia:text-amber-400"
                              />
                            )}
                          </div>
                          <div className="text-xs font-sans text-muted-foreground flex items-center min-w-0 gap-0.5">
                            <p className="truncate min-w-0">
                              <CompendiumAuthorLinks authors={item.book_authors} isOffline={isOffline} />
                            </p>
                            <CopyBookLinkButton
                              bookId={item.book_id}
                              title={item.book_title}
                              author={item.book_authors.length > 0 ? item.book_authors.join(', ') : 'Anonymous'}
                              testId={`public-shelf-copy-meta-${item.book_id}`}
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {isUnavailableOffline ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled
                              data-testid={`public-shelf-read-disabled-${item.book_id}`}
                              className="flex-1 text-xs font-mono opacity-50 cursor-not-allowed justify-center"
                            >
                              Unavailable Offline
                            </Button>
                          ) : (
                            <Link
                              href={ROUTES.READ(item.book_id)}
                              prefetch={false}
                              aria-label={`Read ${item.book_title}`}
                              className="inline-flex items-center justify-center gap-1.5 flex-1 py-1.5 px-3 rounded-lg text-xs font-mono bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground transition-colors"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>Read Work</span>
                            </Link>
                          )}
                          {renderBookSymposiumControl(
                            item.book_id,
                            item.book_title,
                            'public-shelf'
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs font-serif italic text-muted-foreground pt-2">
                  This shelf contains no public volumes yet.
                </p>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center bg-muted/10">
          <p className="text-sm font-serif italic text-muted-foreground">
            No public bookshelves published by this scholar yet.
          </p>
        </div>
      )}
    </section>
  );
};
