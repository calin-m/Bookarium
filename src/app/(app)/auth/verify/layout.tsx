import type { Metadata } from 'next';

/**
 * @module src/app/(app)/auth/verify/layout
 * @scope Server layout enforcing `robots: { index: false, follow: false }` metadata on the Login-CSRF-safe email verification interstitial (paired with `next.config.ts` `Cache-Control: no-store, max-age=0` & `Referrer-Policy: origin`).
 */

export const metadata: Metadata = {
  title: 'Verify Authentication Link • Bookarium',
  description: 'Confirm your Bookarium email authentication link before completing sign-in or verification.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AuthVerifyLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
