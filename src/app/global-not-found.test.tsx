import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import GlobalNotFound, { metadata } from './global-not-found';
import { ROUTES } from '@/config/routes';
import { PUBLIC_PREPAINT_THEME_SCRIPT } from '@/lib/csp';

describe('GlobalNotFound', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const message = args.map(String).join(' ');
      if (message.includes('cannot be a child of') || message.includes('hydration error')) {
        return;
      }
      console.warn(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('sets noindex metadata, injects pre-paint theme script in head, and renders 404 recovery anchors', () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    const staticHtml = renderToStaticMarkup(<GlobalNotFound />);
    expect(staticHtml).toContain('<script>');
    expect(staticHtml).toContain(PUBLIC_PREPAINT_THEME_SCRIPT.slice(0, 40));

    render(<GlobalNotFound />);
    expect(screen.getByRole('heading', { name: 'Lost in the Stacks' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Explore Public Catalog/i })).toHaveAttribute(
      'href',
      ROUTES.CATALOG
    );
    expect(screen.getByRole('link', { name: /My Bookshelf/i })).toHaveAttribute(
      'href',
      ROUTES.BOOKSHELF
    );
  });
});
