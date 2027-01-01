import type { Metadata } from 'next';

/**
 * @module src/app/(public)/about/layout
 * @scope Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) reader-oriented About Bookarium page.
 */
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const ABOUT_TITLE = 'About Bookarium';
const ABOUT_DESCRIPTION =
  'Discover Bookarium: a free, keyless, open-source library of 78,000+ classic public domain books across 20 languages, built for comfortable browser and offline reading with regional copyright respect.';
const ABOUT_OG_DESCRIPTION =
  'Read and download 78,000+ legal public domain classics free — zero paywalls, zero ads, and offline-ready reading across 20 languages.';

export const metadata: Metadata = {
  title: ABOUT_TITLE,
  description: ABOUT_DESCRIPTION,
  alternates: {
    canonical: ROUTES.ABOUT,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${ABOUT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: ABOUT_OG_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.ABOUT}`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${ABOUT_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${ABOUT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: ABOUT_OG_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function AboutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
