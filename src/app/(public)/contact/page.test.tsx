import { describe, it, expect, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import ContactPage, { revalidate } from './page';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

const mutableSiteConfig = SITE_CONFIG as { LEGAL_CONTACT_FORM: string };
const originalFormUrl = SITE_CONFIG.LEGAL_CONTACT_FORM;

afterEach(() => {
  mutableSiteConfig.LEGAL_CONTACT_FORM = originalFormUrl;
});

describe('ContactPage', () => {
  it('compiles statically with revalidate = false and renders GitHub channels when intake form is unset', () => {
    expect(revalidate).toBe(false);
    mutableSiteConfig.LEGAL_CONTACT_FORM = '';
    render(<ContactPage />);

    expect(screen.getByRole('heading', { level: 1, name: /^Contact Bookarium$/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open GitHub Issues/i })).toHaveAttribute(
      'href',
      `${SITE_CONFIG.GITHUB_REPO}/issues`
    );
    expect(screen.getByRole('link', { name: /Report a Bug or Request a Feature/i })).toHaveAttribute(
      'href',
      `${SITE_CONFIG.GITHUB_REPO}/issues`
    );
    expect(screen.getByRole('link', { name: /Open GitHub Security Advisories/i })).toHaveAttribute(
      'href',
      `${SITE_CONFIG.GITHUB_REPO}/security/advisories`
    );
    expect(screen.getByRole('link', { name: /View Takedown Checklist/i })).toHaveAttribute(
      'href',
      `${ROUTES.COPYRIGHT}#sec-5`
    );
  });

  it('renders the confidential intake portal button when LEGAL_CONTACT_FORM is configured', () => {
    mutableSiteConfig.LEGAL_CONTACT_FORM = 'https://forms.example.com/intake';
    render(<ContactPage />);

    expect(screen.getByRole('link', { name: /Open Confidential Intake Portal/i })).toHaveAttribute(
      'href',
      'https://forms.example.com/intake'
    );
  });
});
