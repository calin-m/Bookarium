'use client';

/**
 * @module src/app/u/[username]/page
 * @scope Client UI sanctuary page composing `usePublicScholarProfile` to render opt-in public Scholar Sanctuaries (`is_public = true`), non-PII shelves, pinned accolades, and reading habit summaries.
 * @invariant Delegate handle validation, anti-enumeration lookups, shelf visibility checks, Edge-CDN-first hydration, and fellowship invitations cleanly to `usePublicScholarProfile`, and gate `<PublicProfileView />` vs. `<PrivateProfileNotice />` strictly on `Boolean(profile && profile.is_public)` so private, invalid, and nonexistent handles collapse onto an identical zero-PII fallback UI (`Scholar Sanctuary Not Found`).
 * @rationale Keeping `u/[username]/page.tsx` a pure presentation shell over `usePublicScholarProfile` enforces ADR-033 anti-enumeration uniformly across SSR and client navigation without duplicating Supabase query logic.
 * @adr ADR-033, ADR-053, ADR-086
 */

import React from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ROUTES } from '@/config/routes';
import { usePublicScholarProfile } from '@/hooks/usePublicScholarProfile';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { BackToTop } from '@/components/ui/BackToTop';
import { PrivateProfileNotice } from '@/components/profile/PrivateProfileNotice';
import { PublicProfileView } from '@/components/profile/PublicProfileView';

export default function PublicScholarProfilePage() {
  const params = useParams();
  const router = useRouter();
  const { isLoading, profile, pinnedAccolades, effectiveHabits, bookshelves } =
    usePublicScholarProfile(params?.username);

  return (
    <div className="min-h-dvh flex flex-col bg-background text-foreground transition-colors duration-theme">
      <Navbar
        isVisible={true}
        onViewChange={(view) => {
          router.push(ROUTES.VIEW(view));
        }}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
        {isLoading ? (
          <div
            role="status"
            aria-label="Loading scholar sanctuary"
            className="max-w-xl mx-auto my-20 p-8 rounded-3xl border border-border bg-card shadow-booksaw text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-full border-2 border-primary border-t-transparent animate-spin mx-auto" />
            <p className="font-serif italic text-sm text-muted-foreground">
              Illuminating public scholar sanctuary...
            </p>
          </div>
        ) : profile && profile.is_public ? (
          <PublicProfileView
            profile={profile}
            pinnedAccolades={pinnedAccolades}
            habits={effectiveHabits}
            bookshelves={bookshelves}
          />
        ) : (
          <PrivateProfileNotice />
        )}
      </main>

      <Footer />
      <BackToTop />
    </div>
  );
}
