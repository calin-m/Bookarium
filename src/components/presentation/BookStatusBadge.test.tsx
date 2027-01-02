import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { BookStatusBadge } from './BookStatusBadge';

describe('BookStatusBadge', () => {
  it('renders restricted, offline, and public-domain pills with unified sepia contrast classes', () => {
    const { rerender } = render(
      <BookStatusBadge
        status="restricted"
        country="RO"
        title="Protected in RO"
        ariaLabel="Protected in RO"
        testId="badge"
      />
    );

    const restricted = screen.getByTestId('badge');
    expect(restricted).toHaveTextContent('Protected (RO)');
    expect(restricted).toHaveAttribute('title', 'Protected in RO');
    expect(restricted).toHaveAttribute('aria-label', 'Protected in RO');
    expect(restricted.className).toContain('sepia:text-amber-300');

    rerender(<BookStatusBadge status="offline" testId="badge" />);
    const offline = screen.getByTestId('badge');
    expect(offline).toHaveTextContent('Not Downloaded');
    expect(offline.className).toContain('sepia:text-amber-300');

    rerender(<BookStatusBadge status="public-domain" country="US" size="md" testId="badge" />);
    const cleared = screen.getByTestId('badge');
    expect(cleared).toHaveTextContent('Public Domain (US)');
    expect(cleared.className).toContain('sepia:text-emerald-300');
  });

  it('supports topline, dark-surface, custom label, xs sizing, and iconStyle overrides', () => {
    const { rerender } = render(
      <BookStatusBadge
        status="restricted"
        variant="topline"
        country="DE"
        iconStyle="alert"
        testId="badge"
      />
    );

    const topline = screen.getByTestId('badge');
    expect(topline).toHaveTextContent('Protected (DE)');
    expect(topline.className).toContain('text-amber-700');
    expect(topline.className).toContain('sepia:text-amber-300');
    expect(topline.querySelector('svg')).not.toBeNull();

    rerender(
      <BookStatusBadge
        status="restricted"
        variant="topline"
        tone="dark-surface"
        country="FR"
        iconStyle="none"
        testId="badge"
      />
    );
    const darkTopline = screen.getByTestId('badge');
    expect(darkTopline).toHaveTextContent('Protected (FR)');
    expect(darkTopline.className).toContain('text-amber-400');
    expect(darkTopline.querySelector('svg')).toBeNull();

    rerender(
      <BookStatusBadge
        status="restricted"
        size="xs"
        label="Protected"
        testId="badge"
      />
    );
    const xsBadge = screen.getByTestId('badge');
    expect(xsBadge).toHaveTextContent('Protected');
    expect(xsBadge.className).toContain('text-[9px]');
  });
});
