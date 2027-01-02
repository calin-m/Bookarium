import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PrivateProfileNotice } from './PrivateProfileNotice';
import { ROUTES } from '@/config/routes';

describe('PrivateProfileNotice', () => {
  it('renders neutral not-found sanctuary title and classical description without echoing username', () => {
    render(<PrivateProfileNotice username="secret_scholar" />);

    expect(
      screen.getByRole('region', { name: /scholar sanctuary not found/i })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: /scholar sanctuary not found/i })).toBeInTheDocument();
    expect(screen.queryByText('@secret_scholar')).not.toBeInTheDocument();
    expect(
      screen.getByText(/this scholar sanctuary does not exist or has not been made public by its owner/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Ralph Waldo Emerson/i)).toBeInTheDocument();
  });

  it('renders distinct catalog and compendium navigation links with no nested buttons', () => {
    render(<PrivateProfileNotice />);

    const catalogLink = screen.getByRole('link', { name: /explore public domain library/i });
    const compendiumLink = screen.getByRole('link', { name: /browse compendium/i });

    expect(catalogLink).toHaveAttribute('href', ROUTES.HOME);
    expect(compendiumLink).toHaveAttribute('href', ROUTES.COMPENDIUM);
    expect(catalogLink.querySelector('button')).toBeNull();
    expect(compendiumLink.querySelector('button')).toBeNull();
  });

  it('renders gracefully without username parameter, uses solid border-border on epigraph, and mounts decorative warm sanctuary glow', () => {
    const { container } = render(<PrivateProfileNotice />);

    expect(screen.getByRole('heading', { level: 1, name: /scholar sanctuary not found/i })).toBeInTheDocument();
    expect(screen.queryByText(/^@/)).not.toBeInTheDocument();
    expect(container.innerHTML).not.toContain('border-border/60');
    expect(container.innerHTML).toContain('border-t border-b border-border');
    expect(screen.getByTestId('ambient-sanctuary-glow')).toHaveAttribute('data-tone', 'warm');
  });
});

