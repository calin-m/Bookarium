import type { Metadata } from 'next';

/**
 * @module src/app/(public)/contact/layout
 * @scope Server layout defining `SITE_CONFIG.SITE_URL` canonical SEO, OpenGraph, and `/og/site.png` `summary_large_image` Twitter metadata for the build-time static (`revalidate = false`) Contact & Inquiries page.
 */
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const CONTACT_TITLE = 'Contact & Inquiries';
const CONTACT_DESCRIPTION =
  'Reach Bookarium for reader questions, feedback, confidential copyright and legal notices, bug reports, or private security vulnerability disclosures.';
const CONTACT_OG_DESCRIPTION =
  'Official contact channels for Bookarium reader inquiries, copyright notices, bug reports, and responsible security disclosure.';

export const metadata: Metadata = {
  title: CONTACT_TITLE,
  description: CONTACT_DESCRIPTION,
  alternates: {
    canonical: ROUTES.CONTACT,
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${CONTACT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: CONTACT_OG_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}${ROUTES.CONTACT}`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${CONTACT_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${CONTACT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: CONTACT_OG_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function ContactLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
