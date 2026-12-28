import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import TermsPage, { revalidate } from './page';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG } from '@/config/site-config';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
  usePathname: () => '/terms',
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/presentation/Footer', () => ({
  Footer: () => <footer data-testid="mock-footer">Mock Footer</footer>,
}));

describe('TermsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('scrollTo', vi.fn());
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders header, version badge, all 7 section headings, and solid border-border styling', () => {
    expect(revalidate).toBe(false);
    const { container } = render(<TermsPage />);

    expect(screen.getByRole('heading', { level: 1, name: /Terms of Service/i })).toBeInTheDocument();
    expect(screen.getAllByText(new RegExp(SITE_CONFIG.TOS_VERSION)).length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText(/1\. Acceptance & Scope/i)).toBeInTheDocument();
    expect(screen.getByText(/2\. Public Domain Works & Non-Affiliation/i)).toBeInTheDocument();
    expect(screen.getByText(/3\. Account Eligibility & Stewardship/i)).toBeInTheDocument();
    expect(screen.getByText(/4\. Acceptable Use & Public Scholar Profiles/i)).toBeInTheDocument();
    expect(screen.getByText(/5\. User Content Ownership & Sync License/i)).toBeInTheDocument();
    expect(screen.getByText(/6\. Open-Source Software & Infrastructure/i)).toBeInTheDocument();
    expect(screen.getByText(/7\. Disclaimers, Changes & Contact/i)).toBeInTheDocument();
    expect(screen.getByText(/not affiliated with, sponsored by, or endorsed by Project Gutenberg/i)).toBeInTheDocument();
    expect(screen.getByText(/13 years of age/i)).toBeInTheDocument();
    expect(screen.getByText(/MIT License/i)).toBeInTheDocument();
    expect(screen.getByText(/Last Updated: December 2026/i)).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('border-primary/20');
  });

  it('cross-links privacy, copyright, account security, and jump-to-section anchors', () => {
    const { container } = render(<TermsPage />);

    const tocNav = screen.getByRole('navigation', { name: 'On this page' });
    expect(tocNav.querySelectorAll('a')).toHaveLength(7);
    expect(container.querySelector('#sec-1')).toHaveClass('scroll-mt-24');

    const privacyLinks = screen.getAllByRole('link', { name: /Privacy Architecture/i });
    expect(privacyLinks.length).toBeGreaterThanOrEqual(2);
    for (const link of privacyLinks) {
      expect(link).toHaveAttribute('href', ROUTES.PRIVACY);
    }

    expect(screen.getByRole('link', { name: /Copyright & Public Domain Governance/i })).toHaveAttribute(
      'href',
      ROUTES.COPYRIGHT
    );
    expect(screen.getByRole('link', { name: /Account Security/i })).toHaveAttribute(
      'href',
      `${ROUTES.ACCOUNT}?tab=security`
    );
    expect(screen.getByRole('link', { name: /^Bookarium Repository$/i })).toHaveAttribute(
      'href',
      SITE_CONFIG.GITHUB_REPO
    );
    expect(screen.getByRole('link', { name: /Back to Catalog/i })).toHaveAttribute('href', ROUTES.HOME);
  });

  it('surfaces configured external legal contact form when NEXT_PUBLIC_LEGAL_CONTACT_FORM is active', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(SITE_CONFIG, 'LEGAL_CONTACT_FORM');
    Object.defineProperty(SITE_CONFIG, 'LEGAL_CONTACT_FORM', {
      value: 'https://example.com/legal-contact',
      writable: true,
      configurable: true,
    });

    try {
      render(<TermsPage />);
      expect(screen.getByRole('link', { name: /Legal & Privacy Contact Form/i })).toHaveAttribute(
        'href',
        'https://example.com/legal-contact'
      );
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(SITE_CONFIG, 'LEGAL_CONTACT_FORM', originalDescriptor);
      }
    }
  });

  it('navigates via Navbar and supports BackToTop scroll behavior', () => {
    render(<TermsPage />);

    fireEvent.click(screen.getByLabelText('Bookshelf'));
    expect(mockPush).toHaveBeenCalledWith(ROUTES.BOOKSHELF);

    window.scrollY = 400;
    fireEvent.scroll(window);
    const backToTopBtn = screen.getByRole('button', { name: /Back to top/i });
    fireEvent.click(backToTopBtn);
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });
});
