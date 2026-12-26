'use client';

import React from 'react';
import Link from 'next/link';
import { ROUTES } from '@/config/routes';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { CompendiumAuthorLinks } from '@/components/ui/CompendiumAuthorLinks';

export interface NotebookVolumeGroupData<T> {
  bookId: number;
  title: string;
  author: string;
  authors?: string[];
  isRestricted?: boolean;
  country?: string;
  items: T[];
}

export interface NotebookVolumeGroupProps<T> {
  group: NotebookVolumeGroupData<T>;
  isUnavailableOffline: boolean;
  isNetworkOffline?: boolean;
  onOpenVolume: (bookId: number) => void;
  renderQuoteCard: (item: T) => React.ReactNode;
}

/**
 * Renders a grouped volume header (title, author, copyright/offline status badge,
 * and quote count) alongside its grid of marginalia quote cards in the Literary Notebook.
 */
export function NotebookVolumeGroup<T>({
  group,
  isUnavailableOffline,
  isNetworkOffline = false,
  onOpenVolume,
  renderQuoteCard,
}: NotebookVolumeGroupProps<T>) {
  const isDisabled = group.isRestricted || isUnavailableOffline;

  return (
    <div className="space-y-3">
      {/* Volume Header */}
      <div className="flex items-center justify-between border-b border-border pb-2">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2 className="text-lg sm:text-xl font-serif font-bold text-foreground">
            {!isNetworkOffline ? (
              <Link
                href={ROUTES.COMPENDIUM_BOOK(group.bookId)}
                prefetch={false}
                className="hover:text-primary transition-colors rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                title={`View ${group.title} in Literary Compendium`}
              >
                {group.title}
              </Link>
            ) : (
              <button
                type="button"
                disabled={isDisabled}
                className={`text-left font-serif font-bold transition-colors rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary active:scale-[0.99] disabled:active:scale-100 ${
                  isDisabled ? 'cursor-not-allowed opacity-85' : 'hover:text-primary cursor-pointer'
                }`}
                title={
                  group.isRestricted
                    ? `Protected in ${group.country || 'your jurisdiction'}`
                    : isUnavailableOffline
                      ? 'Connect to the internet to read this volume'
                      : `Open ${group.title} in Focus Reader`
                }
                onClick={() => {
                  if (isDisabled) return;
                  onOpenVolume(group.bookId);
                }}
              >
                {group.title}
              </button>
            )}
          </h2>
          <span className="text-xs font-mono text-muted-foreground">
            <CompendiumAuthorLinks
              authors={group.authors && group.authors.length > 0 ? group.authors : [group.author]}
              isOffline={isNetworkOffline}
              fallbackLabel={group.author}
              prefix="by "
            />
          </span>
          {group.isRestricted ? (
            <BookStatusBadge
              status="restricted"
              country={group.country || 'Jurisdiction'}
              className="border-amber-500/20"
            />
          ) : isUnavailableOffline ? (
            <BookStatusBadge
              status="offline"
              testId={`notebook-volume-offline-badge-${group.bookId}`}
              className="border-amber-500/20"
            />
          ) : null}
        </div>
        <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
          {group.items.length} highlight{group.items.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {group.items.map((item) => renderQuoteCard(item))}
      </div>
    </div>
  );
}
