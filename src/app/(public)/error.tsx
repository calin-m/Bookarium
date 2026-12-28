'use client';

/**
 * @module src/app/(public)/error
 * @scope Route-level React Error Boundary for `(public)` ISR discovery hubs providing `rounded-3xl` recovery UI and catalog link.
 */

import React, { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';
import { ROUTES } from '@/config/routes';

export interface PublicRouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function PublicRouteError({ error, reset }: PublicRouteErrorProps) {
  useEffect(() => {
    console.error('[AppRouter:PublicHubBoundary]', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6" role="alert">
      <div className="relative overflow-hidden max-w-md w-full bg-card border border-border rounded-3xl p-8 text-center space-y-6 shadow-booksaw">
        <AmbientSanctuaryGlow tone="alert" scale="compact" />

        <div className="relative z-10 w-14 h-14 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mx-auto">
          <AlertTriangle className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="relative z-10 space-y-2">
          <h1 className="text-2xl font-serif font-bold text-foreground">
            A Disturbance in the Library
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            This discovery collection encountered an unexpected rendering fault.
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
