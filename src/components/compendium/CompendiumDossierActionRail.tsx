'use client';

/**
 * @module src/components/compendium/CompendiumDossierActionRail
 * @scope Sticky left action rail for `CompendiumBookDossier` displaying the edition cover art (with restricted/offline visual state), ID/format/read-count/copyright status badges, 2-tier primary actions (`Read Online`, `Formats`, `Share`, `Save Offline`, `Favorite`, `Bookshelf`), and available export formats summary.
 * @invariant Keep copyright/offline gating enforced (`isRestricted || isUnavailableOffline` disables `Read Online`; `isRestricted` hides `Formats` and offline toggle), use `getBookCoverStateClasses()` and `<BookStatusBadge />` for unified contrast tokens, and preserve all `dossier-*` `data-testid` attributes.
 * @rationale Isolating the sticky action rail removes ~175 lines from `CompendiumBookDossier` while keeping action gating and cover presentation cleanly self-contained.
 * @adr ADR-036, ADR-080, ADR-089, ADR-093
 */

import React from 'react';
import Link from 'next/link';
import { BookOpen, Download, FileText, Heart, Library, Lock, Share2, WifiOff } from 'lucide-react';
import type { CatalogBook } from '@/types/book.types';
import { ROUTES } from '@/config/routes';
import { useReaderStore } from '@/stores/useReaderStore';
import { getBookCoverStateClasses } from '@/lib/utils';
import { BookStatusBadge } from '@/components/presentation/BookStatusBadge';
import { Button } from '@/components/ui/Button';
import { OfflineToggleIconButton } from '@/components/ui/OfflineToggleIconButton';

const FORMAT_LABELS: Record<string, string> = {
  txt: 'Plain Text (.txt)',
  epub: 'EPUB Archive (.epub)',
  html_zip: 'Illustrated HTML (.html)',
  none: 'Metadata Only',
};

export interface CompendiumDossierActionRailProps {
  book: CatalogBook;
  country: string;
  isRestricted: boolean;
  isOffline: boolean;
  isDownloadingOffline: boolean;
  isUnavailableOffline: boolean;
  activeCoverUrl?: string | null;
  imageError: boolean;
  onImageLoad: () => void;
  onImageError: () => void;
  isFavorite: boolean;
  isSaved: boolean;
  onToggleFavorite: () => void;
  onToggleSave: () => void;
  onToggleOffline: () => void;
  onOpenFormats: () => void;
  onOpenShare: () => void;
}

export const CompendiumDossierActionRail: React.FC<CompendiumDossierActionRailProps> = ({
  book,
  country,
  isRestricted,
  isOffline,
  isDownloadingOffline,
  isUnavailableOffline,
  activeCoverUrl,
  imageError,
  onImageLoad,
  onImageError,
  isFavorite,
  isSaved,
  onToggleFavorite,
  onToggleSave,
  onToggleOffline,
  onOpenFormats,
  onOpenShare,
}) => {
  const availableFormats: Array<{ code: string; label: string; isNative: boolean }> = [
    { code: 'txt', label: 'Plain Text (.txt)', isNative: book.content_format === 'txt' },
    { code: 'epub', label: 'EPUB (.epub)', isNative: book.content_format === 'epub' },
    {
      code: 'html_zip',
      label: 'Web HTML (.html)',
      isNative: book.content_format === 'html_zip',
    },
  ];

  return (
    <aside className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-booksaw lg:sticky lg:top-24">
      <div className="w-44 sm:w-52 lg:w-full aspect-[2/3] rounded-xl overflow-hidden bg-muted border border-border shadow-sm mx-auto lg:mx-0">
        {activeCoverUrl && !imageError ? (
          <img
            src={activeCoverUrl}
            alt={`Cover of ${book.title}`}
            width={240}
            height={360}
            decoding="async"
            onLoad={onImageLoad}
            onError={onImageError}
            className={`w-full h-full object-cover ${getBookCoverStateClasses({
              isRestricted,
              isUnavailableOffline,
            })}`}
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
          <BookStatusBadge status="restricted" country={country} size="md" />
        ) : (
          <BookStatusBadge status="public-domain" country={country} size="md" />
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
              onClick={onOpenFormats}
            >
              <Download className="w-3.5 h-3.5" />
              Formats
            </Button>
          )}

          <button
            type="button"
            data-testid={`dossier-share-btn-${book.id}`}
            aria-label={`Share ${book.title}`}
            onClick={onOpenShare}
            className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-lg border border-border bg-background text-xs font-mono text-muted-foreground hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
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
              onClick={onToggleOffline}
              dataTestId="dossier-offline-toggle-btn"
              className="w-full h-9 sm:w-full sm:h-9 rounded-lg after:inset-0"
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
            onClick={onToggleFavorite}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            data-testid="dossier-favorite-btn"
            className={`w-full h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
              isFavorite
                ? 'bg-destructive border-destructive text-destructive-foreground'
                : 'bg-background border-border text-muted-foreground hover:text-destructive'
            }`}
          >
            <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={isSaved}
            aria-label={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
            title={isSaved ? 'Remove from bookshelf' : 'Save to bookshelf'}
            data-testid="dossier-bookshelf-btn"
            className={`w-full h-9 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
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
  );
};
