import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import AboutLayout, { metadata } from './layout';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

describe('AboutLayout', () => {
  it('exposes accurate about metadata, canonical url, and Twitter summary card', () => {
    expect(metadata.title).toBe('About Bookarium');
    expect(metadata.description).toBeDefined();
    expect(metadata.alternates?.canonical).toBe(ROUTES.ABOUT);
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      siteName: SITE_CONFIG.NAME,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.ABOUT}`,
      images: [expect.objectContaining({ url: ROUTES.OG_SITE_CARD, width: 1200, height: 630 })],
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: `About Bookarium | ${SITE_CONFIG.NAME}`,
      images: [ROUTES.OG_SITE_CARD],
    });
  });

  it('renders children transparently without modifying DOM tree', () => {
    render(
      <AboutLayout>
        <div data-testid="about-children">About Content</div>
      </AboutLayout>
    );

    expect(screen.getByTestId('about-children')).toBeInTheDocument();
  });
});
