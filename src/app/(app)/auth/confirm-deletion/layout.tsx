import type { Metadata } from 'next';

/**
 * @module src/app/(app)/auth/confirm-deletion/layout
 * @scope Server layout enforcing `robots: { index: false, follow: false }` metadata on the account deletion confirmation route.
 */

export const metadata: Metadata = {
  title: 'Confirm Account Deletion',
  description: 'Confirm permanent account and cloud data deletion on Bookarium.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function ConfirmDeletionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
