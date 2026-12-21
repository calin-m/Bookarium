import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import PublicNotFound from './not-found';
import { ROUTES } from '@/config/routes';

describe('PublicNotFound', () => {
  it('renders accessible 404 recovery links for genres and catalog', () => {
    render(<PublicNotFound />);
    expect(screen.getByRole('heading', { name: 'Lost in the Stacks' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Browse Genres/i })).toHaveAttribute(
      'href',
      ROUTES.GENRES
    );
    expect(screen.getByRole('link', { name: /Explore Catalog/i })).toHaveAttribute(
      'href',
      ROUTES.CATALOG
    );
  });
});
