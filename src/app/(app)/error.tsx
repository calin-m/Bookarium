'use client';

/**
 * @module src/app/(app)/error
 * @scope Route-level React Error Boundary providing graceful `rounded-3xl` recovery UI, alert `AmbientSanctuaryGlow` wash, and diagnostic fallback.
 */

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export const CHUNK_RELOAD_STORAGE_KEY = 'bookarium-chunk-reload-path';

const CHUNK_LOAD_ERROR_PATTERN =
  /Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

export function isChunkLoadError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const errObj = error as { name?: unknown; message?: unknown };
  if (errObj.name === 'ChunkLoadError') return true;
  return typeof errObj.message === 'string' && CHUNK_LOAD_ERROR_PATTERN.test(errObj.message);
}

export interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
  onReloadPage?: () => void;
}

export default function RouteError({ error, reset, onReloadPage }: RouteErrorProps) {
  const isChunkFault = isChunkLoadError(error);
  const isOffline =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' && !navigator.onLine;

  useEffect(() => {
    // Surface boundary exception for diagnostic tracing
    console.error('[AppRouter:FatalBoundary]', error);

    if (!isChunkFault || typeof window === 'undefined') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const currentPath = window.location.pathname || '/';
    try {
      if (window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) !== currentPath) {
        window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, currentPath);
        if (onReloadPage) {
          onReloadPage();
        } else {
          window.location.reload();
        }
      }
    } catch {
      // sessionStorage may be blocked in strict privacy contexts
    }
  }, [error, isChunkFault, onReloadPage]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6" role="alert">
      <div className="relative overflow-hidden max-w-md w-full bg-card border border-border rounded-3xl p-8 text-center space-y-6 shadow-booksaw">
        <AmbientSanctuaryGlow tone="alert" scale="compact" />

        <div className="relative z-10 w-14 h-14 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl font-serif font-bold text-foreground">
            {isChunkFault ? 'Updated Edition Available' : 'A Disturbance in the Library'}
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {isChunkFault
              ? isOffline
                ? 'A newer interface component could not load while offline. Reconnect to the internet and try again.'
                : 'A newer version of Bookarium was deployed while this tab was open. Reload to finish loading this view.'
              : 'The volume or section you requested encountered an unexpected rendering fault.'}
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-muted-foreground/60 break-all">
              Error Digest: {error.digest}
            </p>
          )}
        </div>
        <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Button variant="outline" onClick={() => reset()} className="w-full sm:w-auto gap-2">
            <RotateCcw className="w-4 h-4" />
            Try Again
          </Button>
          <Link href={ROUTES.HOME} prefetch={false} className="w-full sm:w-auto">
            <Button variant="primary" className="w-full gap-2">
              <Home className="w-4 h-4" />
              Return to Catalog
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

