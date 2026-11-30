import type { Metadata } from 'next';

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
