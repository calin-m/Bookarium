import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Heart, ExternalLink } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { FOOTER_COLLECTION_SLUGS } from '@/lib/seo-hubs';

const EXPLORE_LINKS = [
  { href: ROUTES.POPULAR, label: 'Most Popular Classics' },
  { href: ROUTES.GENRES, label: 'All Genres & Languages' },
  { href: ROUTES.COLLECTIONS, label: 'Curated Reading Lists' },
  { href: ROUTES.AUTHORS, label: 'Classic Authors' },
  { href: ROUTES.ERAS, label: 'Historical Eras' },
] as const;

const ABOUT_AND_LEGAL_LINKS = [
  { href: ROUTES.ABOUT, label: 'About Bookarium' },
  { href: ROUTES.CONTACT, label: 'Contact & Inquiries' },
  { href: ROUTES.PRIVACY, label: 'Privacy & Data Architecture' },
  { href: ROUTES.TERMS, label: 'Terms of Service' },
  { href: ROUTES.COPYRIGHT, label: 'Copyright & Licensing' },
] as const;

const CREDIT_LINKS = [
  { href: SITE_CONFIG.PROJECT_GUTENBERG, label: 'Project Gutenberg Archive' },
  { href: SITE_CONFIG.WIKIDATA, label: 'Wikidata Knowledge Graph' },
  { href: SITE_CONFIG.FIGMA_BOOKSAW, label: 'Booksaw UI Template (CC BY 4.0)' },
  { href: SITE_CONFIG.GOOGLE_ANTIGRAVITY, label: 'Google Antigravity (AI Co-Engineer)' },
] as const;

export interface FooterProps {
  hasFloatingDock?: boolean;
}

export const Footer: React.FC<FooterProps> = ({ hasFloatingDock = false }) => {
  return (
    <footer
      className={`w-full border-t border-border bg-muted text-foreground pt-10 sm:pt-14 ${
        hasFloatingDock
          ? 'pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))]'
          : 'pb-[calc(1rem+env(safe-area-inset-bottom,0px))]'
      } sm:pb-5 transition-colors duration-theme`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10">

          {/* Col 1: Brand & Origin */}
          <div className="space-y-4">
            <a
              href={SITE_CONFIG.GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 group hover:opacity-90 transition-opacity focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              aria-label="Bookarium GitHub repository"
            >
              <div className="w-7 h-7 flex items-center justify-center group-hover:scale-105 transition-transform">
                <BrandLogo
                  idPrefix="footer"
                  className="w-7 h-7"
                  testId="brand-monogram-icon"
                />
              </div>
              <span className="text-xl font-serif font-bold text-foreground group-hover:text-primary transition-colors">
                {SITE_CONFIG.LOGO_TEXT}
              </span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed font-sans">
              A free online library of 78,000+ classic public domain books from Project Gutenberg—read in your browser or save copies for offline reading, with no accounts or paywalls.
            </p>
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-success font-mono font-medium">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>100% Public Domain • Zero API Keys Required</span>
              </div>
              <p className="text-[11px] font-sans text-muted-foreground leading-snug">
                Independent open-source reader • Not affiliated with or endorsed by Project Gutenberg (PGLAF).
              </p>
            </div>
          </div>

          {/* Col 2: Explore Hubs */}
          <div>
            <h2 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              Explore
            </h2>
            <ul className="space-y-1 text-xs text-muted-foreground font-sans">
              {EXPLORE_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="hover:text-primary transition-colors inline-block py-1 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 3: Featured Genres */}
          <div>
            <h2 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              Featured Genres
            </h2>
            <ul className="space-y-1 text-xs text-muted-foreground font-sans">
              {FOOTER_COLLECTION_SLUGS.map((col) => (
                <li key={col.slug}>
                  <Link
                    href={ROUTES.GENRE(col.slug)}
                    prefetch={false}
                    className="hover:text-primary transition-colors inline-block py-1 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                  >
                    {col.anchorText}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Col 4: About & Legal */}
          <div className="space-y-3">
            <h2 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              About &amp; Legal
            </h2>
            <ul className="space-y-1 text-xs text-muted-foreground font-sans">
              {ABOUT_AND_LEGAL_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className="text-foreground hover:text-primary transition-colors inline-block py-1 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground leading-relaxed font-sans pt-1">
              All works on Bookarium are filtered per country against regional public domain statutes so protected titles are withheld locally. Zero DRM, no subscriptions, zero ad tracking.
            </p>
          </div>

        </div>

        {/* Slim Attribution Strip */}
        <div className="mt-8 pt-4 border-t border-border/60 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-x-4 text-xs text-muted-foreground">
          <span className="font-mono font-bold uppercase tracking-wider text-foreground shrink-0 text-[11px]">
            Sources & Credits:
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-sans">
            {CREDIT_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-primary transition-colors inline-flex items-center gap-1 py-1 underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
              >
                <span>{item.label}</span>
                <span className="sr-only"> (opens in a new tab)</span>
                <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>

        {/* Bottom Copyright Strip */}
        <div className="mt-4 pt-4 sm:pt-5 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-xs font-mono text-muted-foreground">
          <div className="text-center sm:text-left">
            © {new Date().getFullYear()}{' '}
            <a
              href={SITE_CONFIG.GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary underline-offset-4 hover:underline transition-colors font-medium text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs"
            >
              {SITE_CONFIG.NAME}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
            . Designed for Literature.
          </div>
          <div className="flex items-center justify-center sm:justify-end gap-1 text-center sm:text-right">
            <span>{SITE_CONFIG.TAGLINE}</span>
            <Heart className="w-3 h-3 text-destructive fill-current ml-1" aria-hidden="true" />
          </div>
        </div>

      </div>
    </footer>
  );
};
