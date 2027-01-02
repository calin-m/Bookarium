'use client';

/**
 * @module src/app/(app)/u/[username]/page
 * @scope Client UI sanctuary page composing `usePublicScholarProfile` to render opt-in public Scholar Sanctuaries (`is_public = true`), non-PII shelves, pinned accolades, and reading habit summaries.
 * @invariant Delegate handle validation, anti-enumeration lookups, shelf visibility checks, Edge-CDN-first hydration, and fellowship invitations cleanly to `usePublicScholarProfile`, and gate `<PublicProfileView />` vs. `<PrivateProfileNotice />` strictly on `Boolean(profile && profile.is_public)` so private, invalid, and nonexistent handles collapse onto an identical zero-PII fallback UI (`Scholar Sanctuary Not Found`).
 * @rationale Keeping `u/[username]/page.tsx` a pure presentation shell over `usePublicScholarProfile` enforces ADR-033 anti-enumeration uniformly across SSR and client navigation without duplicating Supabase query logic.
 * @adr ADR-033, ADR-055, ADR-086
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
import { Skeleton } from '@/components/ui/Skeleton';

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

      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-7xl mx-auto py-8 px-4 sm:px-6 lg:px-8 focus:outline-hidden"
      >
        {isLoading ? (
          <div
            role="status"
            aria-label="Loading scholar sanctuary"
            data-testid="public-profile-skeleton"
            className="max-w-7xl mx-auto py-6 sm:py-8 space-y-8"
          >
            <span className="sr-only">Illuminating public scholar sanctuary...</span>
            {/* Scholar Identity Header Skeleton */}
            <div className="bg-card border border-border rounded-3xl p-5 sm:p-8 shadow-booksaw flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="flex items-center gap-4 sm:gap-6">
                <Skeleton className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl shrink-0" />
                <div className="space-y-2.5">
                  <Skeleton className="h-6 sm:h-7 w-44 sm:w-56" />
                  <Skeleton className="h-4 w-28" />
                  <div className="flex gap-2 pt-1">
                    <Skeleton variant="pill" className="h-5 w-24" />
                    <Skeleton variant="pill" className="h-5 w-32" />
                  </div>
                </div>
              </div>
              <div className="flex gap-2.5">
                <Skeleton className="h-9 w-32" />
                <Skeleton className="h-9 w-28" />
              </div>
            </div>

            {/* Pinned Bookplates Skeleton Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-border bg-card p-5 space-y-4 min-h-[220px]"
                >
                  <Skeleton variant="pill" className="h-5 w-28" />
                  <Skeleton className="w-14 h-14 mx-auto" />
                  <Skeleton className="h-5 w-3/4 mx-auto" />
                  <Skeleton className="h-3.5 w-5/6 mx-auto" />
                </div>
              ))}
            </div>

            {/* Public Bookshelf Skeleton Band */}
            <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 space-y-4">
              <Skeleton className="h-5 w-48" />
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <Skeleton key={idx} className="aspect-[2/3] w-full" />
                ))}
              </div>
            </div>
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
