import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import ErasDirectoryPage, { metadata } from './page';
import { ERA_HUBS } from '@/lib/seo-hubs';

describe('ErasDirectoryPage (/eras)', () => {
  it('exposes canonical metadata, links to all historical eras, and Schema.org structured data', () => {
    expect(metadata.alternates?.canonical).toBe('/eras');
    const { container } = render(<ErasDirectoryPage />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Explore Classic Literature by Historical Era/i,
      })
    ).toBeInTheDocument();

    for (const era of ERA_HUBS) {
      const link = container.querySelector(`a[href="/eras/${era.slug}"]`);
      expect(link).not.toBeNull();
      expect(link?.textContent).toContain(era.label);
    }

    const scripts = document.querySelectorAll('script[type="application/ld+json"]');
    expect(scripts.length).toBeGreaterThanOrEqual(2);
    const collection = JSON.parse(scripts[0].textContent || '{}');
    expect(collection.mainEntity.numberOfItems).toBe(ERA_HUBS.length);
  });
});
