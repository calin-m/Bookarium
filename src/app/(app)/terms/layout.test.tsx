import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import TermsLayout, { metadata } from './layout';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

describe('TermsLayout', () => {
  it('exposes accurate terms metadata, canonical url, and Twitter summary card', () => {
    expect(metadata.title).toBe('Terms of Service');
    expect(metadata.description).toBeDefined();
    expect(metadata.alternates?.canonical).toBe(ROUTES.TERMS);
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      siteName: SITE_CONFIG.NAME,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.TERMS}`,
      images: [expect.objectContaining({ url: ROUTES.OG_SITE_CARD, width: 1200, height: 630 })],
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: `Terms of Service | ${SITE_CONFIG.NAME}`,
      images: [ROUTES.OG_SITE_CARD],
    });
  });

  it('renders children transparently without modifying DOM tree', () => {
    render(
      <TermsLayout>
        <div data-testid="terms-children">Terms Content</div>
      </TermsLayout>
    );

    expect(screen.getByTestId('terms-children')).toBeInTheDocument();
  });
});
