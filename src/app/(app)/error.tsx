'use client';

/**
 * @module src/app/(app)/error
 * @scope Route-level React Error Boundary providing graceful `rounded-3xl` recovery UI, alert `AmbientSanctuaryGlow` wash, and diagnostic fallback.
 */

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import {
  CHUNK_RELOAD_STORAGE_KEY,
  attemptOneTimeChunkReload,
  isChunkLoadError,
  reportClientError,
} from '@/lib/client-error-reporter';

export { CHUNK_RELOAD_STORAGE_KEY, isChunkLoadError };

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
    reportClientError({
      kind: isChunkFault ? 'chunk_load' : 'boundary',
      boundary: 'app-error',
      name: error?.name || 'Error',
      message: error?.message || 'Unexpected rendering fault',
      digest: error?.digest,
    });
    attemptOneTimeChunkReload(error, onReloadPage);
  }, [error, isChunkFault, onReloadPage]);

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="min-h-[70vh] flex items-center justify-center p-6 focus:outline-hidden"
      role="alert"
    >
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
          <Link
            href={ROUTES.HOME}
            prefetch={false}
            className={buttonVariants({
              variant: 'primary',
              isLink: true,
              className: 'w-full sm:w-auto gap-2',
            })}
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Return to Catalog
          </Link>
        </div>
      </div>
    </main>
  );
}

