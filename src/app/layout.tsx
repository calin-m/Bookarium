/**
 * @module src/app/layout
 * @scope Next.js App Router root HTML layout hydrating SSR jurisdiction, theme class (`light`/`dark`/`sepia`), auth hint state, per-request CSP nonce (`x-nonce`), and JSON-LD structured metadata without client flash.
 * @invariant Read SSR headers/cookies defensively inside `try/catch` (trusted Edge headers `x-vercel-ip-country`/`cf-ipcountry`/`x-bookarium-country` ahead of `GEO_COOKIE_NAME` -> `normalizeCountryCode`, `CSP_NONCE_HEADER`, `STORAGE_KEYS.THEME`, `STORAGE_KEYS.AUTH_HINT` + `sb-*-auth-token` cookie check) without requiring external secrets during build or offline rendering, and forward hydrated props cleanly into `Providers`.
 * @rationale Computing country, theme class, optimistic auth hints, and per-request CSP nonces on the server eliminates first-paint theme flicker, incorrect guest/jurisdiction states, and strict-CSP third-party script blocking during SSR hydration.
 * @adr ADR-005, ADR-022, ADR-036, ADR-042
 */

import type { Metadata, Viewport } from 'next';
import { Playfair_Display, Inter, JetBrains_Mono } from 'next/font/google';
import { cookies, headers } from 'next/headers';
import { Providers } from './providers';
import { SITE_CONFIG, STORAGE_KEYS, resolveGoogleSiteVerification } from '@/config/site-config';
import { GEO_COOKIE_NAME } from '@/proxy';
import { CSP_NONCE_HEADER, serializeJsonLd } from '@/lib/csp';
import { normalizeCountryCode } from '@/lib/copyright-engine';
import type { AppTheme } from '@/stores/useThemeStore';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/next';
import './globals.css';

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
    default: SITE_CONFIG.NAME,
    template: `%s | ${SITE_CONFIG.NAME}`,
  },
  description:
    'Discover, read, and download 78,000+ timeless books legally in the public domain. In-browser focus reader and direct plain-text downloads — free for readers with zero third-party API keys.',
  keywords: [
    'Public Domain Books',
    'Project Gutenberg',
    'Free Ebooks',
    'Plain Text Download',
    'Zero Copyright',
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
    title: SITE_CONFIG.NAME,
    description:
      'Discover, read, and download 78,000+ timeless books legally in the public domain. In-browser focus reader and direct plain-text downloads — free for readers with zero third-party API keys.',
    images: [
      {
        url: '/icons/apple-touch-icon.png?v=4',
        width: 512,
        height: 512,
        alt: 'Bookarium Logo',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: SITE_CONFIG.NAME,
    description:
      'Discover, read, and download 78,000+ timeless books legally in the public domain. In-browser focus reader and direct plain-text downloads — free for readers with zero third-party API keys.',
    images: ['/icons/apple-touch-icon.png?v=4'],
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
      '@type': 'WebSite',
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      description: SITE_CONFIG.DESCRIPTION,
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
      name: SITE_CONFIG.NAME,
      url: SITE_CONFIG.SITE_URL,
      description: SITE_CONFIG.DESCRIPTION,
      applicationCategory: 'BooksApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires JavaScript. Requires HTML5.',
      isAccessibleForFree: true,
      license: 'https://opensource.org/licenses/MIT',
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
    const edgeHeaderCountry =
      headerStore.get('x-vercel-ip-country') ||
      (process.env.VERCEL !== '1' ? headerStore.get('cf-ipcountry') : null) ||
      headerStore.get('x-bookarium-country');
    if (edgeHeaderCountry) {
      initialCountry = normalizeCountryCode(edgeHeaderCountry);
    } else {
      const rawCountry = cookieStore.get(GEO_COOKIE_NAME)?.value;
      if (rawCountry) {
        initialCountry = normalizeCountryCode(rawCountry);
      }
    }

    const rawTheme = cookieStore.get(STORAGE_KEYS.THEME)?.value;
    if (rawTheme === 'dark' || rawTheme === 'sepia' || rawTheme === 'light') {
      initialTheme = rawTheme;
    }

    const rawAuthHint = cookieStore.get(STORAGE_KEYS.AUTH_HINT)?.value;
    const hasSbCookie = cookieStore
      .getAll()
      .some((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name));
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
          {children}
          <Analytics />
          <SpeedInsights />
        </Providers>
      </body>
    </html>
  );
}
