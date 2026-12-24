import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import CompendiumLayout, { metadata } from './layout';

describe('CompendiumLayout', () => {
  it('defines canonical metadata pointing to /compendium', () => {
    expect(metadata.title).toBe('Literary Compendium & Author Atlas');
    expect(metadata.alternates?.canonical).toBe('/compendium');
    expect(metadata.openGraph?.url).toMatch(/\/compendium$/);
  });

  it('renders children directly', () => {
    render(
      <CompendiumLayout>
        <div data-testid="compendium-child">Child Content</div>
      </CompendiumLayout>
    );
    expect(screen.getByTestId('compendium-child')).toBeInTheDocument();
  });
});
