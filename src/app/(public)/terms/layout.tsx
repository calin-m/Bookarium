import type { Metadata } from 'next';

/**
 * @module src/app/(public)/terms/layout
 * @scope Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Terms of Service.
 */
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const TERMS_TITLE = 'Terms of Service';
const TERMS_DESCRIPTION =
  'Terms of Service governing optional Bookarium accounts, public scholar profiles, acceptable use, public domain non-affiliation, and user content ownership.';
const TERMS_OG_DESCRIPTION =
  'Clear, reader-first Terms of Service for Bookarium: free public domain reading, optional accounts, acceptable use, and user content ownership.';

export const metadata: Metadata = {
  title: TERMS_TITLE,
  description: TERMS_DESCRIPTION,
  alternates: {
    canonical: ROUTES.TERMS,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${TERMS_TITLE} | ${SITE_CONFIG.NAME}`,
    description: TERMS_OG_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.TERMS}`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${TERMS_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${TERMS_TITLE} | ${SITE_CONFIG.NAME}`,
    description: TERMS_OG_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function TermsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
