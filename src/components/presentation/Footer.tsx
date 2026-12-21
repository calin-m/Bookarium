import React from 'react';
import Link from 'next/link';
import { ShieldCheck, Heart, ExternalLink } from 'lucide-react';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { FOOTER_COLLECTION_SLUGS } from '@/lib/seo-hubs';

export const Footer: React.FC = () => {
  return (
    <footer className="w-full border-t border-border bg-muted text-foreground pt-10 sm:pt-14 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-5 transition-colors duration-theme">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 md:gap-10">
          
          {/* Col 1: About Brand */}
          <div className="space-y-4">
            <a
              href={SITE_CONFIG.GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 group hover:opacity-90 transition-opacity"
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
            </a>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed font-sans">
              A free online library of 78,000+ classic public domain books from Project Gutenberg—read in your browser or save copies for offline reading, with no accounts or paywalls.
            </p>
            <div className="inline-flex items-center gap-1.5 text-xs text-success font-mono font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>100% Public Domain</span>
            </div>
          </div>

          {/* Col 2: Open Data Sources & Design Foundation */}
          <div>
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              Sources & Credits
            </h4>
            <ul className="space-y-1 sm:space-y-2 text-xs text-muted-foreground font-mono">
              <li>
                <a
                  href={SITE_CONFIG.PROJECT_GUTENBERG}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors inline-flex items-center gap-1 py-1"
                >
                  Project Gutenberg Archive <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONFIG.WIKIDATA}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors inline-flex items-center gap-1 py-1"
                >
                  Wikidata Knowledge Graph <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONFIG.FIGMA_BOOKSAW}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors inline-flex items-center gap-1 py-1"
                >
                  Booksaw UI Template (CC BY 4.0) <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              </li>
              <li>
                <a
                  href={SITE_CONFIG.GOOGLE_ANTIGRAVITY}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-primary transition-colors inline-flex items-center gap-1 py-1"
                >
                  Google Antigravity (AI Co-Engineer) <ExternalLink className="w-3 h-3 text-muted-foreground" />
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Popular Genres */}
          <div>
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              Preserved Collections
            </h4>
            <ul className="space-y-1.5 text-xs text-muted-foreground font-sans">
              {FOOTER_COLLECTION_SLUGS.map((col) => (
                <li key={col.slug}>
                  <Link
                    href={ROUTES.GENRE(col.slug)}
                    prefetch={false}
                    className="hover:text-primary transition-colors inline-block py-0.5 underline-offset-4 hover:underline"
                  >
                    {col.anchorText}
                  </Link>
                </li>
              ))}
              <li className="pt-1">
                <Link
                  href={ROUTES.GENRES}
                  prefetch={false}
                  className="font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 py-0.5 underline-offset-4 hover:underline"
                >
                  All Genres & Languages →
                </Link>
              </li>
              <li>
                <Link
                  href={ROUTES.COLLECTIONS}
                  prefetch={false}
                  className="font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 py-0.5 underline-offset-4 hover:underline"
                >
                  Curated Reading Lists →
                </Link>
              </li>
              <li>
                <Link
                  href={ROUTES.AUTHORS}
                  prefetch={false}
                  className="font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 py-0.5 underline-offset-4 hover:underline"
                >
                  Classic Authors →
                </Link>
              </li>
              <li>
                <Link
                  href={ROUTES.ERAS}
                  prefetch={false}
                  className="font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 py-0.5 underline-offset-4 hover:underline"
                >
                  Historical Eras →
                </Link>
              </li>
              <li>
                <Link
                  href={ROUTES.POPULAR}
                  prefetch={false}
                  className="font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 py-0.5 underline-offset-4 hover:underline"
                >
                  Most Popular Classics →
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Legal & Public Domain Manifesto */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-bold uppercase tracking-widest text-foreground mb-4 pb-1 border-b border-border">
              100% Legal & Open
            </h4>
            <p className="text-xs text-muted-foreground leading-relaxed font-sans">
              All works on Bookarium are filtered per country against regional public domain statutes so protected titles are withheld locally. Zero DRM, no subscriptions, zero ad tracking.
            </p>
            <div className="pt-1 flex flex-col gap-1">
              <Link
                href={ROUTES.PRIVACY}
                prefetch={false}
                className="text-xs font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 underline-offset-4 hover:underline py-1"
              >
                Privacy & Data Architecture →
              </Link>
              <Link
                href={ROUTES.COPYRIGHT}
                prefetch={false}
                className="text-xs font-mono text-foreground hover:text-primary transition-colors inline-flex items-center gap-1 underline-offset-4 hover:underline py-1"
              >
                Copyright & Licensing →
              </Link>
            </div>
            <div className="pt-1 space-y-1.5">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block">
                Zero API Keys Required • Public Domain Preservation
              </span>
              <p className="text-[11px] font-sans text-muted-foreground leading-snug">
                Independent open-source reader • Not affiliated with or endorsed by Project Gutenberg (PGLAF).
              </p>
            </div>
          </div>

        </div>

        {/* Bottom Copyright Strip */}
        <div className="mt-8 pt-4 sm:pt-5 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 text-xs font-mono text-muted-foreground">
          <div className="text-center sm:text-left">
            © {new Date().getFullYear()}{' '}
            <a
              href={SITE_CONFIG.GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-primary underline-offset-4 hover:underline transition-colors font-medium text-foreground"
            >
              {SITE_CONFIG.NAME}
            </a>
            . Designed for Literature.
          </div>
          <div className="flex items-center justify-center sm:justify-end gap-1 text-center sm:text-right">
            <span>{SITE_CONFIG.TAGLINE}</span>
            <Heart className="w-3 h-3 text-destructive fill-current ml-1" />
          </div>
        </div>

      </div>
    </footer>
  );
};
