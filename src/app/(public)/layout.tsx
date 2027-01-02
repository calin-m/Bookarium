/**
 * @module src/app/(public)/layout
 * @scope Static/ISR-compatible Next.js App Router root layout serving Bookarium's 13 zero-auth, cookie-free SEO discovery hubs (`/genres*`, `/collections*`, `/authors*`, `/eras*`, `/popular*`, `/languages/*`) and 5 build-time static info/legal documents (`/about`, `/contact`, `/privacy`, `/terms`, `/copyright`).
 * @invariant Never export `dynamic = 'force-dynamic'`, never call `cookies()` or `headers()`, and never mount `<Providers>`, `<AuthModal>`, or Service Worker sync hooks so child discovery hubs compile cleanly to 7d Edge-cached ISR HTML (`revalidate = 604800`) and legal documents compile to static HTML (`revalidate = false`); emit the same fonts, metadata defaults (including `appleWebApp`), deterministic SHA-256-hashed `PUBLIC_PREPAINT_THEME_SCRIPT` (zero FOUC), and `Organization` + `WebSite` + `WebApplication` JSON-LD `@graph` via `serializeJsonLd` alongside `<PublicShellClient />`.
 * @rationale Isolating cookie-free read-only SEO discovery hubs and statutory legal pages from the `(app)` nonce-CSP dynamic root layout unlocks Vercel Edge CDN HTML caching across public traffic without weakening per-request CSP nonces on authenticated or interactive routes.
 * @adr ADR-016, ADR-080, ADR-090, ADR-091, ADR-092
 */

import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Inter, JetBrains_Mono } from 'next/font/google';
import { SITE_CONFIG, resolveGoogleSiteVerification } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import { PUBLIC_PREPAINT_THEME_SCRIPT, serializeJsonLd } from '@/lib/csp';
import { PublicShellClient } from '@/components/layout/PublicShellClient';
import '../globals.css';

const playfair = Playfair_Display({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fcfbf9' },
    { media: '(prefers-color-scheme: dark)', color: '#0e1117' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.SITE_URL),
  title: {
    default: SITE_CONFIG.HOME_TITLE,
    template: `%s | ${SITE_CONFIG.NAME}`,
  },
  description: SITE_CONFIG.HOME_DESCRIPTION,
  authors: [{ name: `${SITE_CONFIG.NAME} Team` }],
  creator: `${SITE_CONFIG.NAME} Team`,
  publisher: SITE_CONFIG.NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  verification: resolveGoogleSiteVerification(),
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: SITE_CONFIG.SITE_URL,
    siteName: SITE_CONFIG.NAME,
    title: SITE_CONFIG.HOME_TITLE,
    description: SITE_CONFIG.HOME_DESCRIPTION,
    images: [
      {
        url: ROUTES.OG_SITE_CARD,
        width: CARD_DIMENSIONS.width,
        height: CARD_DIMENSIONS.height,
        alt: SITE_CONFIG.HOME_TITLE,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_CONFIG.HOME_TITLE,
    description: SITE_CONFIG.HOME_DESCRIPTION,
    images: [ROUTES.OG_SITE_CARD],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: SITE_CONFIG.NAME,
    statusBarStyle: 'default',
  },
  icons: {
    icon: [
      { url: '/icon.svg?v=4', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=4', sizes: '32x32', type: 'image/x-icon' },
    ],
    apple: '/icons/apple-touch-icon.png?v=4',
  },
};

const publicRootStructuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      logo: `${SITE_CONFIG.SITE_URL}/icons/apple-touch-icon.png?v=4`,
      sameAs: [SITE_CONFIG.GITHUB_REPO],
      contactPoint: {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        url: `${SITE_CONFIG.SITE_URL}${ROUTES.CONTACT}`,
      },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_CONFIG.SITE_URL}/#website`,
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      description: SITE_CONFIG.HOME_DESCRIPTION,
      publisher: {
        '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
      },
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_CONFIG.SITE_URL}/#webapp`,
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      description: SITE_CONFIG.HOME_DESCRIPTION,
      applicationCategory: 'BooksApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires JavaScript. Requires HTML5.',
      isAccessibleForFree: true,
      license: 'https://opensource.org/licenses/MIT',
      publisher: {
        '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
      },
    },
  ],
};

export default function PublicRootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${playfair.variable} ${inter.variable} ${jetbrainsMono.variable}`.trim()}
    >
      <head>
        <script>{PUBLIC_PREPAINT_THEME_SCRIPT}</script>
        <script type="application/ld+json">
          {serializeJsonLd(publicRootStructuredData)}
        </script>
      </head>
      <body
        suppressHydrationWarning
        className="min-h-dvh flex flex-col bg-background text-foreground antialiased font-sans"
      >
        {children}
        <PublicShellClient />
      </body>
    </html>
  );
}
