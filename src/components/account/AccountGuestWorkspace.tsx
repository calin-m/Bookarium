'use client';

/**
 * @module src/components/account/AccountGuestWorkspace
 * @scope Unauthenticated Account Hub workspace rendering offline guest preferences/habits tabs, online device-local offline storage limits (`OfflineStorageLimitCard`), sign-in prompts, and Rule-9 local browser erasure controls (`clear-guest-local-data`).
 * @invariant Display the guest offline preferences and habits workspace (`guest-offline-workspace`) strictly when `isOffline` is true, expose `<OfflineStorageLimitCard />` to online guests (`!isOffline`) above `guest-local-data-card`, disable sign-in CTA when offline, and require two-step `ConfirmActionModal` confirmation (guarded by `isClearingGuestData`) before invoking `onClearGuestDeviceData()` to wipe all local stores, IndexedDB books/covers, and client quote/passage caches.
 * @rationale Keeping full local data erasure accessible to signed-out guest readers honors GDPR privacy-by-design (`Rule 9`) without requiring an online session.
 * @adr ADR-069, ADR-072, ADR-086
 */

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Sliders, Trash2, Trophy, User as UserIcon } from 'lucide-react';
import type { AppTheme } from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useOfflineBooks } from '@/hooks/useOfflineBooks';
import type { AccoladeCategory } from '@/types/accolades.types';
import { ROUTES } from '@/config/routes';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { AccountHabitsCard } from '@/components/account/AccountHabitsCard';
import { AccountAccoladesCard } from '@/components/account/AccountAccoladesCard';
import { ConnectedAccountPreferencesSection } from '@/components/account/ConnectedAccountPreferencesSection';
import { OfflineStorageLimitCard } from '@/components/account/OfflineStorageLimitCard';

export interface AccountGuestWorkspaceProps {
  isOffline: boolean;
  guestOfflineTab: 'preferences' | 'habits';
  onSelectGuestOfflineTab: (tab: 'preferences' | 'habits') => void;
  completedBooksCount: number;
  accoladeCategory: AccoladeCategory;
  onAccoladeCategoryChange: (category: AccoladeCategory) => void;
  onThemeChange: (newTheme: AppTheme) => void;
  onOpenAuthModal: (mode: 'sign_in' | 'sign_up') => void;
  onClearGuestDeviceData: () => Promise<void>;
}

/**
 * Unauthenticated Account Hub view rendering the offline guest Preferences/Habits
 * workspace ahead of the sign-in CTA and local browser device-wipe controls.
 */
