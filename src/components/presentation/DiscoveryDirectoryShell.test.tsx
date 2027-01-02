import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ROUTES } from '@/config/routes';
import { DiscoveryDirectoryShell } from './DiscoveryDirectoryShell';

describe('DiscoveryDirectoryShell', () => {
  it('renders dual JSON-LD scripts, landmarks, children, and excludes currentRoute from the 4 directory pills', () => {
    const { container } = render(
      <DiscoveryDirectoryShell
        currentRoute={ROUTES.AUTHORS}
        brandLogoIdPrefix="authors-shell-test"
        eyebrow="Author Index"
        title="Classic Authors"
        description="Browse canonical public domain authors."
        collectionJsonLd={{ '@type': 'CollectionPage', name: 'Classic Authors' }}
        breadcrumbJsonLd={{ '@type': 'BreadcrumbList', itemListElement: [] }}
        breadcrumbScriptId="authors-breadcrumb-jsonld"
      >
        <section>
          <h2>Directory Body</h2>
        </section>
      </DiscoveryDirectoryShell>
    );

    const ldScripts = container.querySelectorAll('script[type="application/ld+json"]');
    expect(ldScripts).toHaveLength(2);
    expect(container.querySelector('#authors-breadcrumb-jsonld')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Classic Authors' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content'
    );
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main-content');
    expect(screen.getByText('Author Index')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to Catalog/i })).toHaveAttribute('href', '/');
    expect(
      within(screen.getByRole('navigation', { name: 'Discovery directory navigation' })).getByRole(
        'link',
        { name: 'Compendium' }
      )
    ).toHaveAttribute('href', ROUTES.COMPENDIUM);
    expect(screen.getByRole('heading', { level: 2, name: 'Directory Body' })).toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: 'Discovery directories' });
    const navLinks = within(nav).getAllByRole('link');
    expect(navLinks).toHaveLength(4);
    expect(within(nav).queryByRole('link', { name: 'Classic Authors' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Genres & Languages' })).toHaveAttribute(
      'href',
      ROUTES.GENRES
    );
  });
});
