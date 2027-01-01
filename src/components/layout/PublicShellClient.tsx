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
import { initializeTheme } from '@/stores/useThemeStore';
import { installGlobalClientErrorHandlers } from '@/lib/client-error-reporter';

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
