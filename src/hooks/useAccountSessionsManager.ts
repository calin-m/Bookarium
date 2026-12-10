'use client';

/**
 * @module src/hooks/useAccountSessionsManager
 * @scope Headless active-device session manager handling initial Security-tab loading, cross-tab `BroadcastChannel('bookarium-sessions-sync')` + `bookarium:auth-token-refreshed` synchronization, sequence-guarded session refreshes, and local/other/global/single-session revocation.
 * @invariant Reset all transient session lists and error/success state synchronously on account switches (`currentUserId !== prevSessionUserId`), sequence async reloads behind `sessionsRequestIdRef` + `latestUserIdRef` + `isMountedRef` (bumping `sessionsRequestIdRef` cleanly when `currentUserId` changes so post-sign-out responses are discarded), suppress fetches and mutations when `isOffline` or `isPreviewMode`, and clean up `BroadcastChannel` and window listeners cleanly on unmount or tab change.
 * @rationale Separating session lifecycle orchestration from password, identity, and deletion controls keeps both `useAccountSecurityActions` and `useAccountSessionsManager` focused, readable, and independently testable.
 * @adr ADR-005, ADR-072, ADR-073
 */

import { useState, useEffect, useCallback, useRef, useId } from 'react';
import type { ActiveUserSession } from '@/lib/session-device-parser';

const SESSIONS_BROADCAST_CHANNEL = 'bookarium-sessions-sync';

function broadcastSessionsChanged(
  activeChannel: BroadcastChannel | null,
  userId: string | null,
  senderId: string
): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return;
  }
  const payload = { type: 'sessions-changed', userId, senderId };
  try {
    if (activeChannel) {
      activeChannel.postMessage(payload);
      return;
    }
    const channel = new BroadcastChannel(SESSIONS_BROADCAST_CHANNEL);
    channel.postMessage(payload);
    channel.close();
  } catch {
    // Non-blocking fallback when BroadcastChannel is restricted
  }
}

export interface UseAccountSessionsManagerParams {
  userId: string | null;
  activeTab: string;
  isOffline: boolean;
  isPreviewMode: boolean;
  signOut?: (scope?: 'local' | 'global') => Promise<void>;
  signOutOtherDevices?: () => Promise<{ error: Error | null }>;
  listActiveSessions?: () => Promise<{
    sessions: ActiveUserSession[];
    error: Error | null;
    isRpcUnavailable?: boolean;
  }>;
  revokeSession?: (sessionId: string) => Promise<{ error: Error | null }>;
  onAfterSignOut?: () => void;
}

