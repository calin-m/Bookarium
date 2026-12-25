'use client';

/**
 * @module src/hooks/usePublicScholarProfile
 * @scope Client data loader, own-profile local store fast-path, Edge-CDN-first public shelf hydration (`fetchCatalogBooksByIdsEdgeFirst`), anti-enumeration collapsing, and coalesced fellowship synchronization (`useFellowshipStore.fetchFellowshipData`) for `/u/[username]`.
 * @invariant Collapse private or nonexistent profiles into identical unauthenticated notice states via `isValidScholarHandle` and `fetchPublicProfileRowByUsername` (`is_public = true`), gate habit stats and shelves strictly on granular visibility flags (`resolveShelfVisibilityFlags`, `isPublicShelfEligible`), trigger coalesced `fetchFellowshipData` refresh when an authenticated visitor views another scholar's sanctuary online, hydrate shelves via 7-day Edge-cached `fetchCatalogBooksByIdsEdgeFirst` with own-profile local store bypass, and cap pinned accolades at `MAX_PUBLIC_PINNED_BOOKPLATES`.
 * @rationale Extracting stateful sanctuary hydration and fellowship invite actions out of `src/app/(app)/u/[username]/page.tsx` keeps the page component focused purely on accessible rendering while enforcing ADR-033 privacy parity.
 * @adr ADR-033, ADR-080, ADR-086
 */

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fetchCatalogBooksByIdsEdgeFirst } from '@/lib/catalog/supabase-provider';
import { isPlaceholderAuthor, isPlaceholderTitle } from '@/lib/book-metadata';
import {
  MAX_PUBLIC_PINNED_BOOKPLATES,
  PUBLIC_PROFILE_FULL_COLUMNS,
  fetchPublicProfileRowByUsername,
  fetchPublicReadingHabitsRow,
  isPublicShelfEligible,
  isValidScholarHandle,
  normalizeScholarHandle,
  resolveShelfVisibilityFlags,
} from '@/lib/public-profile-queries';
import {
  calculateCompletedBooksCount,
  resolvePublicReadingHabits,
  type HabitTelemetryRow,
} from '@/lib/reading-analytics';
import { ACCOLADES_CATALOG } from '@/config/accolades-config';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAccoladesStore } from '@/stores/useAccoladesStore';
import { useHabitsStore } from '@/stores/useHabitsStore';
import { useFellowshipStore } from '@/stores/useFellowshipStore';
import type { CatalogBook } from '@/types/book.types';
import type {
  PublicBookshelfItem,
  PublicBookshelfWithItems,
  PublicReadingHabits,
  PublicScholarProfile,
} from '@/components/profile/PublicProfileView';
import type { PinnedBookplateItem } from '@/components/profile/PinnedAccoladesShelf';

function toPinnedBookplateItem(
  accId: string,
  unlockedAt?: string,
  isUnlocked = true
): PinnedBookplateItem | null {
  const def = ACCOLADES_CATALOG.find((d) => d.id === accId);
  if (!def) return null;
  return {
    definition: def,
    progress: {
      id: def.id,
      isUnlocked,
      unlockedAt,
      isPinned: true,
      current: def.target,
      target: def.target,
      percent: 100,
    },
  };
}

function normalizeItemAuthors(raw: unknown): string[] {
  return Array.isArray(raw)
    ? raw
        .map((a: unknown) =>
          typeof a === 'string' ? a : (a as { name?: string })?.name || ''
        )
        .filter(Boolean)
    : [];
}

/**
 * Client-side hook hydrating an opt-in Public Scholar Sanctuary (`/u/[username]`)
 * with anti-enumeration normalization, own-profile local store fallbacks, Edge-CDN-first
 * bookshelf metadata hydration, pinned bookplates, and reactive habit stats.
 */
