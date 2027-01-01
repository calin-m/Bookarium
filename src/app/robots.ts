/**
 * @module src/app/robots
 * @scope Search engine and crawler `robots.txt` directive generator partitioning legitimate Search/AI-Search bots from bulk AI training and SEO harvesting crawlers (`DISALLOWED_SCRAPER_BOT_USER_AGENTS` from `@/lib/api-utils`).
 * @invariant Allow canonical public routes (`/`, `/about`, `/contact`, `/llms.txt`, `/privacy`, `/terms`, `/copyright`, `/genres/`, `/collections/`, `/authors/`, `/eras/`, `/popular`, `/languages/`, `/compendium`, `/read/`, `/u/`, `/covers/`, `/og/site.png`) and legitimate Search/AI-Search crawlers under `*`, move `/og/books/` to explicit social-unfurler allowlisting (`Twitterbot`, `facebookexternalhit`, `LinkedInBot`, `Discordbot`, `Slackbot`, `WhatsApp`, `TelegramBot`, `Applebot`) while disallowing `/og/books/` and `/*?*s=*` on general `*` crawlers, keep `Amzn-SearchBot` indexed on canonical public pages while disallowing `/covers/`, disallow faceted catalog & compendium query permutations (`/*?*bookshelf=*`, `/*?*topic=*`, `/*?*author=*`, `/*?*collection=*`, `/*?*tab=*`, `/*?*book=*`, etc.), private/personal SPA views (`/bookshelf`, `/favorites`, `/notebook`, `/bookmarks`), `/api/*`, `/auth/*`, and `/account`, and explicitly disallow `/` for every agent in `DISALLOWED_SCRAPER_BOT_USER_AGENTS` (`25` entries).
 * @rationale Blocking combinatorial search query permutations, duplicate share-token `?s=` URLs for general crawlers, `/covers/` crawling for `Amzn-SearchBot`, and bulk AI-training/SEO scrapers sourced from a single `DISALLOWED_SCRAPER_BOT_USER_AGENTS` registry shields serverless functions, Supabase PostgreSQL, and Cloudflare R2 egress without harming organic Search discoverability.
 * @adr ADR-016, ADR-080, ADR-086, ADR-090, ADR-091, ADR-092, ADR-093
 */

import type { MetadataRoute } from 'next';
import { SITE_CONFIG } from '@/config/site-config';
import { DISALLOWED_SCRAPER_BOT_USER_AGENTS } from '@/lib/api-utils';

const SHARED_PUBLIC_ALLOW_PATHS = [
  '/',
  '/about',
  '/contact',
  '/llms.txt',
  '/privacy',
  '/terms',
  '/copyright',
  '/genres/',
  '/collections/',
  '/authors/',
  '/eras/',
  '/popular',
  '/languages/',
  '/compendium',
  '/read/',
  '/u/',
  '/covers/',
  '/og/site.png',
] as const;

const SHARED_CRAWLER_DISALLOW_PATHS = [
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
  '/*?*author=*',
  '/*?*collection=*',
  '/*?*tab=*',
  '/*?*book=*',
  '/*?*country=*',
  '/*?*s=*',
  '/bookshelf',
  '/favorites',
  '/notebook',
  '/bookmarks',
  '/api/*',
  '/auth/*',
  '/account',
  '/og/books/',
] as const;

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: [...SHARED_PUBLIC_ALLOW_PATHS],
        disallow: [...SHARED_CRAWLER_DISALLOW_PATHS],
      },
      {
        // Permit explicit social preview unfurlers to rasterize book OpenGraph cards without
        // letting general search indexers trigger Satori PNG renders across indexed volumes.
        userAgent: [
          'Twitterbot',
          'facebookexternalhit',
          'LinkedInBot',
          'Discordbot',
          'Slackbot',
          'WhatsApp',
          'TelegramBot',
          'Applebot',
        ],
        allow: ['/', '/og/books/', '/og/site.png', '/covers/'],
        disallow: ['/api/', '/auth/', '/account'],
      },
      {
        // Keep Amzn-SearchBot (Amazon Alexa/Rufus search) indexed on canonical public pages
        // while disallowing /covers/ to shield R2 cover proxy bandwidth and Fluid Compute.
        userAgent: 'Amzn-SearchBot',
        allow: SHARED_PUBLIC_ALLOW_PATHS.filter((path) => path !== '/covers/'),
        disallow: [...SHARED_CRAWLER_DISALLOW_PATHS, '/covers/'],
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

