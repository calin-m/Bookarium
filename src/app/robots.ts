/**
 * @module src/app/robots
 * @scope Search engine and crawler `robots.txt` directive generator partitioning legitimate Search/AI-Search bots from bulk AI training and SEO harvesting crawlers.
 * @invariant Allow canonical public routes (`/`, `/privacy`, `/copyright`, `/read/`, `/u/`, `/covers/`, `/og/books/`) and legitimate Search/AI-Search crawlers while disallowing faceted catalog query permutations, `/api/*`, `/auth/*`, and `/account` (preserving `?s=` card share tokens), and explicitly disallow `/` for bulk AI pre-training and SEO-scraper bots (`GPTBot`, `CCBot`, `ClaudeBot`, `anthropic-ai`, `Bytespider`, `Meta-ExternalAgent`, `AhrefsBot`, `SemrushBot`, `MJ12bot`, `DotBot`, `BLEXBot`, `DataForSeoBot`).
 * @rationale Blocking combinatorial search query permutations and bulk AI-training crawlers shields serverless functions, Supabase PostgreSQL, and Cloudflare R2 egress without harming organic Search or AI Search discoverability.
 * @adr ADR-016, ADR-080
 */

import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/config/site-config';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy', '/copyright', '/read/', '/u/', '/covers/', '/og/books/'],
        disallow: [
          '/*?*search=*',
          '/*?*topic=*',
          '/*?*languages=*',
          '/*?*sort=*',
          '/*?*era=*',
          '/*?*format=*',
          '/*?*mime_type=*',
          '/*?*page=*',
          '/*?*size=*',
          '/*?*view=*',
          '/*?*ids=*',
          '/*?*has_quotes=*',
          '/*?*pool=*',
          '/*?*author_year_start=*',
          '/*?*author_year_end=*',
          '/*?*country=*',
          '/api/*',
          '/auth/*',
          '/account',
        ],
      },
      {
        // Disallow bulk AI model pre-training and aggressive SEO link-scraping crawlers
        // while keeping Search Engines, Social Unfurlers, and Real-Time AI Search bots allowed under `*`.
        userAgent: [
          'GPTBot',
          'CCBot',
          'ClaudeBot',
          'anthropic-ai',
          'Bytespider',
          'Meta-ExternalAgent',
          'AhrefsBot',
          'SemrushBot',
          'MJ12bot',
          'DotBot',
          'BLEXBot',
          'DataForSeoBot',
        ],
        disallow: '/',
      },
    ],
    sitemap: `${SITE_CONFIG.SITE_URL}/sitemap.xml`,
  };
}

