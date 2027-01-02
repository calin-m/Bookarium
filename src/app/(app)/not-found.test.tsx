import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import NotFound from './not-found';
import { ROUTES } from '@/config/routes';

describe('NotFound Component (404)', () => {
  it('renders heading, literary quote, and navigation links', () => {
    render(<NotFound />);

    expect(screen.getByRole('heading', { name: /lost in the stacks/i })).toBeInTheDocument();
    expect(screen.getByTestId('ambient-sanctuary-glow')).toHaveAttribute('data-tone', 'warm');
    expect(screen.getByText(/error 404/i)).toBeInTheDocument();
    expect(screen.getByText(/charles dickens/i)).toBeInTheDocument();

    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    const catalogLink = screen.getByRole('link', { name: /explore public catalog/i });
    expect(catalogLink).toHaveAttribute('href', ROUTES.CATALOG);
    expect(catalogLink.querySelector('button')).toBeNull();

    const bookshelfLink = screen.getByRole('link', { name: /my bookshelf/i });
    expect(bookshelfLink).toHaveAttribute('href', ROUTES.BOOKSHELF);
    expect(bookshelfLink.querySelector('button')).toBeNull();
    expect(screen.getByRole('heading', { name: /lost in the stacks/i }).closest('.rounded-3xl')).toBeInTheDocument();
  });
});

