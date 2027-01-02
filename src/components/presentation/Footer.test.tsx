import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Footer } from './Footer';

describe('Footer component', () => {
  it('should render legal manifesto, links, and attribution', () => {
    render(<Footer />);
    expect(screen.getAllByText(/100% Public Domain/i)[0]).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Explore$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^Featured Genres$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /^About & Legal$/i })).toBeInTheDocument();
    expect(screen.getByText(/Sources & Credits:/i)).toBeInTheDocument();
    expect(screen.getByText(/Project Gutenberg Archive/i)).toBeInTheDocument();
    expect(screen.queryByText(/Gutendex/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Wikidata Knowledge Graph/i)).toBeInTheDocument();
    expect(screen.getByText(/Booksaw UI Template \(CC BY 4\.0\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Google Antigravity \(AI Co-Engineer\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Zero API Keys Required/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Not affiliated with or endorsed by Project Gutenberg \(PGLAF\)/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/A free online library of 78,000\+ classic public domain books from Project Gutenberg/i)
    ).toBeInTheDocument();

    const wikidataLink = screen.getByRole('link', { name: /Wikidata Knowledge Graph/i });
    expect(wikidataLink).toHaveAttribute('href', 'https://www.wikidata.org');
    expect(wikidataLink).toHaveAttribute('target', '_blank');

    const booksawLink = screen.getByRole('link', { name: /Booksaw UI Template/i });
    expect(booksawLink).toHaveAttribute(
      'href',
      'https://www.figma.com/community/file/1521831984874247291/booksaw-bookstore-ecommerce-website-design-template'
    );
    expect(booksawLink).toHaveAttribute('target', '_blank');

    const antigravityLink = screen.getByRole('link', { name: /Google Antigravity/i });
    expect(antigravityLink).toHaveAttribute('href', 'https://antigravity.google');
    expect(antigravityLink).toHaveAttribute('target', '_blank');

    const githubLinks = screen.getAllByRole('link', { name: /bookarium/i });
    expect(githubLinks.length).toBeGreaterThanOrEqual(1);
    expect(githubLinks[0]).toHaveAttribute('href', 'https://github.com/calin-m/Bookarium');

    expect(
      screen.getByText(/All works on Bookarium are filtered per country against regional public domain statutes so protected titles are withheld locally\./i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Zero DRM, no subscriptions, zero ad tracking\./i)
    ).toBeInTheDocument();

    const aboutLink = screen.getByRole('link', { name: /About Bookarium/i });
    expect(aboutLink).toHaveAttribute('href', '/about');
    expect(aboutLink).toHaveClass('py-1');

    const contactLink = screen.getByRole('link', { name: /Contact & Inquiries/i });
    expect(contactLink).toHaveAttribute('href', '/contact');
    expect(contactLink).toHaveClass('py-1');

    const privacyLink = screen.getByRole('link', { name: /Privacy & Data Architecture/i });
    expect(privacyLink).toHaveAttribute('href', '/privacy');
    expect(privacyLink).toHaveClass('py-1');

    const termsLink = screen.getByRole('link', { name: /Terms of Service/i });
    expect(termsLink).toHaveAttribute('href', '/terms');
    expect(termsLink).toHaveClass('py-1');

    const copyrightLink = screen.getByRole('link', { name: /Copyright & Licensing/i });
    expect(copyrightLink).toHaveAttribute('href', '/copyright');
    expect(copyrightLink).toHaveClass('py-1');

    const philosophyHubLink = screen.getByRole('link', { name: /Classical Philosophy & Ethics/i });
    expect(philosophyHubLink).toHaveAttribute('href', '/genres/philosophy');
    const allGenresLink = screen.getByRole('link', { name: /All Genres & Languages/i });
    expect(allGenresLink).toHaveAttribute('href', '/genres');
    expect(screen.getByRole('link', { name: /Curated Reading Lists/i })).toHaveAttribute(
      'href',
      '/collections'
    );
    expect(screen.getByRole('link', { name: /Classic Authors/i })).toHaveAttribute('href', '/authors');
    expect(screen.getByRole('link', { name: /Historical Eras/i })).toHaveAttribute('href', '/eras');
    expect(screen.getByRole('link', { name: /Most Popular Classics/i })).toHaveAttribute(
      'href',
      '/popular'
    );
    expect(screen.queryByRole('link', { name: /Literary Compendium/i })).not.toBeInTheDocument();
  });

  it('should apply responsive footer padding and centered copyright text alignment', () => {
    const { container } = render(<Footer />);
    const footer = container.querySelector('footer');
    expect(footer).toHaveClass(
      'pt-10',
      'sm:pt-14',
      'pb-[calc(1rem+env(safe-area-inset-bottom,0px))]',
      'sm:pb-5'
    );

    const copyrightText = screen.getByText(/Designed for Literature/i);
    expect(copyrightText).toHaveClass('text-center', 'sm:text-left');

    const wikidataLink = screen.getByRole('link', { name: /Wikidata Knowledge Graph/i });
    expect(wikidataLink).toHaveClass('py-1', 'focus-visible:ring-2');
    expect(wikidataLink).toHaveTextContent(/\(opens in a new tab\)/i);
    expect(screen.getByTestId('brand-monogram-icon')).toHaveAttribute('viewBox', '30 38 456 456');
  });

  it('adds mobile bottom dock clearance when hasFloatingDock is true', () => {
    const { container } = render(<Footer hasFloatingDock />);
    expect(container.querySelector('footer')).toHaveClass(
      'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]',
      'sm:pb-5'
    );
  });
});
