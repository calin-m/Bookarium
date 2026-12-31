import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { CompendiumDossierActionRail } from './CompendiumDossierActionRail';
import type { CatalogBook } from '@/types/book.types';

const sampleBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane' }],
  translators: [],
  subjects: ['Fiction'],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {},
  download_count: 50000,
  content_format: 'txt',
};

describe('CompendiumDossierActionRail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders cover fallback, format labels, and fires action callbacks when public domain', () => {
    const onOpenFormats = vi.fn();
    const onOpenShare = vi.fn();
    const onToggleOffline = vi.fn();
    const onToggleFavorite = vi.fn();
    const onToggleSave = vi.fn();

    render(
      <CompendiumDossierActionRail
        book={sampleBook}
        country="US"
        isRestricted={false}
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        activeCoverUrl={null}
        imageError={true}
        onImageLoad={vi.fn()}
        onImageError={vi.fn()}
        isFavorite={false}
        isSaved={true}
        onToggleFavorite={onToggleFavorite}
        onToggleSave={onToggleSave}
        onToggleOffline={onToggleOffline}
        onOpenFormats={onOpenFormats}
        onOpenShare={onOpenShare}
      />
    );

    expect(screen.getByText('Plain Text (.txt) (Source)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Read Online/i })).toHaveAttribute('href', '/read/1342');
    expect(screen.getByTestId('dossier-share-btn-1342').className).toContain('rounded-lg');
    expect(screen.getByTestId('dossier-offline-toggle-btn').className).toContain('rounded-lg');
    expect(screen.getByTestId('dossier-favorite-btn').className).toContain('rounded-lg');
    expect(screen.getByTestId('dossier-bookshelf-btn').className).toContain('rounded-lg');
    expect(screen.getByTestId('dossier-favorite-btn')).toHaveAttribute('title', 'Add to favorites');
    expect(screen.getByTestId('dossier-bookshelf-btn')).toHaveAttribute('title', 'Remove from bookshelf');

    fireEvent.click(screen.getByTestId('dossier-download-btn'));
    expect(onOpenFormats).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('dossier-share-btn-1342'));
    expect(onOpenShare).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('dossier-offline-toggle-btn'));
    expect(onToggleOffline).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('dossier-favorite-btn'));
    expect(onToggleFavorite).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('dossier-bookshelf-btn'));
    expect(onToggleSave).toHaveBeenCalledTimes(1);
  });

  it('disables reading and hides Formats/Offline actions when restricted', () => {
    render(
      <CompendiumDossierActionRail
        book={sampleBook}
        country="MX"
        isRestricted={true}
        isOffline={false}
        isDownloadingOffline={false}
        isUnavailableOffline={false}
        activeCoverUrl="/covers/1342.jpg"
        imageError={false}
        onImageLoad={vi.fn()}
        onImageError={vi.fn()}
        isFavorite={true}
        isSaved={false}
        onToggleFavorite={vi.fn()}
        onToggleSave={vi.fn()}
        onToggleOffline={vi.fn()}
        onOpenFormats={vi.fn()}
        onOpenShare={vi.fn()}
      />
    );

    expect(screen.getByRole('button', { name: 'Restricted' })).toBeDisabled();
    expect(screen.queryByTestId('dossier-download-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('dossier-offline-toggle-btn')).not.toBeInTheDocument();
    expect(screen.getByAltText('Cover of Pride and Prejudice')).toBeInTheDocument();
  });
});
