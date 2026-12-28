import type { Metadata } from 'next';

/**
 * @module src/app/(public)/privacy/layout
 * @scope Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Privacy Architecture manifesto.
 */
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const PRIVACY_TITLE = 'Privacy & Data Architecture';
const PRIVACY_DESCRIPTION =
  'Bookarium is engineered with an uncompromising commitment to digital sovereignty: zero tracking cookies, zero marketing networks, and zero monetization of your reading habits.';
const PRIVACY_OG_DESCRIPTION =
  'Zero tracking cookies, zero advertising networks, and 100% digital sovereignty under EU ePrivacy and GDPR.';

export const metadata: Metadata = {
  title: PRIVACY_TITLE,
  description: PRIVACY_DESCRIPTION,
  alternates: {
    canonical: '/privacy',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${PRIVACY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: PRIVACY_OG_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}/privacy`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${PRIVACY_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${PRIVACY_TITLE} | ${SITE_CONFIG.NAME}`,
    description: PRIVACY_OG_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function PrivacyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

