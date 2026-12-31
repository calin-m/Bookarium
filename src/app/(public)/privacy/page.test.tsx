import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import PrivacyPage, { revalidate } from './page';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => '/privacy',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/presentation/Footer', () => ({
  Footer: () => <footer data-testid="mock-footer">Mock Footer</footer>,
}));

describe('PrivacyPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('scrollTo', vi.fn());
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders page header, data controller contact, and architectural manifesto with solid border-border', () => {
    expect(revalidate).toBe(false);
    const { container } = render(<PrivacyPage />);

    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(mockPush).toHaveBeenCalledWith('/?auth=sign_in');

    expect(screen.getByRole('heading', { level: 1, name: /Privacy & Data Architecture/i })).toBeInTheDocument();
    expect(screen.getByText(/Transparent Data Architecture/i)).toBeInTheDocument();
    expect(
      screen.getByText(/zero advertising networks, zero cross-site behavioral profiling/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Data Controller & Privacy Inquiries:/i)).toBeInTheDocument();
    expect(screen.getByText(/serves as the/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Bookarium Repository$/i })).toHaveAttribute(
      'href',
      SITE_CONFIG.GITHUB_REPO
    );
    expect(container.innerHTML).not.toContain('border-primary/20');
  });

  it('renders all core GDPR and ePrivacy disclosure sections accurately', () => {
    render(<PrivacyPage />);

    // Section 1: No Ad Tracking & Privacy-First Telemetry
    expect(screen.getByText(/1\. No Ad Tracking & Privacy-First Telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/Bookarium does not load Google Analytics, Meta Pixels/i)).toBeInTheDocument();
    expect(screen.getByText(/Privacy-First Aggregate Telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/automatically discarded within 24 hours/i)).toBeInTheDocument();
    expect(screen.getByText(/Edge Infrastructure, Firewall \(WAF\) & Security Logging:/i)).toBeInTheDocument();
    expect(screen.getAllByText(/next\/font\/google/i)).toHaveLength(2);

    // Section 2: Cookie Exemption & Accurate First-Party Cookie Inventory
    expect(screen.getByText(/2\. Why There Is No Cookie Consent Banner/i)).toBeInTheDocument();
    expect(screen.getByText(/Strictly Necessary Authentication & Session Cookies:/i)).toBeInTheDocument();
    expect(screen.getByText(/sb-\*-auth-token/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-client-ip-sync/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-auth-hint/i)).toBeInTheDocument();
    expect(screen.getByText(/Functional Copyright Jurisdiction Verification:/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-geo-country/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-dev-country-override/i)).toBeInTheDocument();
    expect(screen.getByText(/Max-Age=7 days/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-theme-preference/i)).toBeInTheDocument();
    expect(screen.getByText(/Zero Advertising or Tracking Cookies:/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Copyright & Public Domain Governance/i })).toHaveAttribute(
      'href',
      ROUTES.COPYRIGHT
    );

    // Section 3: Local-First Storage
    expect(screen.getByText(/3\. Local-First Browser Storage/i)).toBeInTheDocument();
    expect(screen.getByText(/localStorage & sessionStorage:/i)).toBeInTheDocument();
    expect(screen.getByText(/12-hour cache/i)).toBeInTheDocument();
    expect(screen.getByText(/100 books with a 30-day expiry/i)).toBeInTheDocument();
    expect(screen.getByText(/IndexedDB & Service Worker Cache Storage:/i)).toBeInTheDocument();
    expect(screen.getByText(/Offline Storage Limit preference \(250 MiB default\)/i)).toBeInTheDocument();
    expect(screen.getByText(/cover_cache/i)).toBeInTheDocument();
    expect(screen.getByText(/bookarium-app-shell-v12/i)).toBeInTheDocument();
    expect(screen.getByText(/On-Device Web Speech API Narration:/i)).toBeInTheDocument();
    expect(screen.getByText(/window\.speechSynthesis/i)).toBeInTheDocument();
    expect(screen.getByText(/Bookarium never records reader voice input/i)).toBeInTheDocument();

    // Section 4: Account Data, Signup Provisioning & Public vs Private Account Modes
    expect(screen.getByText(/4\. Cloud Sync & Account Data/i)).toBeInTheDocument();
    expect(screen.getByText(/GDPR Article 6\(1\)\(b\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Created on Sign-Up \(Account & Profile Initialization\):/i)).toBeInTheDocument();
    expect(screen.getByText(/tos_accepted_version/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Terms of Service$/i })).toHaveAttribute(
      'href',
      ROUTES.TERMS
    );
    expect(screen.getByText(/Full Name/i)).toBeInTheDocument();
    expect(screen.getByText(/display_name/i)).toBeInTheDocument();
    expect(screen.getAllByText(/is_public = false/i)).toHaveLength(2);
    expect(screen.getByText(/Google OAuth identity metadata/i)).toBeInTheDocument();
    expect(screen.getByText(/user_book_curation/i)).toBeInTheDocument();
    expect(screen.getAllByText(/book_id/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/user_annotations/i)).toBeInTheDocument();
    expect(screen.getByText(/symposium_sessions/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Active session metadata maintained natively by Supabase Auth/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/inspect masked network IP and device labels or revoke active sessions/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Data Retention Schedule & Criteria \(GDPR Art\. 13\(2\)\(a\)\)/i)).toBeInTheDocument();
    expect(screen.getByText(/zero soft-delete holding periods or archives/i)).toBeInTheDocument();
    expect(
      screen.getAllByText(/platform-enforced rolling security rotation window/i)
    ).toHaveLength(2);
    expect(
      screen.getByText(/Private vs\. Public Account Modes \(Private by Default on Sign-Up\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Private Sanctuary \(Default on Sign-Up\)/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Public Scholar Profile \(Opt-In — Where to Change\)/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Enable Public Scholar Profile/i)).toBeInTheDocument();
    expect(screen.getByText(/Public Shelf/i)).toBeInTheDocument();
    const accountLinks = screen.getAllByRole('link', { name: '/account' });
    expect(accountLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of accountLinks) {
      expect(link).toHaveAttribute('href', ROUTES.ACCOUNT);
    }
    expect(screen.getByRole('link', { name: '/bookshelf' })).toHaveAttribute(
      'href',
      ROUTES.BOOKSHELF
    );

    // Section 5: User Rights & Self-Service Erasure
    expect(screen.getByText(/5\. Your Rights & Self-Service Data Erasure/i)).toBeInTheDocument();
    expect(screen.getByText(/GDPR Articles 15–21/i)).toBeInTheDocument();
    expect(screen.getByText(/object \(GDPR Article 21\)/i)).toBeInTheDocument();
    expect(screen.getByText(/lodge a complaint/i)).toBeInTheDocument();
    expect(screen.getByText(/Information Commissioner's Office \(ICO\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Email-Verified 3-Tier Zero-Retention Erasure Protocol/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Database Purge/i)).toBeInTheDocument();
    expect(screen.queryByText(/avatar files/i)).not.toBeInTheDocument();
    expect(screen.getByText(/non-identifying guest defaults/i)).toBeInTheDocument();
    expect(screen.getByText(/mutual Reader Circle & Symposium links without altering fellow scholars/i)).toBeInTheDocument();
    expect(screen.getAllByText(/all 12 user tables/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/deletion challenge & invite throttle telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Hardware Teardown/i)).toBeInTheDocument();
    expect(screen.getAllByText(/bookarium-app-shell-/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/15 public tables/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. Zero Soft Deletes/i)).toBeInTheDocument();
    expect(screen.getByText(/Guest Reader Dominion:/i)).toBeInTheDocument();
    expect(screen.getByText(/on Bookshelf including Favorites/i)).toBeInTheDocument();
    expect(screen.getByText(/Clear Offline Downloads/i)).toBeInTheDocument();
    expect(screen.getByText(/Clear All Local Data/i)).toBeInTheDocument();

    // Section 6: US & Global Privacy Frameworks
    expect(screen.getByText(/6\. United States & Global Privacy Frameworks/i)).toBeInTheDocument();
    expect(screen.getByText(/California Consumer Privacy Act/i)).toBeInTheDocument();
    expect(screen.getByText(/Do Not Sell or Share My Personal Information:/i)).toBeInTheDocument();
    expect(screen.getByText(/Children's Online Privacy Protection \(COPPA & GDPR Art\. 8\)/i)).toBeInTheDocument();
    expect(screen.getByText(/account registration is strictly limited to individuals aged 13 or older/i)).toBeInTheDocument();
    expect(screen.getByText(/United Kingdom \(UK GDPR\) & International Parity/i)).toBeInTheDocument();
    expect(screen.getByText(/Quebec Law 25/i)).toBeInTheDocument();
    expect(screen.getByText(/Switzerland \(FADP\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Brazil \(LGPD\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Australian Privacy Principles — APPs/i)).toBeInTheDocument();

    // Section 7: Infrastructure Providers & Open Archives & Date
    expect(screen.getByText(/7\. Infrastructure Providers & Open Archives/i)).toBeInTheDocument();
    expect(screen.queryByText(/7\. Infrastructure Partners/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Vercel Edge Platform/i)).toBeInTheDocument();
    expect(screen.getByText(/24h ephemeral request hashes/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Supabase/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Project Gutenberg/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Cloudflare R2 & Turnstile/i)).toBeInTheDocument();
    expect(screen.getByText(/loaded on sign-in, sign-up, magic-link, password reset\/update, email verification resend, and account deletion request\/confirmation resend forms/i)).toBeInTheDocument();
    expect(screen.getByText(/loads only on sign-in, sign-up, magic-link, password reset\/update, email verification resend, and account deletion request\/confirmation resend forms/i)).toBeInTheDocument();
    expect(screen.getByText(/when you click “Save Offline”/i)).toBeInTheDocument();
    expect(screen.queryByText(/Download for Offline/i)).not.toBeInTheDocument();
    expect(screen.getByText(/zero advertising or cross-site tracking cookies/i)).toBeInTheDocument();
    expect(screen.getByText(/Optional Google OAuth & Self-Hosted Typography:/i)).toBeInTheDocument();
    expect(
      screen.getByText(/International Data Transfers & Processor Safeguards \(GDPR Art\. 13\(1\)\(f\)\):/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Data Processing Agreements \(DPA\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Standard Contractual Clauses \(SCCs\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Updated: December 2026/i)).toBeInTheDocument();
  });

  it('provides working navigation links to catalog, account settings, and legal contact channels', () => {
    render(<PrivacyPage />);

    const backLink = screen.getByRole('link', { name: /Back to Catalog/i });
    expect(backLink).toHaveAttribute('href', ROUTES.HOME);

    const accountLink = screen.getByRole('link', { name: /Execute Self-Service Deletion in Account Security/i });
    expect(accountLink).toHaveAttribute('href', ROUTES.ACCOUNT + '?tab=security');

    if (SITE_CONFIG.LEGAL_CONTACT_FORM) {
      expect(screen.getByRole('link', { name: /Submit Privacy \/ GDPR Inquiry/i })).toHaveAttribute(
        'href',
        SITE_CONFIG.LEGAL_CONTACT_FORM
      );
      expect(screen.getByRole('link', { name: /Privacy & Legal Contact Form/i })).toHaveAttribute(
        'href',
        SITE_CONFIG.LEGAL_CONTACT_FORM
      );
    } else {
      expect(
        screen.getByRole('link', { name: /Contact Data Controller \(Maintainer Repository\)/i })
      ).toHaveAttribute('href', SITE_CONFIG.GITHUB_REPO);
    }
  });

  it('surfaces configured external legal contact form links when NEXT_PUBLIC_LEGAL_CONTACT_FORM is active', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(SITE_CONFIG, 'LEGAL_CONTACT_FORM');
    Object.defineProperty(SITE_CONFIG, 'LEGAL_CONTACT_FORM', {
      value: 'https://example.com/privacy-contact',
      writable: true,
      configurable: true,
    });

    try {
      render(<PrivacyPage />);
      expect(screen.getByRole('link', { name: /Privacy & Legal Contact Form/i })).toHaveAttribute(
        'href',
        'https://example.com/privacy-contact'
      );
      expect(screen.getByRole('link', { name: /Submit Privacy \/ GDPR Inquiry/i })).toHaveAttribute(
        'href',
        'https://example.com/privacy-contact'
      );
      expect(
        screen.queryByRole('link', { name: /Contact Data Controller \(Maintainer Repository\)/i })
      ).not.toBeInTheDocument();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(SITE_CONFIG, 'LEGAL_CONTACT_FORM', originalDescriptor);
      }
    }
  });

  it('handles Navbar view change callback by navigating via router', () => {
    render(<PrivacyPage />);

    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);

    expect(mockPush).toHaveBeenCalledWith(ROUTES.BOOKSHELF);
  });

  it('renders BackToTop button upon scrolling past threshold and triggers smooth scroll to top', () => {
    render(<PrivacyPage />);

    expect(screen.queryByRole('button', { name: /Back to top/i })).not.toBeInTheDocument();

    window.scrollY = 400;
    fireEvent.scroll(window);

    const backToTopBtn = screen.getByRole('button', { name: /Back to top/i });
    expect(backToTopBtn).toBeInTheDocument();

    fireEvent.click(backToTopBtn);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('renders jump-to-section navigation pills and constrains narrative blocks to editorial max-w-prose', () => {
    const { container } = render(<PrivacyPage />);
    const tocNav = screen.getByRole('navigation', { name: 'On this page' });
    expect(tocNav).toBeInTheDocument();
    expect(tocNav.querySelectorAll('a')).toHaveLength(7);
    expect(container.querySelector('#sec-1')).toHaveClass('scroll-mt-24');
    expect(container.querySelector('ul.max-w-prose')).toBeInTheDocument();
  });
});
