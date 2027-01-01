import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAccountSessionsManager, clearAccountSessionsCache, TOKEN_REFRESH_SESSIONS_COOLDOWN_MS } from './useAccountSessionsManager';
import type { ActiveUserSession } from '@/lib/session-device-parser';

describe('useAccountSessionsManager', () => {
  const currentSession: ActiveUserSession = {
    id: 'session-cur',
    userAgent: 'Mozilla/5.0 Chrome/120.0 Windows NT 10.0',
    ipAddress: '127.0.0.1',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-02T00:00:00Z',
    refreshedAt: null,
    notAfter: null,
    isCurrent: true,
  };
  const otherSession: ActiveUserSession = {
    ...currentSession,
    id: 'session-other',
    userAgent: 'Mozilla/5.0 Safari/17.0 iPhone',
    isCurrent: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    clearAccountSessionsCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads sessions on security tab, resets on user change, and handles local/other/global/single revocations', async () => {
    const listActiveSessions = vi.fn().mockResolvedValue({
      sessions: [currentSession, otherSession],
      error: null,
    });
    const revokeSession = vi.fn().mockResolvedValue({ error: null });
    const signOutOtherDevices = vi.fn().mockResolvedValue({ error: null });
    const signOut = vi.fn().mockResolvedValue(undefined);
    const onAfterSignOut = vi.fn();

    const { result, rerender } = renderHook(
      ({ userId, activeTab }) =>
        useAccountSessionsManager({
          userId,
          activeTab,
          isOffline: false,
          isPreviewMode: false,
          signOut,
          signOutOtherDevices,
          listActiveSessions,
          revokeSession,
          onAfterSignOut,
        }),
      { initialProps: { userId: 'user-1', activeTab: 'security' } }
    );

    await waitFor(() => {
      expect(result.current.hasLoadedSessions).toBe(true);
    });
    expect(result.current.sessions).toEqual([currentSession, otherSession]);

    await act(async () => {
      await result.current.handleRevokeSession(otherSession);
    });
    expect(revokeSession).toHaveBeenCalledWith('session-other');
    expect(result.current.sessions).toEqual([currentSession]);
    expect(result.current.sessionsSuccess).toBe('Device session revoked.');

    await act(async () => {
      await result.current.handleSignOutOtherDevices();
    });
    expect(signOutOtherDevices).toHaveBeenCalledTimes(1);
    expect(result.current.sessionsSuccess).toBe('Signed out from all other devices.');

    await act(async () => {
      await result.current.handleRevokeSession(currentSession);
    });
    expect(signOut).toHaveBeenCalledWith('local');
    expect(onAfterSignOut).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.handleSignOutAllDevices();
    });
    expect(signOut).toHaveBeenCalledWith('global');

    // Switching user resets session list synchronously
    rerender({ userId: 'user-2', activeTab: 'profile' });
    expect(result.current.sessions).toEqual([]);
    expect(result.current.hasLoadedSessions).toBe(false);
    expect(result.current.sessionsSuccess).toBeNull();
  });

  it('reloads automatically on broadcast and auth-token-refreshed events and handles RPC failures', async () => {
    const listActiveSessions = vi.fn().mockResolvedValue({
      sessions: [],
      error: new Error('RPC offline'),
      isRpcUnavailable: true,
    });
    const revokeSession = vi
      .fn()
      .mockResolvedValue({ error: new Error('Session already ended') });

    const { result } = renderHook(() =>
      useAccountSessionsManager({
        userId: 'user-1',
        activeTab: 'security',
        isOffline: false,
        isPreviewMode: false,
        listActiveSessions,
        revokeSession,
      })
    );

    await waitFor(() => {
      expect(result.current.hasLoadedSessions).toBe(true);
    });
    expect(result.current.isSessionsRpcUnavailable).toBe(true);
    expect(result.current.sessionsError).toBe('RPC offline');

    const callCountBeforeEvent = listActiveSessions.mock.calls.length;
    const origDateNow = Date.now;
    Date.now = () => origDateNow() + TOKEN_REFRESH_SESSIONS_COOLDOWN_MS + 100;
    try {
      await act(async () => {
        window.dispatchEvent(new Event('bookarium:auth-token-refreshed'));
      });
    } finally {
      Date.now = origDateNow;
    }
    await waitFor(() => {
      expect(listActiveSessions.mock.calls.length).toBeGreaterThan(callCountBeforeEvent);
    });

    listActiveSessions.mockResolvedValue({
      sessions: [],
      error: null,
      isRpcUnavailable: false,
    });
    const callCountBeforeRevoke = listActiveSessions.mock.calls.length;
    await act(async () => {
      await result.current.handleRevokeSession(otherSession);
    });
    expect(result.current.sessionsError).toBe('Session already ended');
    await waitFor(() => {
      expect(listActiveSessions.mock.calls.length).toBeGreaterThan(callCountBeforeRevoke);
    });
  });

  it('ignores slow sessions responses from a previous userId even when staying on the security tab', async () => {
    let resolveUser1!: (val: { sessions: ActiveUserSession[]; error: null }) => void;
    const listActiveSessions = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<{ sessions: ActiveUserSession[]; error: null }>((resolve) => {
            resolveUser1 = resolve;
          })
      )
      .mockResolvedValueOnce({ sessions: [otherSession], error: null });

    const { result, rerender } = renderHook(
      ({ userId }) =>
        useAccountSessionsManager({
          userId,
          activeTab: 'security',
          isOffline: false,
          isPreviewMode: false,
          listActiveSessions,
        }),
      { initialProps: { userId: 'user-1' } }
    );

    await waitFor(() => expect(listActiveSessions).toHaveBeenCalledTimes(1));

    // Switch user while staying on 'security' before user-1 resolves
    rerender({ userId: 'user-2' });
    await waitFor(() => {
      expect(result.current.sessions).toEqual([otherSession]);
    });

    // Late resolution for user-1 must not overwrite user-2's session list
    await act(async () => {
      resolveUser1({ sessions: [currentSession], error: null });
    });
    expect(result.current.sessions).toEqual([otherSession]);
  });

  it('Batch A (SEC-2, SEC-12): surfaces error, skips onAfterSignOut, and evicts sessionsCache when signOut(global) rejects', async () => {
    const listActiveSessions = vi.fn().mockResolvedValue({
      sessions: [currentSession, otherSession],
      error: null,
    });
    const signOut = vi
      .fn()
      .mockRejectedValueOnce(new Error('Signed out locally; global revoke failed'));
    const onAfterSignOut = vi.fn();
    const onGlobalSignOutError = vi.fn();

    const { result } = renderHook(() =>
      useAccountSessionsManager({
        userId: 'user-sec2',
        activeTab: 'security',
        isOffline: false,
        isPreviewMode: false,
        signOut,
        listActiveSessions,
        onAfterSignOut,
        onGlobalSignOutError,
      })
    );

    await waitFor(() => {
      expect(result.current.hasLoadedSessions).toBe(true);
    });
    expect(listActiveSessions).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.handleSignOutAllDevices();
    });

    expect(signOut).toHaveBeenCalledWith('global');
    expect(result.current.sessionsError).toBe('Signed out locally; global revoke failed');
    expect(onGlobalSignOutError).toHaveBeenCalledWith('Signed out locally; global revoke failed');
    expect(onAfterSignOut).not.toHaveBeenCalled();

    // Cache was evicted on failure, so a non-bypass reload hits listActiveSessions again
    const { result: reloaded } = renderHook(() =>
      useAccountSessionsManager({
        userId: 'user-sec2',
        activeTab: 'security',
        isOffline: false,
        isPreviewMode: false,
        listActiveSessions,
      })
    );
    await waitFor(() => {
      expect(reloaded.current.hasLoadedSessions).toBe(true);
    });
    expect(listActiveSessions).toHaveBeenCalledTimes(2);
  });

  it('serves cached sessions across remounts without refetching when bypassCache is false', async () => {
    const listActiveSessions = vi.fn().mockResolvedValue({
      sessions: [currentSession],
      error: null,
    });
    const first = renderHook(() =>
      useAccountSessionsManager({
        userId: 'user-cache-hit',
        activeTab: 'security',
        isOffline: false,
        isPreviewMode: false,
        signOut: vi.fn(),
        listActiveSessions,
      })
    );
    await waitFor(() => expect(first.result.current.hasLoadedSessions).toBe(true));
    expect(listActiveSessions).toHaveBeenCalledTimes(1);
    first.unmount();

    const second = renderHook(() =>
      useAccountSessionsManager({
        userId: 'user-cache-hit',
        activeTab: 'security',
        isOffline: false,
        isPreviewMode: false,
        signOut: vi.fn(),
        listActiveSessions,
      })
    );
    await waitFor(() => expect(second.result.current.hasLoadedSessions).toBe(true));
    expect(listActiveSessions).toHaveBeenCalledTimes(1);
    expect(second.result.current.sessions).toEqual([currentSession]);
  });
});
