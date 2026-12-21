'use client';

import React, { useState, useMemo, useEffect, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  User as UserIcon,
  Trophy,
  Sliders,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/stores/useAuthStore';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { useHydratedBookshelf } from '@/stores/useBookshelfStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useThemeStore, type AppTheme } from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useHydratedHabits } from '@/stores/useHabitsStore';
import { useHydratedFellowship } from '@/stores/useFellowshipStore';
import { useScrollDirection } from '@/hooks/useScrollDirection';
import { Navbar } from '@/components/presentation/Navbar';
import { Footer } from '@/components/presentation/Footer';
import { EditorialUnderlineTabs } from '@/components/ui/EditorialUnderlineTabs';
import { AccountIdentityCard } from '@/components/account/AccountIdentityCard';
import { AccountHabitsCard } from '@/components/account/AccountHabitsCard';
import { AccountAccoladesCard } from '@/components/account/AccountAccoladesCard';
import { AccountPublicProfileSection } from '@/components/account/AccountPublicProfileSection';
import { AccountSymposiumSection } from '@/components/account/AccountSymposiumSection';
import { AccountSecuritySection } from '@/components/account/AccountSecuritySection';
import { ConnectedAccountPreferencesSection } from '@/components/account/ConnectedAccountPreferencesSection';
import { AccountGuestWorkspace } from '@/components/account/AccountGuestWorkspace';
import { AccountBottomDock } from '@/components/account/AccountBottomDock';
import { smartScrollToContent } from '@/lib/scroll-utils';
import { AccountDeleteModal } from '@/components/account/AccountDeleteModal';
import { Skeleton } from '@/components/ui/Skeleton';
import { calculateCompletedBooksCount } from '@/lib/reading-analytics';
import { schedulePreferencesCloudSync } from '@/lib/preferences-sync';
import { useAccountSecurityActions } from '@/hooks/useAccountSecurityActions';
import { useMobileViewSwipe } from '@/hooks/useMobileViewSwipe';
import { useViewSwipeTransition } from '@/hooks/useViewSwipeTransition';
import type { NavViewId } from '@/config/views.config';
import type { AccoladeCategory } from '@/types/accolades.types';
import { ROUTES } from '@/config/routes';
import type { User } from '@supabase/supabase-js';
import type { Profile } from '@/types/database.types';

type AccountTabId = 'profile' | 'habits' | 'preferences' | 'security';

interface AccountTabConfig {
  id: AccountTabId;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

const ACCOUNT_TABS: readonly AccountTabConfig[] = [
  {
    id: 'profile',
    label: 'Scholar Profile',
    mobileLabel: 'Profile',
    icon: UserIcon,
    description: 'Scholar identity, public sanctuary privacy, Reader Circle & Symposium pacts',
  },
  {
    id: 'habits',
    label: 'Habits & Accolades',
    mobileLabel: 'Habits',
    icon: Trophy,
    description: 'Reading streaks, immersion metrics & Ex-Libris bookplates',
  },
  {
    id: 'preferences',
    label: 'Preferences',
    mobileLabel: 'Prefs',
    icon: Sliders,
    description: 'Atmosphere themes, typography, sticky scroll & Read-Aloud Studio',
  },
  {
    id: 'security',
    label: 'Security',
    mobileLabel: 'Security',
    icon: ShieldCheck,
    description: 'Password, active sessions, OAuth & account deletion',
  },
] as const;

function AccountWorkspaceSkeleton({
  includeChrome = false,
  testId,
}: {
  includeChrome?: boolean;
  testId: string;
}) {
  const body = (
    <div
      role="status"
      aria-label="Loading account workspace"
      data-testid={testId}
      className="space-y-6"
    >
      <span className="sr-only">Loading account workspace...</span>
      {/* Scholar Identity Ribbon Skeleton */}
      <div className="bg-card border border-border rounded-3xl p-5 sm:p-8 shadow-booksaw flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4 sm:gap-5">
          <Skeleton className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl shrink-0" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-40 sm:w-52" />
            <Skeleton className="h-3.5 w-28" />
            <div className="flex gap-2 pt-0.5">
              <Skeleton variant="pill" className="h-5 w-20" />
              <Skeleton variant="pill" className="h-5 w-24" />
            </div>
          </div>
        </div>
        <div className="flex gap-2.5">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-24" />
        </div>
      </div>

      {/* 4-Tab Capsule Strip Skeleton */}
      <div className="bg-muted/60 border border-border rounded-2xl p-1.5 grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((idx) => (
          <Skeleton key={idx} className="h-9 w-full rounded-xl" />
        ))}
      </div>

      {/* Active Workspace Section Skeleton */}
      <div className="bg-card border border-border rounded-3xl p-5 sm:p-8 space-y-5 shadow-xs">
        <div className="space-y-2">
          <Skeleton className="h-5 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );

  if (!includeChrome) {
    return body;
  }

  return (
    <div className="min-h-dvh flex flex-col justify-between bg-background text-foreground">
      <div className="h-16 border-b border-border bg-card/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-8 w-24 rounded-full" />
      </div>
      <main className="flex-1 w-full max-w-7xl mx-auto pt-8 pb-24 px-4 sm:px-6 lg:px-8">
        {body}
      </main>
    </div>
  );
}

