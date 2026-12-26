'use client';

/**
 * @module src/components/ui/CompendiumAuthorLinks
 * @scope Reusable inline renderer turning raw author names/objects into `prefetch={false}` links pointing to `/compendium?author=<Name>` with offline and placeholder-author degradation.
 * @invariant Never split string authors on commas (preserving `"Last, First"` Gutenberg names), skip linking whenever `isOffline` is true or `isPlaceholderAuthor(rawName)` matches (`Anonymous`, `Various`, `Unknown`), always set `prefetch={false}` on Compendium links (`ADR-092`), and call `e.stopPropagation()` before optional `onNavigate` so parent cards or 3D spreads never misfire.
 * @rationale Centralizing author-to-Compendium linking across cards, shelf sheets, notebook views, hero spreads, drawers, and public profiles eliminates drift in placeholder checks, offline fallbacks, and click-bubbling isolation.
 * @adr ADR-092, ADR-093
 */

import React from 'react';
import Link from 'next/link';
import { ROUTES } from '@/config/routes';
import { isPlaceholderAuthor } from '@/lib/book-metadata';
import { formatAuthorName } from '@/lib/utils';

export type CompendiumAuthorInput = string | { name?: string | null };

export interface CompendiumAuthorLinksProps {
  authors: ReadonlyArray<CompendiumAuthorInput> | string | null | undefined;
  isOffline?: boolean;
  fallbackLabel?: string;
  prefix?: string;
  suffix?: string;
  onNavigate?: () => void;
  linkClassName?: string;
}

const DEFAULT_LINK_CLASS =
  'hover:text-primary hover:underline underline-offset-2 transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-primary rounded-xs';

export const CompendiumAuthorLinks: React.FC<CompendiumAuthorLinksProps> = ({
  authors,
  isOffline = false,
  fallbackLabel = 'Anonymous',
  prefix,
  suffix,
  onNavigate,
  linkClassName = DEFAULT_LINK_CLASS,
}) => {
  const normalizedList: ReadonlyArray<CompendiumAuthorInput> = Array.isArray(authors)
    ? authors
    : typeof authors === 'string' && authors.trim()
      ? [authors]
      : [];

  return (
    <>
      {prefix ? <span>{prefix}</span> : null}
      {normalizedList.length > 0 ? (
        normalizedList.map((entry, idx) => {
          const rawName = (typeof entry === 'string' ? entry : entry?.name)?.trim() || '';
          const label = formatAuthorName(rawName) || fallbackLabel;
          const canLink = Boolean(rawName && !isPlaceholderAuthor(rawName) && !isOffline);

          return (
            <React.Fragment key={`${rawName}-${idx}`}>
              {idx > 0 ? ', ' : null}
              {canLink ? (
                <Link
                  href={ROUTES.COMPENDIUM_AUTHOR(rawName)}
                  prefetch={false}
                  onClick={(e) => {
                    e.stopPropagation();
                    onNavigate?.();
                  }}
                  className={linkClassName}
                >
                  {label}
                </Link>
              ) : (
                <span>{label}</span>
              )}
            </React.Fragment>
          );
        })
      ) : (
        <span>{fallbackLabel}</span>
      )}
      {suffix ? <span>{suffix}</span> : null}
    </>
  );
};
