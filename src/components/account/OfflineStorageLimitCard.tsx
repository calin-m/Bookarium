'use client';

/**
 * @module src/components/account/OfflineStorageLimitCard
 * @scope Shared device-local IndexedDB storage quota & persistence card displaying exact `offline_books` usage, MB/GB/Browser Limit presets, separate browsing cover-cache / app-shell delta notes, and `navigator.storage.persist()` eviction protection.
 * @invariant Render all `OFFLINE_STORAGE_LIMIT_PRESETS` (`100 | 250 | 500 | 1024 | 2048 | null`, prepending legacy `50` only when actively persisted), format MB vs. GB cleanly via `formatOfflineStorageLimit` and `formatOfflineStorageBytes`, expose a `role="progressbar"` quota utilization bar when a numeric limit is active (`bg-destructive` `>= 95%`, `bg-warning` `>= 80%`, `bg-primary` `< 80%`), disclose non-counted browser cache deltas when `browserUsageBytes - offlineUsageBytes >= 0.1 MiB`, and expose interactive `Protect Storage` persistence upgrade when `isStoragePersisted === false` with `role="status"` feedback if the browser denies or skips persistence.
 * @rationale Sharing one presentational card across `AccountPreferencesSection` and online `AccountGuestWorkspace` eliminates JSX drift and clarifies exact `offline_books` limits vs. browser-wide origin caches.
 * @adr ADR-080, ADR-089
 */

import React, { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
  OFFLINE_STORAGE_LIMIT_PRESETS,
  formatOfflineStorageBytes,
  formatOfflineStorageLimit,
  type OfflineStorageLimitPreset,
} from '@/stores/usePreferencesStore';

const MIN_BROWSER_CACHE_DELTA_BYTES = 0.1 * 1024 * 1024;
const BYTES_PER_MIB = 1024 * 1024;

export interface OfflineStorageLimitCardProps {
  offlineStorageLimitMb?: OfflineStorageLimitPreset;
  onOfflineStorageLimitChange: (limit: OfflineStorageLimitPreset) => void;
  offlineUsageBytes?: number;
  offlineBookCount?: number;
  browserUsageBytes?: number | null;
  isStoragePersisted?: boolean | null;
  onRequestPersistentStorage?: () => Promise<boolean | null>;
  className?: string;
}

/**
 * Device-local offline book quota selector, cover-cache delta indicator, and persistence badge.
 */