export const AccountGuestWorkspace: React.FC<AccountGuestWorkspaceProps> = ({
  isOffline,
  guestOfflineTab,
  onSelectGuestOfflineTab,
  completedBooksCount,
  accoladeCategory,
  onAccoladeCategoryChange,
  onThemeChange,
  onOpenAuthModal,
  onClearGuestDeviceData,
}) => {
  const [isGuestClearModalOpen, setIsGuestClearModalOpen] = useState(false);
  const [isClearingGuestData, setIsClearingGuestData] = useState(false);
  const [guestDataClearedNotice, setGuestDataClearedNotice] = useState(false);
  const offlineStorageLimitMb = usePreferencesStore((s) => s.offlineStorageLimitMb);
  const setOfflineStorageLimitMb = usePreferencesStore((s) => s.setOfflineStorageLimitMb);
  const { offlineBookIds, offlineBooksBytes, storageQuota, requestPersistentStorage } =
    useOfflineBooks();

  return (
    <div className="space-y-6">
      {isOffline && (
        <div data-testid="guest-offline-workspace" className="space-y-5">
          <EditorialUnderlineTabs<'preferences' | 'habits'>
            variant="recessed-capsule"
            compactLayout="inline"
            ariaLabel="Offline guest workspace sections"
            trackClassName="max-w-md mx-auto"
            capsuleTestId="guest-offline-tab-active-capsule"
            activeTab={guestOfflineTab}
            onSelectTab={onSelectGuestOfflineTab}
            tabs={[
              {
                id: 'preferences',
                label: 'Preferences',
                icon: (
                  <Sliders
                    className={`w-3.5 h-3.5 shrink-0 ${
                      guestOfflineTab === 'preferences'
                        ? 'text-primary'
                        : 'text-muted-foreground'
                    }`}
                  />
                ),
              },
              {
                id: 'habits',
                label: 'Local Habits & Accolades',
                mobileLabel: 'Local Habits',
                icon: (
                  <Trophy
                    className={`w-3.5 h-3.5 shrink-0 ${
                      guestOfflineTab === 'habits'
                        ? 'text-primary'
                        : 'text-muted-foreground'
                    }`}
                  />
                ),
              },
            ]}
          />

          {guestOfflineTab === 'preferences' ? (
            <ConnectedAccountPreferencesSection onThemeChange={onThemeChange} />
          ) : (
            <div className="space-y-6">
              <AccountHabitsCard completedBooksCount={completedBooksCount} />
              <AccountAccoladesCard
                activeCategory={accoladeCategory}
                onCategoryChange={onAccoladeCategoryChange}
              />
            </div>
          )}
        </div>
      )}

      <div
        data-testid="guest-signin-card"
        className="max-w-xl mx-auto bg-card border border-border rounded-3xl p-8 sm:p-12 text-center space-y-4 shadow-xs"
      >
        <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-border text-primary flex items-center justify-center mx-auto shadow-inner">
          <UserIcon className="w-7 h-7" />
        </div>
        <div className="space-y-1">
          <h1 className="text-2xl font-serif font-bold">Guest Reader</h1>
          <p className="text-xs text-muted-foreground font-sans max-w-sm mx-auto">
            Sign in or create an account to customize your profile, sync bookshelves to the cloud, and save your reading preferences across devices.
          </p>
        </div>
        <div className="flex items-center justify-center gap-3 pt-2">
          <Button
            variant="primary"
            size="md"
            disabled={isOffline}
            onClick={() => onOpenAuthModal('sign_in')}
            className="font-mono text-xs uppercase"
          >
            Sign In / Sign Up
          </Button>
          <Link href={ROUTES.HOME} prefetch={false}>
            <Button variant="outline" size="md" className="font-mono text-xs uppercase">
              Browse Catalog
            </Button>
          </Link>
        </div>
      </div>

      {!isOffline && (
        <OfflineStorageLimitCard
          className="max-w-xl mx-auto bg-card border border-border rounded-3xl p-6 sm:p-8 shadow-xs space-y-4"
          offlineStorageLimitMb={offlineStorageLimitMb}
          onOfflineStorageLimitChange={(limit) => {
            setOfflineStorageLimitMb(limit);
            void requestPersistentStorage();
          }}
          offlineUsageBytes={offlineBooksBytes}
          offlineBookCount={offlineBookIds.length}
          browserUsageBytes={storageQuota?.usageBytes ?? null}
          isStoragePersisted={storageQuota?.isPersisted ?? null}
          onRequestPersistentStorage={requestPersistentStorage}
        />
      )}

      <div
        data-testid="guest-local-data-card"
        className="max-w-xl mx-auto bg-card border border-border rounded-3xl p-6 sm:p-8 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-serif font-bold text-foreground">
              Local Device Data &amp; Privacy
            </h3>
            <p className="text-xs text-muted-foreground font-sans leading-relaxed">
              Guest bookshelves, favorites, bookmarks, notes, habits, accolades, offline books, and reading settings are stored strictly in this browser.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="guest-clear-local-data-btn"
            disabled={isClearingGuestData}
            onClick={() => {
              setGuestDataClearedNotice(false);
              setIsGuestClearModalOpen(true);
            }}
            className="shrink-0 border-destructive/40 text-destructive hover:bg-destructive/10 font-mono text-xs uppercase gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All Local Data</span>
          </Button>
        </div>
        {guestDataClearedNotice && (
          <p
            data-testid="guest-local-data-cleared-notice"
            role="status"
            className="text-xs font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 pt-1 border-t border-border"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              All local guest data, offline books, and device caches on this browser have been erased.
            </span>
          </p>
        )}
      </div>

      <ConfirmActionModal
        isOpen={isGuestClearModalOpen}
        onClose={() => {
          if (!isClearingGuestData) {
            setIsGuestClearModalOpen(false);
          }
        }}
        onConfirm={() => {
          if (isClearingGuestData) return;
          setIsClearingGuestData(true);
          void onClearGuestDeviceData()
            .then(() => {
              setGuestDataClearedNotice(true);
            })
            .finally(() => {
              setIsClearingGuestData(false);
              setIsGuestClearModalOpen(false);
            });
        }}
        title="Clear All Local Data"
        heading="Erase all local guest data on this device?"
        description="This permanently clears your local bookshelves, favorites, reading progress, bookmarks, highlights, notes, habits, accolades, downloaded offline books & covers, cached quote pools, and reading preferences on this browser."
        confirmLabel={isClearingGuestData ? 'Clearing...' : 'Erase Local Data'}
        icon={<Trash2 className="w-5 h-5" />}
        modalTestId="guest-clear-local-data-modal"
        dialogTestId="guest-clear-local-data-dialog"
        cancelTestId="cancel-guest-clear-local-data-btn"
        confirmTestId="confirm-guest-clear-local-data-btn"
      />
    </div>
  );
};
