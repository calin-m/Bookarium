import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { HeroFeaturedBook2DCard } from './HeroFeaturedBook2DCard';
import { FEATURED_HERO_BOOKS } from '@/config/featured-books';

describe('HeroFeaturedBook2DCard', () => {
  it('renders featured book metadata, opening quote, and invokes read and shuffle callbacks', () => {
    const onReadFeaturedBook = vi.fn();
    const onShuffle = vi.fn();
    const sampleHero = FEATURED_HERO_BOOKS[0];

    render(
      <HeroFeaturedBook2DCard
        featuredBook={sampleHero}
        onReadFeaturedBook={onReadFeaturedBook}
        coverQuote={sampleHero.openingLine}
        coverLineClampClass="line-clamp-4"
        quoteRevealClass=""
        isTurningLeaf={false}
        canShuffle={true}
        onShuffle={onShuffle}
      />
    );

    expect(screen.getByTestId('hero-featured-book-2d')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: sampleHero.title })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(sampleHero.author))).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('hero-book-read-btn'));
    expect(onReadFeaturedBook).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId('hero-book-shuffle-btn')).toHaveAttribute(
      'aria-label',
      'Next passage'
    );
    fireEvent.click(screen.getByTestId('hero-book-shuffle-btn'));
    expect(onShuffle).toHaveBeenCalledTimes(1);
  });

  it('handles omitted year/coverQuote fallbacks, rawBook click delegation, and turning/unshufflable button states', () => {
    const onReadFeaturedBook = vi.fn();
    const rawBook = {
      id: 9999,
      title: 'Raw Edition',
      authors: [{ name: 'Anonymous', birth_year: null, death_year: null }],
      translators: [],
      subjects: [],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: {},
      download_count: 10,
    };
    const sampleHero = {
      ...FEATURED_HERO_BOOKS[0],
      year: '',
      openingLine: '  Custom   opening prose.  ',
      rawBook,
    };

    const { rerender, container } = render(
      <HeroFeaturedBook2DCard
        featuredBook={sampleHero}
        onReadFeaturedBook={onReadFeaturedBook}
        coverLineClampClass="line-clamp-4"
        quoteRevealClass=""
        isTurningLeaf={true}
        canShuffle={true}
        onShuffle={vi.fn()}
      />
    );

    expect(screen.queryByText(/•/)).not.toBeInTheDocument();
    expect(screen.getByText(/Custom opening prose\./)).toBeInTheDocument();
    expect(screen.getByTestId('hero-book-shuffle-btn')).toBeDisabled();
    expect(container.querySelector('.animate-spin')).not.toBeNull();

    fireEvent.click(screen.getByTestId('hero-book-read-btn'));
    expect(onReadFeaturedBook).toHaveBeenCalledWith(rawBook);

    rerender(
      <HeroFeaturedBook2DCard
        featuredBook={sampleHero}
        coverLineClampClass="line-clamp-4"
        quoteRevealClass=""
        isTurningLeaf={false}
        canShuffle={false}
        onShuffle={vi.fn()}
      />
    );
    expect(screen.getByTestId('hero-book-shuffle-btn')).toBeDisabled();
    expect(container.querySelector('.animate-spin')).toBeNull();
  });
});
