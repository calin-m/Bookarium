import type { Metadata } from 'next';

/**
 * @module src/app/(app)/compendium/layout
 * @scope Server layout defining canonical `/compendium` SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the Literary Compendium Reference Atlas.
 */
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const COMPENDIUM_TITLE = 'Literary Compendium & Author Atlas';
const COMPENDIUM_DESCRIPTION =
  'Explore classic public-domain authors, reading lists, categories, genres, languages, historical eras, contemporaries, translations, public-domain status, and scholarly citations.';

export const metadata: Metadata = {
  title: COMPENDIUM_TITLE,
  description: COMPENDIUM_DESCRIPTION,
  alternates: {
    canonical: ROUTES.COMPENDIUM,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${COMPENDIUM_TITLE} | ${SITE_CONFIG.NAME}`,
    description: COMPENDIUM_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.COMPENDIUM}`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${COMPENDIUM_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${COMPENDIUM_TITLE} | ${SITE_CONFIG.NAME}`,
    description: COMPENDIUM_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function CompendiumLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
