/**
 * @module src/app/(app)/layout
 * @scope Next.js App Router dynamic root HTML layout for interactive and authenticated routes (`(app)`), hydrating SSR jurisdiction (`resolveCountryFromHeaderAndCookieStore`), theme class (`light`/`dark`/`sepia`), auth hint state (`SUPABASE_AUTH_COOKIE_PATTERN`), per-request CSP nonce (`x-nonce`), JSON-LD structured metadata, and persistent `<AppShellChromeProvider />` wrapping route transitions without client flash.
 * @invariant Read SSR headers/cookies defensively inside `try/catch` (delegating country precedence to `resolveCountryFromHeaderAndCookieStore`, auth cookie checks to `SUPABASE_AUTH_COOKIE_PATTERN`, alongside `CSP_NONCE_HEADER`, `STORAGE_KEYS.THEME`, and `STORAGE_KEYS.AUTH_HINT`) without requiring external secrets during build or offline rendering, bind `HOME_TITLE`/`HOME_DESCRIPTION` and `/og/site.png` (`summary_large_image`), emit `Organization` + `WebSite` + `WebApplication` JSON-LD `@id` links, and forward hydrated props cleanly into `Providers` wrapping `AppShellChromeProvider`.
 * @rationale Computing country, theme class, optimistic auth hints, and per-request CSP nonces on the server eliminates first-paint theme flicker, incorrect guest/jurisdiction states, and strict-CSP third-party script blocking across interactive `(app)` routes while `(public)` discovery hubs and legal documents compile separately as 24h Edge-cached ISR or build-time static HTML.
 * @adr ADR-005, ADR-015, ADR-022, ADR-036, ADR-042, ADR-086, ADR-090, ADR-092
 */

import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Inter, JetBrains_Mono } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { Providers } from '../providers';
import { AppShellChromeProvider } from '@/components/presentation/AppShellChromeProvider';
import { SITE_CONFIG, STORAGE_KEYS, resolveGoogleSiteVerification } from '@/config/site-config';
import { ROUTES } from '@/config/routes';
import { CARD_DIMENSIONS } from '@/lib/share-card-primitives';
import {
  GEO_COOKIE_NAME,
  resolveCountryFromHeaderAndCookieStore,
} from '@/lib/country-resolver';
import { SUPABASE_AUTH_COOKIE_PATTERN } from '@/lib/supabase/client';
import { CSP_NONCE_HEADER, serializeJsonLd } from '@/lib/csp';
import type { AppTheme } from '@/stores/useThemeStore';
import '../globals.css';

export const dynamic = 'force-dynamic';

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
  keywords: [
    'Read Books Online',
    'Free Online Books',
    'Free Classic Books',
    'Public Domain Books',
    'Project Gutenberg',
    'Free Ebooks',
    'EPUB Download',
    'Plain Text Download',
    'Classic Literature',
    'Philosophy',
  ],
  authors: [{ name: `${SITE_CONFIG.NAME} Team` }],
  creator: `${SITE_CONFIG.NAME} Team`,
  publisher: SITE_CONFIG.NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: '/',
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
    statusBarStyle: 'default',
    title: 'Bookarium',
  },
  icons: {
    icon: [
      { url: '/icon.svg?v=4', type: 'image/svg+xml' },
      { url: '/favicon.ico?v=4', sizes: '32x32', type: 'image/x-icon' },
    ],
    apple: '/icons/apple-touch-icon.png?v=4',
  },
};

const rootStructuredData = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      logo: `${SITE_CONFIG.SITE_URL}/icons/apple-touch-icon.png?v=4`,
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
      potentialAction: {
        '@type': 'SearchAction',
        target: {
          '@type': 'EntryPoint',
          urlTemplate: `${SITE_CONFIG.SITE_URL}/?search={search_term_string}`,
        },
        'query-input': 'required name=search_term_string',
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialCountry = 'US';
  let initialTheme: AppTheme = 'light';
  let initialIsAuthenticated = false;
  let cspNonce: string | undefined;

  try {
    const cookieStore = await cookies();
    const headerStore = await headers();
    const rawNonce = headerStore.get(CSP_NONCE_HEADER);
    if (rawNonce && rawNonce.trim()) {
      cspNonce = rawNonce.trim();
    }
    const geoCookieCountry = cookieStore.get(GEO_COOKIE_NAME)?.value;
    initialCountry = resolveCountryFromHeaderAndCookieStore(headerStore, geoCookieCountry);

    const rawTheme = cookieStore.get(STORAGE_KEYS.THEME)?.value;
    if (rawTheme === 'dark' || rawTheme === 'sepia' || rawTheme === 'light') {
      initialTheme = rawTheme;
    }

    const rawAuthHint = cookieStore.get(STORAGE_KEYS.AUTH_HINT)?.value;
    const hasSbCookie = cookieStore
      .getAll()
      .some((c) => SUPABASE_AUTH_COOKIE_PATTERN.test(c.name));
    initialIsAuthenticated =
      rawAuthHint === 'authenticated' || (rawAuthHint !== 'guest' && hasSbCookie);
  } catch {
    // Gracefully fallback to defaults when cookies()/headers() is called outside request scope (e.g. build/test)
  }

  const themeClass = initialTheme === 'dark' ? 'dark' : initialTheme === 'sepia' ? 'sepia' : '';

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${themeClass} ${playfair.variable} ${inter.variable} ${jetbrainsMono.variable}`.trim()}
    >
      <head>
        {process.env.NEXT_PUBLIC_SUPABASE_URL && (
          <>
            <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
          </>
        )}
        <script
          type="application/ld+json"
        >
          {serializeJsonLd(rootStructuredData)}
        </script>
      </head>
      <body
        suppressHydrationWarning
        className="min-h-dvh flex flex-col bg-background text-foreground antialiased font-sans"
      >
        <Providers
          initialCountry={initialCountry}
          initialTheme={initialTheme}
          initialIsAuthenticated={initialIsAuthenticated}
          cspNonce={cspNonce}
        >
          <AppShellChromeProvider>{children}</AppShellChromeProvider>
        </Providers>
      </body>
    </html>
  );
}
