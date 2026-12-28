import type { Metadata } from 'next';

/**
 * @module src/app/(app)/account/layout
 * @scope Server layout defining canonical metadata and robots noindex directives for the Scholar Account Hub.
 */

export const metadata: Metadata = {
  title: 'Account Settings & Preferences',
  description: 'Manage reading themes, navigation preferences, and cloud bookshelf synchronization.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}

