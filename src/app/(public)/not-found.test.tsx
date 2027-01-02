import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import PublicNotFound from './not-found';
import { ROUTES } from '@/config/routes';

describe('PublicNotFound', () => {
  it('renders accessible 404 recovery links for genres and catalog', () => {
    render(<PublicNotFound />);
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('heading', { name: 'Lost in the Stacks' })).toBeInTheDocument();
    const genresLink = screen.getByRole('link', { name: /Browse Genres/i });
    const catalogLink = screen.getByRole('link', { name: /Explore Catalog/i });
    expect(genresLink).toHaveAttribute('href', ROUTES.GENRES);
    expect(genresLink.querySelector('button')).toBeNull();
    expect(catalogLink).toHaveAttribute('href', ROUTES.CATALOG);
    expect(catalogLink.querySelector('button')).toBeNull();
  });
});