export function useAccountSessionsManager({
  userId: currentUserId,
  activeTab,
  isOffline,
  isPreviewMode,
  signOut,
  signOutOtherDevices,
  listActiveSessions,
  revokeSession,
  onAfterSignOut,
}: UseAccountSessionsManagerParams) {
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [prevSessionUserId, setPrevSessionUserId] = useState<string | null>(currentUserId);
  const [sessions, setSessions] = useState<ActiveUserSession[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [hasLoadedSessions, setHasLoadedSessions] = useState(false);
  const [isSessionsRpcUnavailable, setIsSessionsRpcUnavailable] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [sessionsSuccess, setSessionsSuccess] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [isSigningOutScope, setIsSigningOutScope] = useState<'local' | 'others' | 'global' | null>(
    null
  );
  const [isSignOutAllModalOpen, setIsSignOutAllModalOpen] = useState(false);

  if (currentUserId !== prevSessionUserId) {
    setPrevSessionUserId(currentUserId);
    setSessions([]);
    setIsLoadingSessions(false);
    setHasLoadedSessions(false);
    setIsSessionsRpcUnavailable(false);
    setSessionsError(null);
    setSessionsSuccess(null);
    setRevokingSessionId(null);
    setIsSigningOutScope(null);
    setIsSignOutAllModalOpen(false);
  }

  const sessionsRequestIdRef = useRef(0);
  const latestUserIdRef = useRef(currentUserId);
  useEffect(() => {
    if (latestUserIdRef.current !== currentUserId) {
      latestUserIdRef.current = currentUserId;
      sessionsRequestIdRef.current += 1;
    }
  }, [currentUserId]);

  const reloadActiveSessions = useCallback(
    async (preserveError = false, isCancelled?: () => boolean) => {
      if (
        !currentUserId ||
        isOffline ||
        isPreviewMode ||
        !listActiveSessions ||
        isCancelled?.() ||
        !isMountedRef.current
      ) {
        return;
      }

      const requestId = ++sessionsRequestIdRef.current;
      const isStale = () =>
        Boolean(
          isCancelled?.() ||
            !isMountedRef.current ||
            latestUserIdRef.current !== currentUserId ||
            requestId !== sessionsRequestIdRef.current
        );

      setIsLoadingSessions(true);
      if (!preserveError) {
        setSessionsError(null);
      }

      try {
        const res = await listActiveSessions();
        if (isStale()) return;
        setSessions(Array.isArray(res?.sessions) ? res.sessions : []);
        setHasLoadedSessions(true);
        setIsSessionsRpcUnavailable(Boolean(res?.isRpcUnavailable));
        if (res?.error) {
          setSessionsError(res.error.message || 'Unable to load active device sessions.');
        }
      } catch (err: unknown) {
        if (isStale()) return;
        setHasLoadedSessions(true);
        setSessionsError(
          err instanceof Error ? err.message : 'Unable to load active device sessions.'
        );
      } finally {
        if (!isStale()) {
          setIsLoadingSessions(false);
        }
      }
    },
    [currentUserId, isOffline, isPreviewMode, listActiveSessions]
  );

  const refreshActiveSessions = useCallback(
    () => reloadActiveSessions(false),
    [reloadActiveSessions]
  );

  const sessionsSyncSenderId = useId();
  const sessionsSyncChannelRef = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    if (
      !currentUserId ||
      activeTab !== 'security' ||
      isOffline ||
      isPreviewMode ||
      !listActiveSessions ||
      hasLoadedSessions
    ) {
      return;
    }

    let cancelled = false;
    Promise.resolve().then(() => reloadActiveSessions(false, () => cancelled));

    return () => {
      cancelled = true;
    };
  }, [
    currentUserId,
    activeTab,
    isOffline,
    isPreviewMode,
    listActiveSessions,
    hasLoadedSessions,
    reloadActiveSessions,
  ]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !currentUserId ||
      activeTab !== 'security' ||
      isOffline ||
      isPreviewMode ||
      !listActiveSessions
    ) {
      sessionsSyncChannelRef.current = null;
      return;
    }

    const handleTokenRefreshed = () => {
      void refreshActiveSessions();
    };
    window.addEventListener('bookarium:auth-token-refreshed', handleTokenRefreshed);

    let channel: BroadcastChannel | null = null;
    const handleBroadcastMessage = (event: MessageEvent) => {
      const payload = event?.data as
        | { type?: unknown; userId?: unknown; senderId?: unknown }
        | undefined;
      if (payload?.type !== 'sessions-changed') return;
      if (payload.senderId === sessionsSyncSenderId) return;
      if (typeof payload.userId === 'string' && payload.userId !== currentUserId) return;
      void refreshActiveSessions();
    };

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SESSIONS_BROADCAST_CHANNEL);
        sessionsSyncChannelRef.current = channel;
        channel.addEventListener('message', handleBroadcastMessage);
      } catch {
        channel = null;
        sessionsSyncChannelRef.current = null;
      }
    }

    return () => {
      window.removeEventListener('bookarium:auth-token-refreshed', handleTokenRefreshed);
      if (channel) {
        if (sessionsSyncChannelRef.current === channel) {
          sessionsSyncChannelRef.current = null;
        }
        try {
          channel.removeEventListener('message', handleBroadcastMessage);
          channel.close();
        } catch {
          // Non-blocking cleanup
        }
      }
    };
  }, [
    currentUserId,
    activeTab,
    isOffline,
    isPreviewMode,
    listActiveSessions,
    refreshActiveSessions,
    sessionsSyncSenderId,
  ]);

  const handleSignOutThisBrowser = async () => {
    if (!signOut || isSigningOutScope) return;
    setIsSigningOutScope('local');
    setSessionsError(null);
    setSessionsSuccess(null);

    try {
      await signOut('local');
      onAfterSignOut?.();
    } catch (err: unknown) {
      setSessionsError(
        err instanceof Error ? err.message : 'Failed to sign out from this browser.'
      );
    } finally {
      setIsSigningOutScope(null);
    }
  };

  const handleSignOutOtherDevices = async () => {
    if (!signOutOtherDevices || isSigningOutScope || isOffline) return;
    setIsSigningOutScope('others');
    setSessionsError(null);
    setSessionsSuccess(null);

    try {
      const { error } = await signOutOtherDevices();
      if (error) {
        setSessionsError(error.message || 'Failed to sign out other devices.');
        return;
      }
      setSessions((prev) => prev.filter((item) => item.isCurrent));
      setSessionsSuccess('Signed out from all other devices.');
      broadcastSessionsChanged(
        sessionsSyncChannelRef.current,
        currentUserId,
        sessionsSyncSenderId
      );
    } catch (err: unknown) {
      setSessionsError(err instanceof Error ? err.message : 'Failed to sign out other devices.');
    } finally {
      setIsSigningOutScope(null);
    }
  };

  const handleSignOutAllDevices = async () => {
    if (!signOut || isSigningOutScope || isOffline) return;
    setIsSignOutAllModalOpen(false);
    setIsSigningOutScope('global');
    setSessionsError(null);
    setSessionsSuccess(null);

    try {
      await signOut('global');
      onAfterSignOut?.();
    } catch (err: unknown) {
      setSessionsError(err instanceof Error ? err.message : 'Failed to sign out all devices.');
    } finally {
      setIsSigningOutScope(null);
    }
  };

  const handleRevokeSession = async (session: ActiveUserSession) => {
    if (revokingSessionId || isSigningOutScope) return;
    if (session.isCurrent) {
      await handleSignOutThisBrowser();
      return;
    }
    if (!revokeSession || isOffline) return;

    setRevokingSessionId(session.id);
    setSessionsError(null);
    setSessionsSuccess(null);

    try {
      const { error } = await revokeSession(session.id);
      if (error) {
        setSessionsError(error.message || 'Failed to revoke device session.');
        if (error.message.toLowerCase().includes('already ended')) {
          void reloadActiveSessions(true);
        }
        return;
      }
      setSessions((prev) => prev.filter((item) => item.id !== session.id));
      setSessionsSuccess('Device session revoked.');
      broadcastSessionsChanged(
        sessionsSyncChannelRef.current,
        currentUserId,
        sessionsSyncSenderId
      );
    } catch (err: unknown) {
      setSessionsError(err instanceof Error ? err.message : 'Failed to revoke device session.');
    } finally {
      setRevokingSessionId(null);
    }
  };

  return {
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
  };
}