function AccountDashboardContent() {
  const router = useRouter();
  const { isOffline } = useNetworkStatus();
  const {
    user: authUser,
    profile: authProfile,
    isLoading,
    isPasswordRecovery,
    updateProfile,
    updatePassword,
    requestPasswordReauthentication,
    resetPasswordForEmail,
    clearPasswordRecovery,
    verifyPasswordRecoverySession,
    requestAccountDeletion,
    signOut,
    signOutOtherDevices,
    listActiveSessions,
    revokeSession,
    clearGuestDeviceData,
    openAuthModal,
    resendVerificationEmail,
    linkOAuthIdentity,
    unlinkOAuthIdentity,
  } = useAuthStore(
    useShallow((s) => ({
      user: s.user,
      profile: s.profile,
      isLoading: s.isLoading,
      isPasswordRecovery: s.isPasswordRecovery,
      updateProfile: s.updateProfile,
      updatePassword: s.updatePassword,
      requestPasswordReauthentication: s.requestPasswordReauthentication,
      resetPasswordForEmail: s.resetPasswordForEmail,
      clearPasswordRecovery: s.clearPasswordRecovery,
      verifyPasswordRecoverySession: s.verifyPasswordRecoverySession,
      requestAccountDeletion: s.requestAccountDeletion,
      signOut: s.signOut,
      signOutOtherDevices: s.signOutOtherDevices,
      listActiveSessions: s.listActiveSessions,
      revokeSession: s.revokeSession,
      clearGuestDeviceData: s.clearGuestDeviceData,
      openAuthModal: s.openAuthModal,
      resendVerificationEmail: s.resendVerificationEmail,
      linkOAuthIdentity: s.linkOAuthIdentity,
      unlinkOAuthIdentity: s.unlinkOAuthIdentity,
    }))
  );

  const searchParams = useSearchParams();
  const dirParam = searchParams.get('dir');
  const initialSwipeDir =
    dirParam === 'forward' || dirParam === 'backward' ? dirParam : null;
  const { setSwipeDirection, transitionClassName, handleTransitionAnimationEnd } =
    useViewSwipeTransition({
      initialDirection: initialSwipeDir,
      dirParam,
      initialTransitioning: Boolean(initialSwipeDir),
      idleTransitionClassName: '',
    });

  const isPreviewMode = searchParams.get('preview') === 'true';

  const user = useMemo(
    () =>
      authUser ||
      (isPreviewMode
        ? ({
            id: 'preview-scholar',
            email: 'scholar@bookarium.test',
            user_metadata: { display_name: 'Scholar Reader' },
            created_at: '2024-01-01T00:00:00Z',
          } as unknown as User)
        : null),
    [authUser, isPreviewMode]
  );

  const profile =
    authProfile ||
    (isPreviewMode
      ? ({
          id: 'preview-scholar',
          display_name: 'Scholar Reader',
          created_at: '2024-01-01T00:00:00Z',
        } as unknown as Profile)
      : null);
  const { bookStatuses } = useHydratedBookshelf();
  const { getStreakStats } = useHydratedHabits();
  const { getPendingInviteCount } = useHydratedFellowship();
  const readingProgress = useReaderStore((s) => s.readingProgress);
  const setReaderTheme = useReaderStore((s) => s.setTheme);
  const readingStreak = getStreakStats().currentStreak;
  const pendingInvitesCount = getPendingInviteCount(user?.id);

  const completedBooksCount = useMemo(
    () => calculateCompletedBooksCount(bookStatuses, readingProgress),
    [bookStatuses, readingProgress]
  );

  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const cycleTheme = useThemeStore((s) => s.cycleTheme);
  const stickyScrollEnabled = usePreferencesStore((s) => s.stickyScrollEnabled);
  const { isHeaderVisible } = useScrollDirection({ enabled: stickyScrollEnabled });

  // Segmented Sub-Tabs Navigation State
  const tabParam = searchParams.get('tab');
  const recoveryParam = searchParams.get('recovery') === 'true';
  const [hasClearedRecoveryParam, setHasClearedRecoveryParam] = useState(false);
  const [prevRecoveryParam, setPrevRecoveryParam] = useState(recoveryParam);
  if (recoveryParam !== prevRecoveryParam) {
    setPrevRecoveryParam(recoveryParam);
    setHasClearedRecoveryParam(false);
  }
  const isRecoveryMode = Boolean(isPasswordRecovery);
  const clearRecoveryParamInUrl = useCallback(() => {
    setHasClearedRecoveryParam(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('recovery')) {
        url.searchParams.delete('recovery');
        window.history.replaceState(null, '', url.toString());
      }
    }
  }, []);

  useEffect(() => {
    if (
      isLoading ||
      !authUser ||
      !recoveryParam ||
      hasClearedRecoveryParam ||
      isPasswordRecovery ||
      typeof verifyPasswordRecoverySession !== 'function'
    ) {
      return;
    }
    let cancelled = false;
    void verifyPasswordRecoverySession().then((verified) => {
      if (!cancelled && !verified) {
        clearRecoveryParamInUrl();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    isLoading,
    authUser,
    recoveryParam,
    hasClearedRecoveryParam,
    isPasswordRecovery,
    verifyPasswordRecoverySession,
    clearRecoveryParamInUrl,
  ]);
  const defaultTab: AccountTabId = isOffline
    ? 'preferences'
    : isRecoveryMode
      ? 'security'
      : 'profile';
  const validTab: AccountTabId =
    tabParam === 'profile' || tabParam === 'symposiums'
      ? 'profile'
      : tabParam === 'habits' || tabParam === 'preferences' || tabParam === 'security'
        ? tabParam
        : defaultTab;

  const [activeTab, setActiveTab] = useState<AccountTabId>(validTab);
  const [guestOfflineTab, setGuestOfflineTab] = useState<'preferences' | 'habits'>('preferences');
  const [accoladeCategory, setAccoladeCategory] = useState<AccoladeCategory>('all');
  const [isAccoladeFilterOpen, setIsAccoladeFilterOpen] = useState(false);
  const [prevTabParam, setPrevTabParam] = useState<string | null>(tabParam);
  const [prevIsOffline, setPrevIsOffline] = useState<boolean>(isOffline);
  const [prevIsRecoveryMode, setPrevIsRecoveryMode] = useState<boolean>(isRecoveryMode);

  if (
    tabParam !== prevTabParam ||
    isOffline !== prevIsOffline ||
    isRecoveryMode !== prevIsRecoveryMode
  ) {
    setPrevTabParam(tabParam);
    setPrevIsOffline(isOffline);
    setPrevIsRecoveryMode(isRecoveryMode);
    if (tabParam !== prevTabParam || !tabParam || isRecoveryMode) {
      setActiveTab(validTab);
    }
  }

  // Honor legacy ?tab=symposiums deep links by smoothly scrolling to Fellowships on profile tab
  useEffect(() => {
    if (tabParam !== 'symposiums' || !user) return;
    const raf = requestAnimationFrame(() => {
      smartScrollToContent('account-symposium-section', { offsetTop: 88, thresholdRatio: 0.25 });
    });
    return () => cancelAnimationFrame(raf);
  }, [tabParam, user]);

  const handleTabChange = (tabId: AccountTabId) => {
    setActiveTab(tabId);
    setIsAccoladeFilterOpen(false);
    if (typeof window !== 'undefined' && !document.querySelector('[data-scrubbing="true"]')) {
      const url = new URL(window.location.href);
      if (tabId === 'profile') {
        url.searchParams.delete('tab');
      } else {
        url.searchParams.set('tab', tabId);
      }
      window.history.replaceState(null, '', url.toString());
    }
  };

  const {
    isResendingVerification,
    resendSuccess,
    resendError,
    resendCooldown,
    handleResendVerification,
    currentPassword,
    setCurrentPassword,
    newPassword,
    setNewPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    copiedPassword,
    isUpdatingPassword,
    passwordSuccess,
    passwordError,
    needsReauthNonce,
    reauthNonce,
    setReauthNonce,
    isSendingReauthCode,
    handleRequestPasswordReauthentication,
    strength,
    generateStrongPassword,
    handleUpdatePassword,
    isSendingResetEmail,
    resetEmailSent,
    resetEmailError,
    resetCooldown,
    handleRequestPasswordReset,
    hasGoogleIdentity,
    hasPasswordIdentity,
    canUnlinkGoogle,
    googleIdentityEmail,
    isLinkingGoogle,
    isUnlinkingGoogle,
    identitySuccess,
    identityError,
    handleLinkGoogle,
    handleUnlinkGoogle,
    isDeleteModalOpen,
    setIsDeleteModalOpen,
    closeDeleteModal,
    isSendingDeletionEmail,
    deletionEmailSent,
    deleteError,
    handleRequestDeletion,
    sessions,
    isLoadingSessions,
    hasLoadedSessions,
    isSessionsRpcUnavailable,
    sessionsError,
    sessionsSuccess,
    revokingSessionId,
    isSigningOutScope,
    isSignOutAllModalOpen,
    setIsSignOutAllModalOpen,
    refreshActiveSessions,
    handleRevokeSession,
    handleSignOutThisBrowser,
    handleSignOutOtherDevices,
    handleSignOutAllDevices,
  } = useAccountSecurityActions({
    user,
    isRecoveryMode,
    onClearRecoveryParam: clearRecoveryParamInUrl,
    clearPasswordRecovery,
    updatePassword,
    requestPasswordReauthentication,
    resetPasswordForEmail,
    requestAccountDeletion,
    resendVerificationEmail,
    linkOAuthIdentity,
    unlinkOAuthIdentity,
    activeTab,
    isOffline,
    isPreviewMode,
    signOut,
    signOutOtherDevices,
    listActiveSessions,
    revokeSession,
    onAfterSignOut: () => router.push(ROUTES.HOME),
  });

  const handleThemeChange = (newTheme: AppTheme) => {
    setTheme(newTheme);
    setReaderTheme(newTheme);
    schedulePreferencesCloudSync(0);
  };

  const formattedDate = user?.created_at
    ? new Date(user.created_at).toLocaleDateString('en-US', {
        month: 'long',
        year: 'numeric',
      })
    : 'Member';

  const { handleTouchStart, handleTouchEnd, handleTouchCancel } = useMobileViewSwipe({
    activeView: 'account',
    onViewChange: (view) => {
      if (view === 'catalog') {
        router.push(`${ROUTES.HOME}?dir=forward`);
      } else if (view === 'bookmarks') {
        router.push(`${ROUTES.VIEW('bookmarks')}?dir=backward`);
      } else if (view !== 'account') {
        router.push(ROUTES.VIEW(view as NavViewId));
      }
    },
    onSwipeDirection: setSwipeDirection,
    enabled: !isDeleteModalOpen && !isSignOutAllModalOpen,
  });

  return (
    <div
      className="min-h-dvh flex flex-col justify-between bg-background text-foreground transition-colors duration-theme touch-pan-y overflow-x-clip"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      <Navbar
        activeView="account"
        isVisible={isHeaderVisible}
        onViewChange={(view) => {
          router.push(ROUTES.VIEW(view));
        }}
      />

      <main
        className={`flex-1 w-full max-w-7xl mx-auto pt-8 pb-24 sm:pb-28 px-4 sm:px-6 lg:px-8 space-y-6 touch-pan-y overflow-x-clip ${transitionClassName}`}
        onAnimationEnd={handleTransitionAnimationEnd}
      >
        {/* Offline Mode Banner */}
        {isOffline && (
          <div
            data-testid="account-offline-banner"
            role="status"
            className="flex items-start sm:items-center gap-3 px-4 py-3 rounded-xl border border-destructive/40 bg-destructive/10 text-xs font-mono text-foreground"
          >
            <WifiOff className="w-4 h-4 text-destructive shrink-0 mt-0.5 sm:mt-0" />
            <span>
              {user
                ? 'Offline Mode — Changes to your preferences, habits, and profile are saved locally and will sync automatically when you reconnect.'
                : 'Offline Mode — Manage your local reading preferences, streaks, and accolades offline. Sign in will be available once your connection is restored.'}
            </span>
          </div>
        )}

        {/* Session Hydration Skeleton */}
        {isLoading && !user && (
          <AccountWorkspaceSkeleton testId="account-dashboard-skeleton" />
        )}

        {/* Guest View Prompt */}
        {!isLoading && !user && (
          <AccountGuestWorkspace
            isOffline={isOffline}
            guestOfflineTab={guestOfflineTab}
            onSelectGuestOfflineTab={setGuestOfflineTab}
            completedBooksCount={completedBooksCount}
            accoladeCategory={accoladeCategory}
            onAccoladeCategoryChange={setAccoladeCategory}
            onThemeChange={handleThemeChange}
            onOpenAuthModal={openAuthModal}
            onClearGuestDeviceData={clearGuestDeviceData}
          />
        )}

        {/* Authenticated View: Slim Scholar Identity Ribbon + 4-Tab Un-Nested Workspace */}
        {user && (
          <div className="space-y-5 sm:space-y-6">
            {/* Serene Read-Only Top Scholar Identity Card */}
            <AccountIdentityCard
              user={user}
              profile={profile}
              formattedDate={formattedDate}
              onResendVerification={handleResendVerification}
              isResendingVerification={isResendingVerification}
              resendSuccess={resendSuccess}
              resendError={resendError}
              resendCooldown={resendCooldown}
              readingStreak={readingStreak}
              onOpenLibraryBreakdown={() => {
                handleTabChange('habits');
              }}
              onSignOut={async () => {
                await signOut();
                router.push(ROUTES.HOME);
              }}
            />

            {/* Primary Zero-Shift Recessed Navigation Bar (4 Tabs with GPU Sliding Capsule) */}
            <div>
              <EditorialUnderlineTabs<AccountTabId>
                variant="recessed-capsule"
                ariaLabel="Account sections"
                useKeyboardNavigation
                capsuleTestId="account-tab-active-capsule"
                activeTab={activeTab}
                onSelectTab={handleTabChange}
                tabs={ACCOUNT_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  const Icon = tab.icon;
                  return {
                    id: tab.id,
                    label: tab.label,
                    mobileLabel: tab.mobileLabel,
                    buttonId: `account-tab-${tab.id}`,
                    ariaControls: `account-tabpanel-${tab.id}`,
                    icon: (
                      <Icon
                        className={`w-4 h-4 shrink-0 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isActive ? 'text-primary' : 'text-muted-foreground'
                        }`}
                      />
                    ),
                    ...(tab.id === 'profile'
                      ? {
                          count: pendingInvitesCount,
                          hideZeroCount: true,
                          countVariant: 'amber' as const,
                        }
                      : {}),
                  };
                })}
              />
            </div>

            {/* Tab Panel 1 (Default): Scholar Profile & Literary Fellowships */}
            <section
              id="account-tabpanel-profile"
              role="tabpanel"
              aria-labelledby="account-tab-profile"
              tabIndex={0}
              hidden={activeTab !== 'profile'}
              className={
                activeTab === 'profile'
                  ? 'space-y-6 animate-in fade-in duration-150'
                  : 'hidden'
              }
            >
              <AccountPublicProfileSection
                user={user}
                profile={profile}
                onUpdateProfile={updateProfile}
              />
              <AccountSymposiumSection userId={user.id} />
            </section>

            {/* Tab Panel 2: Habits & Accolades (Stacked Un-Tabbed Flow) */}
            <section
              id="account-tabpanel-habits"
              role="tabpanel"
              aria-labelledby="account-tab-habits"
              tabIndex={0}
              hidden={activeTab !== 'habits'}
              className={
                activeTab === 'habits'
                  ? 'space-y-6 animate-in fade-in duration-150'
                  : 'hidden'
              }
            >
              <AccountHabitsCard
                userId={user.id}
                completedBooksCount={completedBooksCount}
              />
              <AccountAccoladesCard
                userId={user.id}
                activeCategory={accoladeCategory}
                onCategoryChange={setAccoladeCategory}
                onOpenFilter={() => setIsAccoladeFilterOpen(true)}
              />
            </section>

            {/* Tab Panel 3: Reading & Read-Aloud Preferences */}
            <section
              id="account-tabpanel-preferences"
              role="tabpanel"
              aria-labelledby="account-tab-preferences"
              tabIndex={0}
              hidden={activeTab !== 'preferences'}
              className={
                activeTab === 'preferences'
                  ? 'space-y-6 animate-in fade-in duration-150'
                  : 'hidden'
              }
            >
              <ConnectedAccountPreferencesSection onThemeChange={handleThemeChange} />
            </section>

            {/* Tab Panel 4: Account & Security */}
            <section
              id="account-tabpanel-security"
              role="tabpanel"
              aria-labelledby="account-tab-security"
              tabIndex={0}
              hidden={activeTab !== 'security'}
              className={
                activeTab === 'security'
                  ? 'space-y-6 animate-in fade-in duration-150'
                  : 'hidden'
              }
            >
              <AccountSecuritySection
                currentPassword={currentPassword}
                newPassword={newPassword}
                confirmPassword={confirmPassword}
                showPassword={showPassword}
                copiedPassword={copiedPassword}
                isUpdatingPassword={isUpdatingPassword}
                passwordSuccess={passwordSuccess}
                passwordError={passwordError}
                needsReauthNonce={needsReauthNonce}
                reauthNonce={reauthNonce}
                isSendingReauthCode={isSendingReauthCode}
                onReauthNonceChange={setReauthNonce}
                onRequestPasswordReauthentication={handleRequestPasswordReauthentication}
                strength={strength}
                isRecoveryMode={isRecoveryMode}
                isSendingResetEmail={isSendingResetEmail}
                resetEmailSent={resetEmailSent}
                resetEmailError={resetEmailError}
                resetCooldown={resetCooldown}
                onCurrentPasswordChange={setCurrentPassword}
                onNewPasswordChange={setNewPassword}
                onConfirmPasswordChange={setConfirmPassword}
                onToggleShowPassword={() => setShowPassword(!showPassword)}
                onGeneratePassword={generateStrongPassword}
                onUpdatePassword={handleUpdatePassword}
                onRequestPasswordReset={handleRequestPasswordReset}
                onSignOut={handleSignOutThisBrowser}
                onOpenDeleteModal={() => setIsDeleteModalOpen(true)}
                userEmail={user.email ?? ''}
                hasGoogleIdentity={hasGoogleIdentity}
                hasPasswordIdentity={hasPasswordIdentity}
                canUnlinkGoogle={canUnlinkGoogle}
                googleIdentityEmail={googleIdentityEmail}
                isLinkingGoogle={isLinkingGoogle}
                isUnlinkingGoogle={isUnlinkingGoogle}
                identitySuccess={identitySuccess}
                identityError={identityError}
                onLinkGoogle={handleLinkGoogle}
                onUnlinkGoogle={handleUnlinkGoogle}
                sessions={sessions}
                isLoadingSessions={isLoadingSessions}
                hasLoadedSessions={hasLoadedSessions}
                isSessionsRpcUnavailable={isSessionsRpcUnavailable}
                sessionsError={sessionsError}
                sessionsSuccess={sessionsSuccess}
                revokingSessionId={revokingSessionId}
                isSigningOutScope={isSigningOutScope}
                isSignOutAllModalOpen={isSignOutAllModalOpen}
                onOpenSignOutAllModal={() => setIsSignOutAllModalOpen(true)}
                onCloseSignOutAllModal={() => setIsSignOutAllModalOpen(false)}
                onRefreshSessions={refreshActiveSessions}
                onRevokeSession={handleRevokeSession}
                onSignOutOtherDevices={handleSignOutOtherDevices}
                onSignOutAllDevices={handleSignOutAllDevices}
              />
            </section>

            {/* Delete Account Confirmation Modal */}
            <AccountDeleteModal
              isOpen={isDeleteModalOpen}
              onClose={closeDeleteModal}
              userEmail={user.email ?? ''}
              isSendingDeletionEmail={isSendingDeletionEmail}
              deletionEmailSent={deletionEmailSent}
              deleteError={deleteError}
              onRequestDeletion={handleRequestDeletion}
            />
          </div>
        )}
      </main>

      <Footer />
      <AccountBottomDock
        mode={
          user
            ? activeTab
            : isOffline
              ? guestOfflineTab === 'preferences'
                ? 'guest-preferences'
                : 'guest-habits'
              : 'guest'
        }
        pendingInvitesCount={pendingInvitesCount}
        accoladeCategory={accoladeCategory}
        onAccoladeCategoryChange={setAccoladeCategory}
        isFilterOpen={isAccoladeFilterOpen}
        onFilterOpenChange={setIsAccoladeFilterOpen}
        theme={theme}
        onCycleTheme={() => {
          cycleTheme();
          const nextTheme = useThemeStore.getState().theme;
          setReaderTheme(nextTheme);
          schedulePreferencesCloudSync(0);
        }}
        onSwitchGuestMode={setGuestOfflineTab}
        onRefreshSessions={() => {
          void refreshActiveSessions();
        }}
        isRefreshingSessions={isLoadingSessions}
        isOffline={isOffline}
      />
    </div>
  );
}

export default function AccountPage() {
  return (
    <Suspense fallback={<AccountWorkspaceSkeleton includeChrome testId="account-suspense-skeleton" />}>
      <AccountDashboardContent />
    </Suspense>
  );
}
