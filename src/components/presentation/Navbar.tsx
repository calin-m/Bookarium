'use client';

/**
 * @module src/components/presentation/Navbar
 * @scope Top navigation bar orchestrating view switching, collection counters, auth CTA/account hover menu, theme cycling, and hardware-adaptive active underline gliding.
 * @invariant Preserve zero-flash auth chrome via `initialIsAuthenticated`, `useAuthHint()`, and `STORAGE_KEYS.AUTH_HINT` (`bookarium-auth-hint`), mark `<header>` `inert` and `aria-hidden` whenever `isVisible` is `false` so hidden navigation controls cannot trap keyboard focus, subscribe reactively to `useFellowshipStore` via primitive `selectIncomingInviteCount` (`incomingInviteCount`) and `useAuthStore` email verification (`isEmailUnverified`) for the `Account` button's amber notification count bubble (`navbar-fellowship-dot`) and simplified hover/keyboard dropdown actions (`Account` + `Verify` badge when unverified, `Fellowship` / `Invitations` + count bubble, `Public Profile` when public, and `Sign Out`), disambiguate touch taps from desktop pointer hover and keyboard navigation (`aria-haspopup`, `aria-expanded`, `aria-controls`, `ArrowDown`, `Escape`, focus-out dismissal) on the Account dropdown with lightweight CSS entry transitions, support optional `signInHref` routing for static `(public)` pages lacking `<AuthModal />`, label primary navigation (`aria-label="Primary navigation"` + `aria-current="page"`), render the standalone Compendium `<Link href={ROUTES.COMPENDIUM} prefetch={false}>` (`ScrollText`) immediately after `Catalog` without modifying `NAV_ITEMS`, debounce both hover-intent and keyboard focus `onPrefetchCompendium` by `COMPENDIUM_PREFETCH_HOVER_DELAY_MS` (`120 ms`, cancelled on `mouseLeave`, `blur`, `click`, or unmount), forward optional `onCompendiumClick`, `onPrefetchCompendium`, and `onAccountNavigate` callbacks without coupling `Navbar` to `AppShellChromeProvider` or `useQueryClient`, prevent Spacebar scroll on the brand button, gate sliding indicator updates behind `allowHeavyMotion`, and skip indicator measurement when `!activeTabId` (e.g. `'account'`).
 * @rationale Coupling server auth hints, touch/pointer/keyboard accessibility, and capability-gated layout measurement eliminates hydration CTA flicker, sticky mobile hover traps, keyboard nav gaps, and main-thread jank on lower-tier devices.
 * @adr ADR-005, ADR-055, ADR-072, ADR-080, ADR-093
 */

import React, { useState, useEffect, useLayoutEffect, useRef, useId } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { User as UserIcon, LogOut, ShieldCheck, Users, Globe, ScrollText } from 'lucide-react';
import { ThemeIcon } from '@/components/ui/ThemeIcon';
import { useHydratedBookshelfCounts } from '@/stores/useBookshelfStore';
import { useHydratedAnnotationCount } from '@/stores/useAnnotationStore';
import { useReaderStore, getActiveReadingCount } from '@/stores/useReaderStore';
import { useThemeStore, getCookieValue } from '@/stores/useThemeStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { useFellowshipStore, selectIncomingInviteCount } from '@/stores/useFellowshipStore';
import { usePerformanceTier } from '@/hooks/usePerformanceTier';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Button } from '@/components/ui/Button';
import { BrandLogo } from '@/components/ui/BrandLogo';
import { ROUTES } from '@/config/routes';
import { SITE_CONFIG, STORAGE_KEYS } from '@/config/site-config';
import { LIBRARY_THEMES } from '@/config/library-tokens';
import { NAV_ITEMS, NAVBAR_VIEW_CONFIG, type NavViewId, type ViewId } from '@/config/views.config';
import { useAuthHint } from '@/app/providers';
import { schedulePreferencesCloudSync } from '@/lib/preferences-sync';
import { resolveAccessibleScrollBehavior } from '@/lib/scroll-utils';

