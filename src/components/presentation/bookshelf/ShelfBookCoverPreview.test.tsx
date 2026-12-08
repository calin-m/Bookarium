import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ShelfBookCoverPreview } from './ShelfBookCoverPreview';
import type { CatalogBook } from '@/types/book.types';
import * as offlineCoverHook from '@/hooks/useOfflineCoverImage';
import * as coverPaletteHook from '@/hooks/useCoverPalette';

const mockBook: CatalogBook = {
  id: 1342,
  title: 'Pride and Prejudice',
  authors: [{ name: 'Austen, Jane', birth_year: 1775, death_year: 1817 }],
  translators: [],
  subjects: [],
  bookshelves: [],
  languages: ['en'],
  copyright: false,
  media_type: 'Text',
  formats: {
    'image/jpeg': '/api/books/content?id=1342&type=cover',
  },
  download_count: 50000,
};

describe('ShelfBookCoverPreview', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders same-origin cover artwork, restriction filters, and forwards cover palette aura', () => {
    const handleAura = vi.fn();
    const handleImageLoad = vi.fn();
    const handleCoverImageLoad = vi.fn();

    vi.spyOn(offlineCoverHook, 'useOfflineCoverImage').mockReturnValue({
      imageError: false,
      offlineCoverUrl: null,
      activeCoverUrl: '/api/books/content?id=1342&type=cover',
      isCheckingLocalCache: false,
      handleImageError: vi.fn(),
      handleImageLoad,
    });
    vi.spyOn(coverPaletteHook, 'useCoverPalette').mockReturnValue({
      coverImgRef: { current: null },
      resolvedCoverPalette: {
        lightPrimary: '#7c2d12',
        lightSecondary: '#9a3412',
        darkPrimary: '#fb923c',
        darkSecondary: '#fdba74',
        intensity: 0.9,
      },
      auraCssVars: {
        '--bookmark-cover-light-primary': '#7c2d12',
      } as React.CSSProperties,
      handleCoverImageLoad,
    });

    const { rerender } = render(
      <ShelfBookCoverPreview
        book={mockBook}
        isRestricted={false}
        isUnavailableOffline={false}
        country="US"
        size="sm"
        onAuraResolved={handleAura}
      />
    );

    const img = screen.getByRole('img', { name: 'Cover of Pride and Prejudice' });
    expect(img).toHaveAttribute('src', '/api/books/content?id=1342&type=cover');
    expect(img).not.toHaveClass('grayscale');
    expect(handleAura).toHaveBeenCalledWith(
      expect.objectContaining({
        intensity: 0.9,
        cssVars: expect.objectContaining({ '--bookmark-cover-light-primary': '#7c2d12' }),
      })
    );

    fireEvent.load(img);
    expect(handleCoverImageLoad).toHaveBeenCalledTimes(1);

    rerender(
      <ShelfBookCoverPreview
        book={mockBook}
        isRestricted={true}
        isUnavailableOffline={false}
        country="RO"
        size="md"
      />
    );
    expect(screen.getByRole('img', { name: 'Cover of Pride and Prejudice' })).toHaveClass(
      'grayscale',
      'opacity-80'
    );
  });

  it('renders loading skeleton while checking local cache and typographic fallback when image fails', () => {
    const handleAura = vi.fn();
    vi.spyOn(coverPaletteHook, 'useCoverPalette').mockReturnValue({
      coverImgRef: { current: null },
      resolvedCoverPalette: null,
      auraCssVars: {} as React.CSSProperties,
      handleCoverImageLoad: vi.fn(),
    });
    const offlineSpy = vi.spyOn(offlineCoverHook, 'useOfflineCoverImage').mockReturnValue({
      imageError: false,
      offlineCoverUrl: null,
      activeCoverUrl: null,
      isCheckingLocalCache: true,
      handleImageError: vi.fn(),
      handleImageLoad: vi.fn(),
    });

    const { rerender } = render(
      <ShelfBookCoverPreview
        book={mockBook}
        isRestricted={false}
        isUnavailableOffline={false}
        country="US"
        onAuraResolved={handleAura}
      />
    );
    expect(screen.getByTestId('shelf-cover-loading-1342')).toBeInTheDocument();

    offlineSpy.mockReturnValue({
      imageError: true,
      offlineCoverUrl: null,
      activeCoverUrl: null,
      isCheckingLocalCache: false,
      handleImageError: vi.fn(),
      handleImageLoad: vi.fn(),
    });

    rerender(
      <ShelfBookCoverPreview
        book={mockBook}
        isRestricted={false}
        isUnavailableOffline={true}
        country="US"
        onAuraResolved={handleAura}
      />
    );

    const fallback = screen.getByTestId('shelf-cover-fallback-1342');
    expect(fallback).toHaveTextContent('OFF');
    expect(fallback).toHaveTextContent('Pride and Prejudice');
    expect(fallback).toHaveTextContent('Jane Austen');
    expect(handleAura).toHaveBeenCalledWith(null);
  });
});