export const OfflineStorageLimitCard: React.FC<OfflineStorageLimitCardProps> = ({
  offlineStorageLimitMb = DEFAULT_OFFLINE_STORAGE_LIMIT_MB,
  onOfflineStorageLimitChange,
  offlineUsageBytes = 0,
  offlineBookCount = 0,
  browserUsageBytes = null,
  isStoragePersisted = null,
  onRequestPersistentStorage,
  className = 'bg-card border border-border rounded-3xl p-5 sm:p-6 lg:p-8 shadow-xs space-y-4',
}) => {
  const [isRequestingPersist, setIsRequestingPersist] = useState(false);
  const [persistDenied, setPersistDenied] = useState(false);

  const safeUsageBytes =
    typeof offlineUsageBytes === 'number' && Number.isFinite(offlineUsageBytes) && offlineUsageBytes > 0
      ? offlineUsageBytes
      : 0;
  const renderedPresets =
    offlineStorageLimitMb === 50
      ? ([50, ...OFFLINE_STORAGE_LIMIT_PRESETS] as const)
      : OFFLINE_STORAGE_LIMIT_PRESETS;

  const limitBytes =
    typeof offlineStorageLimitMb === 'number' && offlineStorageLimitMb > 0
      ? offlineStorageLimitMb * BYTES_PER_MIB
      : null;
  const usagePercent =
    limitBytes !== null
      ? Math.min(100, Math.round((safeUsageBytes / limitBytes) * 100))
      : null;
  const progressBarToneClass =
    usagePercent !== null && usagePercent >= 95
      ? 'bg-destructive'
      : usagePercent !== null && usagePercent >= 80
        ? 'bg-warning'
        : 'bg-primary';

  const separateBrowserCacheBytes =
    typeof browserUsageBytes === 'number' && Number.isFinite(browserUsageBytes)
      ? Math.max(0, browserUsageBytes - safeUsageBytes)
      : 0;
  const showBrowserCacheDelta = separateBrowserCacheBytes >= MIN_BROWSER_CACHE_DELTA_BYTES;
  const showPersistDenied = persistDenied && isStoragePersisted !== true;

  const handleRequestPersist = async () => {
    if (!onRequestPersistentStorage || isRequestingPersist) return;
    setIsRequestingPersist(true);
    setPersistDenied(false);
    try {
      const granted = await onRequestPersistentStorage();
      if (granted !== true) {
        setPersistDenied(true);
      }
    } finally {
      setIsRequestingPersist(false);
    }
  };

  return (
    <div data-testid="offline-storage-limit-panel" className={className}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-serif font-bold text-foreground">
            Offline Storage Limit (This Device)
          </h3>
          <p className="text-xs font-sans text-muted-foreground mt-0.5">
            Caps how much IndexedDB space saved offline books, embedded covers, and archives may occupy on this browser without affecting other devices.
          </p>
        </div>
        <span className="text-xs font-mono text-muted-foreground shrink-0">
          {formatOfflineStorageBytes(safeUsageBytes)} /{' '}
          {formatOfflineStorageLimit(offlineStorageLimitMb)} ({offlineBookCount}{' '}
          {offlineBookCount === 1 ? 'volume' : 'volumes'})
        </span>
      </div>

      {usagePercent !== null && (
        <div
          role="progressbar"
          data-testid="offline-storage-progress-bar"
          aria-label="Offline storage usage"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={usagePercent}
          className="h-2 w-full rounded-full bg-muted overflow-hidden"
        >
          <div
            className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${progressBarToneClass}`}
            style={{ width: `${usagePercent}%` }}
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Offline storage limit">
        {renderedPresets.map((preset) => {
          const isSelected = offlineStorageLimitMb === preset;
          const label = formatOfflineStorageLimit(preset);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={isSelected}
              data-testid={`offline-limit-preset-${preset ?? 'unlimited'}`}
              onClick={() => onOfflineStorageLimitChange(preset)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-primary/10 border-primary text-primary shadow-xs'
                  : 'bg-muted/30 border-border hover:bg-muted text-muted-foreground'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {(showBrowserCacheDelta || isStoragePersisted !== null || showPersistDenied) && (
        <div className="pt-2 border-t border-border/60 space-y-2 text-[11px] font-sans text-muted-foreground">
          {showBrowserCacheDelta && (
            <p data-testid="offline-browser-cache-delta">
              Browsing cover cache &amp; offline app shell: +
              {formatOfflineStorageBytes(separateBrowserCacheBytes)} (not counted against your book limit)
            </p>
          )}

          {isStoragePersisted === true && (
            <p
              data-testid="persistent-storage-badge"
              className="inline-flex items-center gap-1.5 text-success font-mono font-semibold"
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Protected from browser auto-eviction</span>
            </p>
          )}

          {isStoragePersisted === false && (
            <div
              data-testid="best-effort-storage-notice"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <p className="flex items-start gap-1.5 leading-relaxed">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400 sepia:text-amber-300" />
                <span>
                  Best-effort browser storage — install as a Home Screen PWA on Safari to prevent 7-day eviction
                </span>
              </p>
              {onRequestPersistentStorage && (
                <button
                  type="button"
                  data-testid="request-persistent-storage-btn"
                  disabled={isRequestingPersist}
                  onClick={() => {
                    void handleRequestPersist();
                  }}
                  className="shrink-0 self-start sm:self-auto px-2.5 py-1 rounded-lg border border-border bg-muted/40 hover:bg-muted text-foreground font-mono text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isRequestingPersist ? 'Requesting...' : 'Protect Storage'}
                </button>
              )}
            </div>
          )}

          {showPersistDenied && (
            <p
              role="status"
              data-testid="persistent-storage-denied-notice"
              className="flex items-start gap-1.5 leading-relaxed text-amber-800 dark:text-amber-300 sepia:text-amber-300"
            >
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Your browser kept best-effort storage for now. Bookmarking Bookarium or installing it as a Home Screen PWA can help protect offline books from eviction.
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
};