export function usePublicScholarProfile(rawUsername: string | string[] | undefined) {
  const usernameParam =
    typeof rawUsername === 'string'
      ? rawUsername
      : Array.isArray(rawUsername)
        ? rawUsername[0] ?? ''
        : '';
  const normalizedUsername = normalizeScholarHandle(usernameParam);

  const [isLoading, setIsLoading] = useState(true);
  const [profile, setProfile] = useState<PublicScholarProfile | null>(null);
  const [pinnedAccolades, setPinnedAccolades] = useState<PinnedBookplateItem[]>([]);
  const [habits, setHabits] = useState<PublicReadingHabits | null>(null);
  const [habitRowState, setHabitRowState] = useState<HabitTelemetryRow | null>(null);
  const [bookshelves, setBookshelves] = useState<PublicBookshelfWithItems[]>([]);

  const authUserId = useAuthStore((s) => s.user?.id);
  const bookStatuses = useBookshelfStore((s) => s.bookStatuses);
  const readingProgress = useReaderStore((s) => s.readingProgress);
  const localActiveDates = useHabitsStore((s) => s.activeDates);
  const localAnnualGoal = useHabitsStore((s) => s.annualGoal);

  useEffect(() => {
    let isCancelled = false;

    async function loadScholarProfile() {
      if (!isValidScholarHandle(normalizedUsername)) {
        setProfile(null);
        setIsLoading(false);
        if (typeof document !== 'undefined') {
          document.title = 'Scholar Sanctuary Not Found • Bookarium';
        }
        return;
      }

      setIsLoading(true);
      try {
        const supabase = createClient();

        const { data: matchedProfileRow } = await fetchPublicProfileRowByUsername<PublicScholarProfile>(
          supabase,
          normalizedUsername,
          {
            selectColumns: PUBLIC_PROFILE_FULL_COLUMNS,
            fallbackOnAnyRpcError: true,
          }
        );

        let resolvedProfile: PublicScholarProfile | null = matchedProfileRow;

        // Offline / Session fallback: Check if logged-in user matches this profile
        if (!resolvedProfile) {
          const authProfile = useAuthStore.getState().profile;
          if (
            authProfile &&
            authProfile.username?.toLowerCase() === normalizedUsername &&
            authProfile.is_public
          ) {
            resolvedProfile = {
              id: authProfile.id,
              display_name: authProfile.display_name,
              username: authProfile.username,
              bio: authProfile.bio,
              bio_book_id: authProfile.bio_book_id ?? null,
              bio_book_title: authProfile.bio_book_title ?? null,
              bio_book_author: authProfile.bio_book_author ?? null,
              is_public: authProfile.is_public,
              show_streak: authProfile.show_streak,
              show_challenge: authProfile.show_challenge,
              show_bookshelves: authProfile.show_bookshelves,
              show_saved_books: authProfile.show_saved_books ?? authProfile.show_bookshelves ?? true,
              show_custom_shelves:
                authProfile.show_custom_shelves ?? authProfile.show_bookshelves ?? true,
              created_at: authProfile.created_at,
            };
          }
        }

        if (isCancelled) return;

        if (!resolvedProfile || !resolvedProfile.is_public) {
          setProfile(null);
          setIsLoading(false);
          if (typeof document !== 'undefined') {
            document.title = 'Scholar Sanctuary Not Found • Bookarium';
          }
          return;
        }

        setProfile(resolvedProfile);

        // Update document title dynamically
        const titleName = resolvedProfile.display_name || `@${resolvedProfile.username}`;
        if (typeof document !== 'undefined') {
          document.title = `${titleName} (@${resolvedProfile.username}) • Bookarium Scholar`;
        }

        const authUser = useAuthStore.getState().user;
        const isOwnProfile = authUser?.id === resolvedProfile.id;
        const shelfFlags = resolveShelfVisibilityFlags(resolvedProfile);
        const shouldFetchHabits = Boolean(
          resolvedProfile.show_streak || resolvedProfile.show_challenge
        );
        const shouldFetchShelves = Boolean(
          shelfFlags.showSavedBooks || shelfFlags.showCustomShelves
        );

        if (isOwnProfile) {
          if (shouldFetchHabits || shouldFetchShelves) {
            useBookshelfStore
              .getState()
              .syncWithCloud(authUser.id, { minSyncIntervalMs: 15_000 })
              .catch(() => {});
          }
          if (shouldFetchHabits) {
            useReaderStore
              .getState()
              .syncWithCloud(authUser.id, { minSyncIntervalMs: 15_000 })
              .catch(() => {});
          }
        } else if (
          authUser?.id &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          useFellowshipStore
            .getState()
            .fetchFellowshipData(authUser.id, { minSyncIntervalMs: 15_000 })
            .catch(() => {});
        }

        // Concurrently fetch pinned accolades (bounded to max 3), reading habits, and public bookshelves
        const accoladesQuery = supabase
          .from('user_accolades')
          .select('accolade_id, unlocked_at, is_pinned')
          .eq('user_id', resolvedProfile.id)
          .eq('is_pinned', true);
        const boundedAccoladesPromise =
          accoladesQuery && typeof (accoladesQuery as { limit?: unknown }).limit === 'function'
            ? (accoladesQuery as { limit: (n: number) => typeof accoladesQuery }).limit(
                MAX_PUBLIC_PINNED_BOOKPLATES
              )
            : accoladesQuery;

        const [accoladesRes, typedHabitRow, shelvesRes] = await Promise.all([
          boundedAccoladesPromise,
          shouldFetchHabits
            ? fetchPublicReadingHabitsRow(supabase, resolvedProfile.id)
            : Promise.resolve(null),
          shouldFetchShelves
            ? supabase
                .from('bookshelves')
                .select('id, name, is_default, is_public')
                .eq('user_id', resolvedProfile.id)
                .order('created_at', { ascending: true })
            : Promise.resolve({ data: null }),
        ]);

        const accoladesData = accoladesRes?.data;
        if (!isCancelled && accoladesData && accoladesData.length > 0) {
          const pinned = accoladesData
            .map((row) => toPinnedBookplateItem(row.accolade_id, row.unlocked_at))
            .filter((item): item is PinnedBookplateItem => item !== null);
          setPinnedAccolades(pinned.slice(0, MAX_PUBLIC_PINNED_BOOKPLATES));
        } else if (!isCancelled && isOwnProfile) {
          // Local offline fallback for authenticated user's own pinned accolades
          const localAccolades = useAccoladesStore.getState();
          const pinned = localAccolades.pinnedAccoladeIds
            .map((accId) => {
              const unlocked = localAccolades.unlockedAccolades[accId];
              return toPinnedBookplateItem(accId, unlocked?.unlockedAt, Boolean(unlocked));
            })
            .filter((item): item is PinnedBookplateItem => item !== null);
          setPinnedAccolades(pinned.slice(0, MAX_PUBLIC_PINNED_BOOKPLATES));
        }

        // Process reading habits if enabled by privacy settings
        if (shouldFetchHabits && !isCancelled) {
          const localCompleted = isOwnProfile
            ? calculateCompletedBooksCount(
                useBookshelfStore.getState().bookStatuses,
                useReaderStore.getState().readingProgress
              )
            : undefined;
          const localHabits = useHabitsStore.getState();

          setHabitRowState(typedHabitRow);
          setHabits(
            resolvePublicReadingHabits(
              typedHabitRow,
              isOwnProfile
                ? {
                    activeDates: localHabits.activeDates,
                    annualGoal: localHabits.annualGoal,
                    localCompletedBooksCount: localCompleted,
                  }
                : undefined
            )
          );
        }

        // Process public bookshelves if enabled
        if (shouldFetchShelves) {
          const shelvesData = shelvesRes?.data;
          let parsedShelves: PublicBookshelfWithItems[] = [];

          if (shelvesData && shelvesData.length > 0) {
            const eligibleShelves = shelvesData.filter((s) =>
              isPublicShelfEligible(s, shelfFlags)
            );

            if (eligibleShelves.length > 0) {
              const shelfIds = eligibleShelves.map((s) => s.id);
              const PAGE_SIZE = 1000;
              const MAX_ROWS = 2000;
              const rawItems: Array<{
                bookshelf_id: string;
                book_id: number;
                book_title?: string | null;
                book_authors?: unknown;
              }> = [];
              for (let offset = 0; offset < MAX_ROWS; offset += PAGE_SIZE) {
                const baseQuery = supabase
                  .from('bookshelf_items')
                  .select('bookshelf_id, book_id')
                  .in('bookshelf_id', shelfIds);
                const isPaginated =
                  typeof (baseQuery as { range?: unknown }).range === 'function';
                const res = isPaginated
                  ? await (
                      baseQuery as unknown as {
                        range: (
                          from: number,
                          to: number
                        ) => PromiseLike<{ data?: unknown; error?: unknown }>;
                      }
                    ).range(offset, offset + PAGE_SIZE - 1)
                  : await baseQuery;
                const page = Array.isArray(res?.data)
                  ? (res.data as typeof rawItems)
                  : [];
                rawItems.push(...page);
                if (res?.error || !isPaginated || page.length < PAGE_SIZE) break;
              }
              const idsNeedingHydration = rawItems
                .filter((item) => !item.book_title?.trim())
                .map((item) => item.book_id);
              const localBookMap = new Map<number, CatalogBook>();
              if (isOwnProfile && idsNeedingHydration.length > 0) {
                const localStore = useBookshelfStore.getState();
                for (const b of [
                  ...localStore.recentBooks,
                  ...localStore.favoriteBooks,
                  ...localStore.savedBooks,
                ]) {
                  if (
                    b &&
                    !isPlaceholderTitle(b.title) &&
                    b.authors?.some((a) => a.name && !isPlaceholderAuthor(a.name))
                  ) {
                    localBookMap.set(b.id, b);
                  }
                }
              }
              const catalogBooksMap =
                idsNeedingHydration.length > 0
                  ? await fetchCatalogBooksByIdsEdgeFirst(supabase, idsNeedingHydration, {
                      localBookMap: localBookMap.size > 0 ? localBookMap : undefined,
                    })
                  : new Map();

              const itemsMap: Record<string, PublicBookshelfItem[]> = {};
              rawItems.forEach((item) => {
                if (!itemsMap[item.bookshelf_id]) itemsMap[item.bookshelf_id] = [];
                const catalogBook = catalogBooksMap.get(item.book_id);
                const resolvedTitle =
                  catalogBook?.title?.trim() ||
                  item.book_title?.trim() ||
                  `Volume #${item.book_id}`;
                const resolvedAuthors = catalogBook
                  ? catalogBook.authors.map((a: { name: string }) => a.name).filter(Boolean)
                  : normalizeItemAuthors(item.book_authors);
                itemsMap[item.bookshelf_id].push({
                  book_id: item.book_id,
                  book_title: resolvedTitle,
                  book_authors: resolvedAuthors,
                });
              });

              parsedShelves = eligibleShelves.map((s) => ({
                id: s.id,
                name: s.name,
                items: itemsMap[s.id] || [],
              }));
            }
          }

          // Fallback if viewing own profile and remote shelves are empty or still syncing
          if (parsedShelves.length === 0 && isOwnProfile) {
            const localStore = useBookshelfStore.getState();
            const filteredLocalShelves = localStore.cloudBookshelves.filter((s) =>
              isPublicShelfEligible(s, shelfFlags)
            );

            if (filteredLocalShelves.length > 0) {
              const localBookById = new Map<number, { title: string; authors: string[] }>();
              for (const b of [
                ...localStore.recentBooks,
                ...localStore.favoriteBooks,
                ...localStore.savedBooks,
              ]) {
                localBookById.set(b.id, {
                  title: b.title,
                  authors: b.authors.map((a) => a.name).filter(Boolean),
                });
              }

              parsedShelves = filteredLocalShelves.map((s) => ({
                id: s.id,
                name: s.name,
                items: localStore.cloudBookshelfItems
                  .filter((item) => item.bookshelf_id === s.id)
                  .map((item) => {
                    const localBook = localBookById.get(item.book_id);
                    const legacyItem = item as unknown as {
                      book_title?: string;
                      book_authors?: unknown;
                    };
                    return {
                      book_id: item.book_id,
                      book_title:
                        localBook?.title ||
                        legacyItem.book_title?.trim() ||
                        `Volume #${item.book_id}`,
                      book_authors:
                        localBook?.authors || normalizeItemAuthors(legacyItem.book_authors),
                    };
                  }),
              }));
            } else if (shelfFlags.showSavedBooks && localStore.savedBooks.length > 0) {
              parsedShelves = [
                {
                  id: 'general-default',
                  name: 'General',
                  items: localStore.savedBooks.map((b) => ({
                    book_id: b.id,
                    book_title: b.title,
                    book_authors: b.authors.map((a) => a.name).filter(Boolean),
                  })),
                },
              ];
            }
          }

          if (!isCancelled) {
            setBookshelves(parsedShelves);
          }
        }
      } catch {
        if (!isCancelled) {
          setProfile(null);
          if (typeof document !== 'undefined') {
            document.title = 'Scholar Sanctuary Not Found • Bookarium';
          }
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadScholarProfile();

    return () => {
      isCancelled = true;
    };
  }, [normalizedUsername]);

  const effectiveHabits = useMemo<PublicReadingHabits | null>(() => {
    if (!profile || (!profile.show_streak && !profile.show_challenge)) {
      return habits;
    }
    if (authUserId && authUserId === profile.id) {
      const localCompleted = calculateCompletedBooksCount(bookStatuses, readingProgress);
      return (
        resolvePublicReadingHabits(habitRowState, {
          activeDates: localActiveDates,
          annualGoal: localAnnualGoal,
          localCompletedBooksCount: localCompleted,
        }) ?? habits
      );
    }
    return habits;
  }, [
    profile,
    habits,
    authUserId,
    habitRowState,
    bookStatuses,
    readingProgress,
    localActiveDates,
    localAnnualGoal,
  ]);

  return {
    isLoading,
    profile,
    pinnedAccolades,
    effectiveHabits,
    bookshelves,
  };
}
