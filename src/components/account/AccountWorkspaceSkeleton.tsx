'use client';

/**
 * @module src/components/account/AccountWorkspaceSkeleton
 * @scope Layout-matched loading placeholder for the 4-tab Scholar Account Hub (`account-dashboard-skeleton` during session hydration and `account-suspense-skeleton` with optional outer chrome during React Suspense).
 * @invariant Preserve `role="status"`, accessible label, `includeChrome` toggle, and exact `data-testid={testId}` forwarding.
 * @rationale Moving the static skeleton markup out of `account/page.tsx` keeps the route shell focused on tabs, recovery verification, and layout composition.
 * @adr ADR-072, ADR-080
 */

import React from 'react';
import { Skeleton } from '@/components/ui/Skeleton';

export interface AccountWorkspaceSkeletonProps {
  includeChrome?: boolean;
  testId: string;
}

export function AccountWorkspaceSkeleton({
  includeChrome = false,
  testId,
}: AccountWorkspaceSkeletonProps) {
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
      <main
        id="main-content"
        tabIndex={-1}
        className="flex-1 w-full max-w-7xl mx-auto pt-8 pb-24 px-4 sm:px-6 lg:px-8 focus:outline-hidden"
      >
        {body}
      </main>
    </div>
  );
}
