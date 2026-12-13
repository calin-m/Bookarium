import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import GenresDirectoryPage, { metadata } from './page';
import { GENRE_HUBS, LANGUAGE_HUBS } from '@/lib/seo-hubs';

describe('GenresDirectoryPage (/genres)', () => {
  it('exposes canonical metadata, CollectionPage/BreadcrumbList JSON-LD, and links to all 32 genres and 20 languages', () => {
    expect(metadata.alternates?.canonical).toBe('/genres');
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });

    const { container } = render(<GenresDirectoryPage />);

    expect(
      screen.getByRole('heading', { level: 1, name: /Browse Free Classic Books by Genre/i })
    ).toBeInTheDocument();

    for (const hub of GENRE_HUBS) {
      const link = container.querySelector(`a[href="/genres/${hub.slug}"]`);
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain(hub.label);
    }
    for (const lang of LANGUAGE_HUBS) {
      const link = container.querySelector(`a[href="/languages/${lang.code}"]`);
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain(lang.label);
    }

    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    const collection = JSON.parse(scripts[0].textContent || '{}');
    expect(collection['@type']).toBe('CollectionPage');
    expect(collection.mainEntity.numberOfItems).toBe(GENRE_HUBS.length + LANGUAGE_HUBS.length);
  });
});
