/**
 * @module src/components/layout/PublicShellClient
 * @scope Minimal `'use client'` island for `(public)` ISR discovery hub layouts synchronizing the visitor's saved theme (`useThemeStore`) and mounting webdriver-filtered Vercel Web Analytics.
 * @invariant Contain zero auth, session, Supabase, or Service Worker logic so static/ISR SEO hub routes stay lean and free of dynamic runtime dependencies; suppress `<Analytics />` beacons when `navigator.webdriver` is true.
 * @rationale Keeping theme synchronization and bot-filtered pageview analytics inside a tiny leaf island lets all 13 public discovery hubs compile as 24h Edge-cached ISR HTML while still respecting returning dark/sepia reader preferences.
 * @adr ADR-080, ADR-092
 */

'use client';

import React, { useEffect } from 'react';
import { Analytics } from '@vercel/analytics/next';
import { initializeTheme, useThemeStore } from '@/stores/useThemeStore';
import { installGlobalClientErrorHandlers } from '@/lib/client-error-reporter';
import { ThemeIcon } from '@/components/ui/ThemeIcon';

export function PublicThemeToggleButton() {
  const theme = useThemeStore((s) => s.theme);
  const cycleTheme = useThemeStore((s) => s.cycleTheme);
  const nextLabel =
    theme === 'light'
      ? 'Switch to Dark theme'
      : theme === 'dark'
        ? 'Switch to Sepia theme'
        : 'Switch to Light theme';

  return (
    <button
      type="button"
      onClick={cycleTheme}
      aria-label={nextLabel}
      title={nextLabel}
      data-testid="public-theme-toggle-btn"
      className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-border bg-card text-foreground hover:border-primary/60 hover:text-primary transition-colors cursor-pointer shrink-0 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
    >
      <ThemeIcon theme={theme} className="w-4 h-4" />
    </button>
  );
}

export function PublicShellClient() {
  useEffect(() => {
    initializeTheme('light');
    return installGlobalClientErrorHandlers();
  }, []);

  return (
    <Analytics
      beforeSend={(event) =>
        typeof navigator !== 'undefined' && navigator.webdriver ? null : event
      }
    />
  );
}
