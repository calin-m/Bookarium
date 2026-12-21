import type { Metadata } from 'next';
import { SITE_CONFIG } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';

const COPYRIGHT_TITLE = 'Copyright & Public Domain Governance';
const COPYRIGHT_DESCRIPTION =
  'Multi-jurisdictional public domain clearance (US 1930, Life+70, Life+80, Life+100), RFC 7725 HTTP 451 enforcement, and Project Gutenberg Robot Access compliance.';

export const metadata: Metadata = {
  title: COPYRIGHT_TITLE,
  description: COPYRIGHT_DESCRIPTION,
  alternates: {
    canonical: '/copyright',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    siteName: SITE_CONFIG.NAME,
    title: `${COPYRIGHT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: COPYRIGHT_DESCRIPTION,
    url: `${SITE_CONFIG.SITE_URL}/copyright`,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: `${COPYRIGHT_TITLE} | ${SITE_CONFIG.NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: `${COPYRIGHT_TITLE} | ${SITE_CONFIG.NAME}`,
    description: COPYRIGHT_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
};

export default function CopyrightLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
