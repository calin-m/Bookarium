/**
 * @module src/app/robots
 * @scope Search engine and crawler `robots.txt` directive generator partitioning legitimate Search/AI-Search bots from bulk AI training and SEO harvesting crawlers (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` from `@/lib/api-utils`).
 * @invariant Allow canonical public routes (`/`, `/privacy`, `/copyright`, `/genres/`, `/collections/`, `/authors/`, `/eras/`, `/popular`, `/languages/`, `/read/`, `/u/`, `/covers/`, `/og/books/`, `/og/site.png`) and legitimate Search/AI-Search crawlers while disallowing faceted catalog query permutations (`/*?*bookshelf=*`, `/*?*topic=*`, etc.), private/personal SPA views (`/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`), `/api/*`, `/auth/*`, and `/account` (preserving `?s=` card share tokens), and explicitly disallow `/` for every agent in `DISALLOWED_SCRAPER_BOT_USER_AGENTS`.
 * @rationale Blocking combinatorial search query permutations and bulk AI-training crawlers sourced from a single `DISALLOWED_SCRAPER_BOT_USER_AGENTS` registry shields serverless functions, Supabase PostgreSQL, and Cloudflare R2 egress without harming organic Search discoverability.
 * @adr ADR-016, ADR-080, ADR-086, ADR-090, ADR-091
 */

import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/config/site-config';
import { DISALLOWED_SCRAPER_BOT_USER_AGENTS } from '@/lib/api-utils';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/privacy',
          '/copyright',
          '/genres/',
          '/collections/',
          '/authors/',
          '/eras/',
          '/popular',
          '/languages/',
          '/read/',
          '/u/',
          '/covers/',
          '/og/books/',
          '/og/site.png',
        ],
        disallow: [
          '/*?*search=*',
          '/*?*topic=*',
          '/*?*bookshelf=*',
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
          '/bookshelf',
          '/favorites',
          '/notebook',
          '/bookmarks',
          '/api/*',
          '/auth/*',
          '/account',
        ],
      },
      {
        // Disallow bulk AI model pre-training and aggressive SEO link-scraping crawlers
        // while keeping Search Engines, Social Unfurlers, and Real-Time AI Search bots allowed under `*`.
        userAgent: [...DISALLOWED_SCRAPER_BOT_USER_AGENTS],
        disallow: '/',
      },
    ],
    sitemap: `${SITE_CONFIG.SITE_URL}/sitemap.xml`,
  };
}

