import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import React from 'react';
import AboutPage, { revalidate } from './page';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

describe('AboutPage', () => {
  it('compiles statically with revalidate = false and renders reader-oriented overview', () => {
    expect(revalidate).toBe(false);
    render(<AboutPage />);
    const main = within(screen.getByRole('main'));

    expect(main.getByRole('heading', { level: 1, name: /^About Bookarium$/i })).toBeInTheDocument();
    expect(main.getByText(/78,000 classic public domain books/i)).toBeInTheDocument();
    expect(
      main.getByText(/not affiliated with or endorsed by Project Gutenberg/i)
    ).toBeInTheDocument();
    expect(main.getByRole('link', { name: /Literary Compendium/i })).toHaveAttribute(
      'href',
      ROUTES.COMPENDIUM
    );
    expect(main.getByRole('link', { name: /Copyright & Public Domain Governance/i })).toHaveAttribute(
      'href',
      ROUTES.COPYRIGHT
    );
    expect(main.getByRole('link', { name: /Privacy & Data Architecture/i })).toHaveAttribute(
      'href',
      ROUTES.PRIVACY
    );
    expect(main.getByRole('link', { name: /Contact & Inquiries/i })).toHaveAttribute(
      'href',
      ROUTES.CONTACT
    );
    expect(main.getByRole('link', { name: /^GitHub$/i })).toHaveAttribute(
      'href',
      SITE_CONFIG.GITHUB_REPO
    );
  });
});