export interface NavbarProps {
  activeView?: ViewId | null;
  onViewChange?: (view: NavViewId) => void;
  onBrandReset?: () => void;
  onCompendiumClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onAccountNavigate?: () => void;
  onPrefetchCompendium?: () => void;
  signInHref?: string;
  isVisible?: boolean;
  hasShadow?: boolean;
  initialIsAuthenticated?: boolean;
}

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const COMPENDIUM_PREFETCH_HOVER_DELAY_MS = 120;

export const Navbar: React.FC<NavbarProps> = ({
  activeView = 'catalog',
  onViewChange,
  onBrandReset,
  onCompendiumClick,
  onAccountNavigate,
  onPrefetchCompendium,
  signInHref,
  isVisible = true,
  hasShadow = true,
  initialIsAuthenticated,
}) => {
  const router = useRouter();
  const activeConfig = activeView ? NAVBAR_VIEW_CONFIG[activeView] || NAVBAR_VIEW_CONFIG.catalog : null;
  const { savedCount, hasMounted } = useHydratedBookshelfCounts();
  const { annotationCount } = useHydratedAnnotationCount();
  const activeReadingCount = useReaderStore(getActiveReadingCount);
  const theme = useThemeStore((s) => s.theme);
  const cycleTheme = useThemeStore((s) => s.cycleTheme);
  const counts = {
    savedCount,
    annotationCount,
    activeReadingCount,
  };
  const user = useAuthStore((s) => s.user);
  const profile = useAuthStore((s) => s.profile);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const openAuthModal = useAuthStore((s) => s.openAuthModal);
  const signOut = useAuthStore((s) => s.signOut);
  const incomingInviteCount = useFellowshipStore(
    selectIncomingInviteCount(hasMounted ? user?.id : null)
  );
  const isEmailVerified = Boolean(
    user &&
      (user.email_confirmed_at ||
        ('confirmed_at' in user &&
          typeof user.confirmed_at === 'string' &&
          user.confirmed_at))
  );
  const isEmailUnverified = Boolean(hasMounted && user && user.email && !isEmailVerified);
  const accountNotificationCount = incomingInviteCount + (isEmailUnverified ? 1 : 0);
  const { isOffline } = useNetworkStatus();

  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const accountMenuId = useId();
  const accountStatusId = useId();
  const accountStatusText = isOffline
    ? 'Offline Mode'
    : accountNotificationCount > 0
      ? `${accountNotificationCount} pending account notification${accountNotificationCount === 1 ? '' : 's'}`
      : '';
  const accountMenuCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const compendiumPrefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTouchPointerRef = useRef(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const accountTriggerRef = useRef<HTMLAnchorElement>(null);

  const clearCompendiumPrefetchTimer = () => {
    if (compendiumPrefetchTimerRef.current) {
      clearTimeout(compendiumPrefetchTimerRef.current);
      compendiumPrefetchTimerRef.current = null;
    }
  };

  const handleCompendiumPrefetchStart = () => {
    if (!onPrefetchCompendium) return;
    clearCompendiumPrefetchTimer();
    compendiumPrefetchTimerRef.current = setTimeout(() => {
      compendiumPrefetchTimerRef.current = null;
      onPrefetchCompendium();
    }, COMPENDIUM_PREFETCH_HOVER_DELAY_MS);
  };

  const handleCompendiumClickInternal = (e: React.MouseEvent<HTMLAnchorElement>) => {
    clearCompendiumPrefetchTimer();
    onCompendiumClick?.(e);
  };

  const clearAccountMenuCloseTimer = () => {
    if (accountMenuCloseTimerRef.current) {
      clearTimeout(accountMenuCloseTimerRef.current);
      accountMenuCloseTimerRef.current = null;
    }
  };

  const handleAccountPointerDown = (e: React.PointerEvent) => {
    const pointerType = e.pointerType || (e.nativeEvent as { pointerType?: string })?.pointerType;
    isTouchPointerRef.current = pointerType === 'touch';
  };

  const handleAccountTouchStart = () => {
    isTouchPointerRef.current = true;
  };

  const handleAccountClick = (e: React.MouseEvent) => {
    if (isTouchPointerRef.current) {
      e.preventDefault();
      setIsAccountMenuOpen((prev) => !prev);
      return;
    }
    setIsAccountMenuOpen(false);
    onAccountNavigate?.();
  };

  const handleAccountMouseEnter = () => {
    if (isTouchPointerRef.current) return;
    clearAccountMenuCloseTimer();
    setIsAccountMenuOpen(true);
  };

  const handleAccountMouseLeave = () => {
    clearAccountMenuCloseTimer();
    accountMenuCloseTimerRef.current = setTimeout(() => {
      setIsAccountMenuOpen(false);
    }, 150);
  };

  useEffect(() => {
    if (!isAccountMenuOpen) return;
    const handleOutsidePointer = (e: PointerEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setIsAccountMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
    };
  }, [isAccountMenuOpen]);

  useEffect(() => {
    return () => {
      if (accountMenuCloseTimerRef.current) {
        clearTimeout(accountMenuCloseTimerRef.current);
      }
      if (compendiumPrefetchTimerRef.current) {
        clearTimeout(compendiumPrefetchTimerRef.current);
      }
    };
  }, []);

  const authHint = useAuthHint();
  const isAuthHint = initialIsAuthenticated ?? authHint;
  const hasCookieHint =
    typeof document !== 'undefined' && getCookieValue(STORAGE_KEYS.AUTH_HINT) === 'authenticated';
  const isAuth = hasMounted
    ? Boolean(
        user || (initialIsAuthenticated ?? ((isAuthHint || hasCookieHint) && isAuthLoading))
      )
    : Boolean(initialIsAuthenticated ?? (isAuthHint || hasCookieHint));

  const { allowHeavyMotion } = usePerformanceTier();
  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Record<string, HTMLElement | null>>({});
  const [indicatorRect, setIndicatorRect] = useState<{ left: number; width: number } | null>(null);

  const activeNavItem = NAV_ITEMS.find((item) => item.id === activeView);
  const activeTabId: NavViewId | 'compendium' | null =
    activeNavItem?.id ?? (activeView === 'compendium' ? 'compendium' : null);
  const activeTheme = activeNavItem
    ? LIBRARY_THEMES[activeNavItem.themeKey]
    : LIBRARY_THEMES.catalog;

  useIsomorphicLayoutEffect(() => {
    if (!allowHeavyMotion) return;
    if (!activeTabId) return;

    const activeEl = tabRefs.current[activeTabId];
    if (!activeEl) return;
    const targetLeft = activeEl.offsetLeft;
    const targetWidth = activeEl.offsetWidth;
    if (targetWidth === 0) return;

    setIndicatorRect({ left: targetLeft, width: targetWidth });
  }, [activeTabId, allowHeavyMotion]);

  // Window resize and container ResizeObserver
  useEffect(() => {
    if (!allowHeavyMotion) return;

    const handleResize = () => {
      if (!activeTabId) return;
      const activeEl = tabRefs.current[activeTabId];
      if (activeEl && activeEl.offsetWidth > 0) {
        setIndicatorRect({ left: activeEl.offsetLeft, width: activeEl.offsetWidth });
      }
    };

    window.addEventListener('resize', handleResize);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && navRef.current) {
      observer = new ResizeObserver(handleResize);
      observer.observe(navRef.current);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      if (observer) {
        observer.disconnect();
      }
    };
  }, [activeTabId, allowHeavyMotion]);

  const isGlidingActive = Boolean(allowHeavyMotion && indicatorRect && indicatorRect.width > 0);

  const handleThemeCycle = () => {
    cycleTheme();
    const nextTheme = useThemeStore.getState().theme;
    useReaderStore.getState().setTheme(nextTheme);
    schedulePreferencesCloudSync(0);
  };

  const handleBrandClick = () => {
    onBrandReset?.();
    if (onViewChange) {
      onViewChange('catalog');
    } else {
      router.push(ROUTES.HOME);
    }
    if (typeof window !== 'undefined') {
      try {
        window.scrollTo({ top: 0, behavior: resolveAccessibleScrollBehavior('smooth') });
      } catch {
        // Ignore scroll errors in non-DOM environments
      }
    }
  };

  return (
    <header
      aria-hidden={!isVisible || undefined}
      inert={!isVisible || undefined}
      className={`sticky top-0 z-40 w-full pt-[env(safe-area-inset-top,0px)] bg-background border-b border-border ${
        hasShadow ? 'shadow-md' : 'sm:shadow-none shadow-md'
      } transition-transform duration-300 ease-in-out ${
        isVisible ? 'translate-y-0' : '-translate-y-full pointer-events-none'
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[10025] focus:px-4 focus:py-2 focus:rounded-lg focus:bg-primary focus:text-primary-foreground focus:font-mono focus:text-xs focus:font-bold focus:shadow-lg focus:outline-hidden focus:ring-2 focus:ring-ring"
      >
        Skip to main content
      </a>
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand */}
        <div
          className="flex items-center gap-2 sm:gap-3 cursor-pointer group select-none shrink-0 rounded focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          onClick={handleBrandClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleBrandClick();
            }
          }}
          title="Refresh and return to catalog"
          aria-label="Bookarium logo, click to refresh catalog"
        >
          <div className="w-8 h-8 flex items-center justify-center group-hover:scale-105 transition-transform shrink-0">
            <BrandLogo
              idPrefix="navbar"
              className="w-8 h-8"
              testId="brand-monogram-icon"
            />
          </div>
          <div className="flex flex-col justify-center min-w-0">
            <span className="hidden min-[375px]:inline text-xs min-[440px]:text-sm sm:text-base lg:text-xl font-bold tracking-tight text-foreground font-serif whitespace-nowrap leading-tight">
              {SITE_CONFIG.LOGO_TEXT}
            </span>
            {activeConfig && (
              <span
                data-testid="navbar-active-view-subtitle"
                className={`hidden min-[375px]:inline lg:hidden text-[9px] min-[440px]:text-[10px] font-mono font-bold tracking-widest uppercase leading-none transition-colors ${activeConfig.activeColor}`}
              >
                {activeConfig.label}
              </span>
            )}
          </div>
        </div>

        {/* Right Navigation & Actions */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 lg:gap-2 shrink-0">
          {/* Navigation Tabs */}
          <nav
            ref={navRef}
            aria-label="Primary navigation"
            className="relative flex items-center gap-0.5 sm:gap-1.5 lg:gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              const theme = LIBRARY_THEMES[item.themeKey];
              const count = item.countKey ? counts[item.countKey] : 0;
              const isFilled = Boolean(hasMounted && item.countKey && count > 0);
              const Icon = item.icon;
              const isCompendiumActive = activeView === 'compendium';

              return (
                <React.Fragment key={item.id}>
                  <button
                    ref={(el) => {
                      tabRefs.current[item.id] = el;
                    }}
                    type="button"
                    onClick={() => {
                      if (onViewChange) {
                        onViewChange(item.id);
                      } else {
                        router.push(ROUTES.VIEW(item.id));
                      }
                    }}
                    title={item.title}
                    aria-current={isActive ? 'page' : undefined}
                    className={`h-8 px-1.5 sm:px-2 lg:px-3 rounded text-xs font-mono font-medium tracking-wider uppercase flex items-center justify-center gap-1 lg:gap-1.5 border-b-2 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                      isActive
                        ? `${theme.navActiveText} ${isGlidingActive ? 'border-transparent' : theme.navActiveBorder}`
                        : 'text-muted-foreground hover:text-foreground border-transparent'
                    }`}
                    aria-label={item.label}
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isFilled ? theme.navFill : 'fill-transparent'
                      }`}
                    />
                    <span className="hidden lg:inline">{item.label}</span>
                  </button>

                  {item.id === 'catalog' && (
                    <Link
                      href={ROUTES.COMPENDIUM}
                      prefetch={false}
                      onClick={handleCompendiumClickInternal}
                      onMouseEnter={handleCompendiumPrefetchStart}
                      onMouseLeave={clearCompendiumPrefetchTimer}
                      onFocus={handleCompendiumPrefetchStart}
                      onBlur={clearCompendiumPrefetchTimer}
                      ref={(el) => {
                        tabRefs.current['compendium'] = el;
                      }}
                      title="Compendium"
                      aria-label="Compendium"
                      aria-current={isCompendiumActive ? 'page' : undefined}
                      className={`h-8 px-1.5 sm:px-2 lg:px-3 rounded text-xs font-mono font-medium tracking-wider uppercase flex items-center justify-center gap-1 lg:gap-1.5 border-b-2 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                        isCompendiumActive
                          ? `${LIBRARY_THEMES.catalog.navActiveText} ${isGlidingActive ? 'border-transparent' : LIBRARY_THEMES.catalog.navActiveBorder}`
                          : 'text-muted-foreground hover:text-foreground border-transparent'
                      }`}
                    >
                      <ScrollText className="w-3.5 h-3.5 shrink-0 transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]" />
                      <span className="hidden lg:inline">Compendium</span>
                    </Link>
                  )}
                </React.Fragment>
              );
            })}

            {/* Tier-Adaptive Gliding Active Underline Bar */}
            {isGlidingActive && (
              <span
                data-testid="navbar-active-indicator"
                aria-hidden="true"
                className={`absolute inset-y-0 left-0 h-8 pointer-events-none border-b-2 rounded transition-[transform,width,border-color,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  !activeTabId ? 'opacity-0 scale-x-50' : 'opacity-100'
                } ${activeTheme.navActiveBorder}`}
                style={{
                  transform: `translate3d(${indicatorRect?.left ?? 0}px, 0, 0)`,
                  width: `${indicatorRect?.width ?? 0}px`,
                }}
              />
            )}
          </nav>

          <div className="h-4 w-[1px] bg-border mx-0.5 sm:mx-1" />

          {/* Right Actions: Auth, Theme */}
          {isAuth ? (
            <div
              ref={accountMenuRef}
              className="relative"
              onPointerDown={handleAccountPointerDown}
              onTouchStart={handleAccountTouchStart}
              onMouseEnter={handleAccountMouseEnter}
              onMouseLeave={handleAccountMouseLeave}
              onKeyDown={(e) => {
                if (!isAccountMenuOpen) return;
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsAccountMenuOpen(false);
                  accountTriggerRef.current?.focus();
                  return;
                }
                if (
                  e.key === 'ArrowDown' ||
                  e.key === 'ArrowUp' ||
                  e.key === 'Home' ||
                  e.key === 'End'
                ) {
                  const items = Array.from(
                    accountMenuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
                  );
                  if (items.length === 0) return;
                  const activeEl = document.activeElement as HTMLElement | null;
                  const currentIdx = items.indexOf(activeEl as HTMLElement);
                  if (e.key === 'ArrowDown' && activeEl === accountTriggerRef.current) {
                    return;
                  }
                  e.preventDefault();
                  let nextIdx = 0;
                  if (e.key === 'ArrowDown') {
                    nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
                  } else if (e.key === 'ArrowUp') {
                    nextIdx = currentIdx <= 0 ? items.length - 1 : currentIdx - 1;
                  } else if (e.key === 'Home') {
                    nextIdx = 0;
                  } else if (e.key === 'End') {
                    nextIdx = items.length - 1;
                  }
                  items[nextIdx]?.focus();
                }
              }}
              onBlur={(e) => {
                const nextFocused = e.relatedTarget;
                if (
                  nextFocused instanceof Node &&
                  !e.currentTarget.contains(nextFocused)
                ) {
                  setIsAccountMenuOpen(false);
                }
              }}
            >
              <Link
                ref={accountTriggerRef}
                href={ROUTES.ACCOUNT}
                prefetch={false}
                onClick={handleAccountClick}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    clearAccountMenuCloseTimer();
                    setIsAccountMenuOpen(true);
                    requestAnimationFrame(() => {
                      const firstItem = accountMenuRef.current?.querySelector<HTMLElement>(
                        '[role="menuitem"]'
                      );
                      firstItem?.focus();
                    });
                  }
                }}
                aria-haspopup="menu"
                aria-expanded={isAccountMenuOpen}
                aria-controls={accountMenuId}
                aria-describedby={accountStatusText ? accountStatusId : undefined}
                title={isOffline ? 'User Account (Offline Mode)' : 'User Account'}
                className={`relative h-8 w-8 lg:w-auto px-0 lg:px-3 inline-flex items-center justify-center gap-1.5 rounded text-xs font-mono border transition-all cursor-pointer select-none active:scale-95 shadow-2xs focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary ${
                  isOffline
                    ? 'border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/15 font-bold shadow-xs'
                    : activeView === 'account'
                      ? 'border-primary bg-primary/10 text-primary font-bold shadow-xs'
                      : 'border-border bg-card hover:border-primary text-foreground'
                }`}
                aria-label="User Account"
              >
                <UserIcon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isOffline ? 'text-destructive' : 'text-primary'
                  }`}
                />
                <span className="hidden lg:inline font-mono">Account</span>
                {accountStatusText && (
                  <span id={accountStatusId} className="sr-only">
                    {accountStatusText}
                  </span>
                )}
                {isOffline ? (
                  <span
                    data-testid="navbar-offline-dot"
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0 animate-pulse motion-reduce:animate-none"
                  />
                ) : (
                  accountNotificationCount > 0 && (
                    <span
                      data-testid="navbar-fellowship-dot"
                      aria-hidden="true"
                      className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-700 text-white border border-background text-[10px] font-bold leading-none inline-flex items-center justify-center shadow-xs pointer-events-none"
                    >
                      {accountNotificationCount > 9 ? '9+' : accountNotificationCount}
                    </span>
                  )
                )}
              </Link>

              {isAccountMenuOpen && (
                <div
                  id={accountMenuId}
                  key="navbar-account-hover-menu"
                  data-testid="navbar-account-hover-menu"
                  role="menu"
                  aria-label="Account Quick Actions"
                  className="absolute right-0 top-full mt-1.5 w-52 rounded-xl border border-border bg-card shadow-xl p-1.5 z-50 origin-top-right animate-in fade-in zoom-in-95 duration-150"
                >
                    {(profile?.display_name || user) && (
                      <div className="px-2.5 py-2 border-b border-border mb-1">
                        <p className="text-xs font-serif font-bold text-foreground truncate">
                          {profile?.display_name ||
                            (typeof user?.user_metadata?.display_name === 'string'
                              ? user.user_metadata.display_name
                              : 'Scholar')}
                        </p>
                      </div>
                    )}

                    <Link
                      href={ROUTES.ACCOUNT}
                      prefetch={false}
                      role="menuitem"
                      onClick={() => {
                        setIsAccountMenuOpen(false);
                        onAccountNavigate?.();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-foreground hover:bg-muted transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">Account</span>
                      </span>
                      {isEmailUnverified && !isOffline && (
                        <span
                          data-testid="navbar-hover-verify-badge"
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-700 text-white shrink-0"
                          title="Verify your email address"
                        >
                          Verify
                        </span>
                      )}
                    </Link>

                    <Link
                      href={`${ROUTES.ACCOUNT}?tab=symposiums`}
                      prefetch={false}
                      role="menuitem"
                      data-testid="navbar-hover-fellowship-link"
                      onClick={() => setIsAccountMenuOpen(false)}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-foreground hover:bg-muted transition-colors mt-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <Users className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="truncate">
                          {incomingInviteCount > 0 ? 'Invitations' : 'Fellowship'}
                        </span>
                      </span>
                      {incomingInviteCount > 0 && (
                        <span
                          data-testid="navbar-hover-invite-count"
                          className="min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold bg-amber-700 text-white inline-flex items-center justify-center shrink-0"
                        >
                          {incomingInviteCount > 99 ? '99+' : incomingInviteCount}
                        </span>
                      )}
                    </Link>

                    {profile?.is_public && profile?.username && (
                      <Link
                        href={ROUTES.PUBLIC_PROFILE(profile.username)}
                        prefetch={false}
                        role="menuitem"
                        data-testid="navbar-hover-public-profile-link"
                        onClick={() => setIsAccountMenuOpen(false)}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-foreground hover:bg-muted transition-colors mt-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>Public Profile</span>
                      </Link>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      data-testid="navbar-hover-sign-out-button"
                      onClick={async () => {
                        setIsAccountMenuOpen(false);
                        try {
                          await signOut();
                        } catch {
                          // Local client state is cleared in signOut()'s finally block
                        } finally {
                          router.push(ROUTES.HOME);
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-mono text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer mt-0.5 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  </div>
              )}
            </div>
          ) : (
            <Button
              variant={!isOffline && activeView === 'account' ? 'primary' : 'outline'}
              onClick={() => {
                if (isOffline) {
                  router.push(ROUTES.ACCOUNT);
                } else if (signInHref) {
                  router.push(signInHref);
                } else {
                  openAuthModal('sign_in');
                }
              }}
              title={isOffline ? 'Offline Account & Local Settings' : 'Sign In'}
              aria-label={isOffline ? 'Sign In (Offline Mode)' : 'Sign In'}
              className={`h-8 w-8 lg:w-auto px-0 lg:px-3 inline-flex items-center justify-center gap-1.5 font-mono text-xs font-bold ${
                isOffline
                  ? 'border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/15'
                  : ''
              }`}
            >
              <UserIcon
                className={`w-3.5 h-3.5 shrink-0 ${
                  isOffline
                    ? 'text-destructive'
                    : activeView === 'account'
                      ? 'text-primary-foreground'
                      : 'text-primary'
                }`}
              />
              <span className="hidden lg:inline">Sign In</span>
              {isOffline && (
                <span
                  data-testid="navbar-offline-dot"
                  className="w-1.5 h-1.5 rounded-full bg-destructive shrink-0 animate-pulse motion-reduce:animate-none"
                  aria-label="Offline Mode"
                />
              )}
            </Button>
          )}

          {/* 3-Way Universal Theme Switcher (Light -> Sepia -> Dark) */}
          <Button
            variant="ghost"
            size="icon"
            onClick={handleThemeCycle}
            aria-label={`Current theme: ${theme}. Click to switch theme.`}
            className="h-8 w-8 rounded text-muted-foreground hover:text-foreground shrink-0"
          >
            <ThemeIcon theme={theme} className="w-4 h-4" tone="cycle" />
          </Button>

          {/* GitHub Repository Link (Visible on all screens >= 320px without colliding with logo) */}
          <a
            href={SITE_CONFIG.GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View Bookarium repository on GitHub"
            title="View Bookarium repository on GitHub"
            className="hidden min-[320px]:inline-flex items-center justify-center h-8 w-8 ml-0.5 sm:ml-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
          >
            <GithubIcon className="w-4 h-4" />
          </a>
        </div>
      </div>
    </header>
  );
};

const GithubIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
    />
  </svg>
);
