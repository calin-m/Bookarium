import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import ContactLayout, { metadata } from './layout';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

describe('ContactLayout', () => {
  it('exposes accurate contact metadata, canonical url, and Twitter summary card', () => {
    expect(metadata.title).toBe('Contact & Inquiries');
    expect(metadata.description).toBeDefined();
    expect(metadata.alternates?.canonical).toBe(ROUTES.CONTACT);
    expect(metadata.openGraph).toMatchObject({
      type: 'website',
      siteName: SITE_CONFIG.NAME,
      url: `${SITE_CONFIG.SITE_URL}${ROUTES.CONTACT}`,
      images: [expect.objectContaining({ url: ROUTES.OG_SITE_CARD, width: 1200, height: 630 })],
    });
    expect(metadata.twitter).toMatchObject({
      card: 'summary_large_image',
      title: `Contact & Inquiries | ${SITE_CONFIG.NAME}`,
      images: [ROUTES.OG_SITE_CARD],
    });
  });

  it('renders children transparently without modifying DOM tree', () => {
    render(
      <ContactLayout>
        <div data-testid="contact-children">Contact Content</div>
      </ContactLayout>
    );

    expect(screen.getByTestId('contact-children')).toBeInTheDocument();
  });
});
