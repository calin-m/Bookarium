import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  useAccountSecurityActions,
  useEmailVerificationResend,
} from './useAccountSecurityActions';
import { clearAccountSessionsCache } from '@/hooks/useAccountSessionsManager';
import type { User } from '@supabase/supabase-js';
import type { ActiveUserSession } from '@/lib/session-device-parser';

describe('useAccountSecurityActions', () => {
  beforeEach(() => {
    clearAccountSessionsCache();
  });

  const mockUser = {
    id: 'user-1',
    email: 'scholar@bookarium.test',
    user_metadata: { display_name: 'Initial Scholar' },
  } as unknown as User;

  it('manages password validation/updates, verification resend, and account deletion state', async () => {
    const updatePassword = vi.fn().mockResolvedValue({ error: null });
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });
    const requestAccountDeletion = vi.fn().mockResolvedValue({ error: null });
    const resendVerificationEmail = vi.fn().mockResolvedValue({ error: null });
    const onClearRecoveryParam = vi.fn();

    const { result } = renderHook(() =>
      useAccountSecurityActions({
        user: mockUser,
        isRecoveryMode: false,
        onClearRecoveryParam,
        updatePassword,
        resetPasswordForEmail,
        requestAccountDeletion,
        resendVerificationEmail,
      })
    );

    // Password mismatch validation
    act(() => {
      result.current.setNewPassword('StrongPass123!');
      result.current.setConfirmPassword('Mismatch123!');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(result.current.passwordError).toBe('Passwords do not match.');

    // Generate strong password & update with currentPassword
    act(() => {
      result.current.generateStrongPassword();
      result.current.setCurrentPassword('OldPass123!');
    });
    const generatedPassword = result.current.newPassword;
    expect(generatedPassword.length).toBeGreaterThanOrEqual(12);
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(updatePassword).toHaveBeenCalledWith(generatedPassword, 'OldPass123!');
    expect(result.current.passwordSuccess).toBe(true);
    expect(result.current.passwordSuccessMessage).toBe(
      'Password updated successfully. Other active sessions have been signed out.'
    );
    expect(onClearRecoveryParam).toHaveBeenCalled();

    // Resend verification & password reset emails
    await act(async () => {
      await result.current.handleResendVerification();
      await result.current.handleRequestPasswordReset();
    });
    expect(resendVerificationEmail).toHaveBeenCalledWith('scholar@bookarium.test');
    expect(resetPasswordForEmail).toHaveBeenCalledWith('scholar@bookarium.test');

    // Account deletion modal lifecycle
    act(() => {
      result.current.setIsDeleteModalOpen(true);
    });
    expect(result.current.isDeleteModalOpen).toBe(true);

    await act(async () => {
      await result.current.handleRequestDeletion();
    });
    expect(requestAccountDeletion).toHaveBeenCalled();
    expect(result.current.deletionEmailSent).toBe(true);

    act(() => {
      result.current.closeDeleteModal();
    });
    expect(result.current.isDeleteModalOpen).toBe(false);
    expect(result.current.deletionEmailSent).toBe(false);
  });

  it('enforces password validation rules, supports recovery mode without currentPassword, and propagates action errors', async () => {
    const updatePassword = vi
      .fn()
      .mockResolvedValueOnce({ error: new Error('Invalid recovery token') })
      .mockResolvedValueOnce({ error: null, otherSessionsRevoked: false });
    const resetPasswordForEmail = vi
      .fn()
      .mockResolvedValue({ error: new Error('Rate limit exceeded') });
    const requestAccountDeletion = vi
      .fn()
      .mockResolvedValue({ error: new Error('Deletion service unavailable') });
    const resendVerificationEmail = vi
      .fn()
      .mockResolvedValue({ error: new Error('Verification email throttled') });
    const onClearRecoveryParam = vi.fn();
    const clearPasswordRecovery = vi.fn();

    const { result, rerender } = renderHook(
      (props: { isRecoveryMode: boolean }) =>
        useAccountSecurityActions({
          user: mockUser,
          isRecoveryMode: props.isRecoveryMode,
          onClearRecoveryParam,
          clearPasswordRecovery,
          updatePassword,
          resetPasswordForEmail,
          requestAccountDeletion,
          resendVerificationEmail,
        }),
      { initialProps: { isRecoveryMode: false } }
    );

    // 1. Short password rejection (< 8 chars)
    act(() => {
      result.current.setNewPassword('1234567');
      result.current.setConfirmPassword('1234567');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(result.current.passwordError).toBe('Password must be at least 8 characters long.');

    // 2. Missing currentPassword when not in recovery mode
    act(() => {
      result.current.setNewPassword('ValidNewPass123!');
      result.current.setConfirmPassword('ValidNewPass123!');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(result.current.passwordError).toBe(
      'Please enter your current password, or send a reset link to your email.'
    );

    // 3. Identical newPassword and currentPassword rejection
    act(() => {
      result.current.setCurrentPassword('ValidNewPass123!');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(result.current.passwordError).toBe(
      'New password must be different from your current password.'
    );

    // 4. Recovery mode bypasses currentPassword requirement and calls updatePassword(newPassword) with 1 arg
    rerender({ isRecoveryMode: true });
    act(() => {
      result.current.setCurrentPassword('');
      result.current.setNewPassword('RecoveryPass123!');
      result.current.setConfirmPassword('RecoveryPass123!');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(updatePassword).toHaveBeenCalledWith('RecoveryPass123!');
    expect(result.current.passwordError).toBe('Invalid recovery token');

    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(result.current.passwordSuccess).toBe(true);
    expect(result.current.passwordSuccessMessage).toContain('could not sign out your other devices');
    expect(clearPasswordRecovery).toHaveBeenCalledTimes(1);

    // 5. Error propagation across verification, reset, and deletion actions
    await act(async () => {
      await result.current.handleResendVerification();
      await result.current.handleRequestPasswordReset();
      await result.current.handleRequestDeletion();
    });
    expect(result.current.resendError).toBe('Verification email throttled');
    expect(result.current.resetEmailError).toBe('Rate limit exceeded');
    expect(result.current.deleteError).toBe('Deletion service unavailable');
  });

  it('handles cooldown timers, clipboard password copy, unauthenticated guard clauses, and unexpected exceptions', async () => {
    vi.useFakeTimers();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    });

    const updatePassword = vi.fn().mockRejectedValueOnce(new Error('Crash'));
    const resetPasswordForEmail = vi.fn().mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new Error('Crash'));
    const requestAccountDeletion = vi.fn().mockRejectedValueOnce(new Error('Crash'));
    const resendVerificationEmail = vi.fn().mockResolvedValueOnce({ error: null }).mockRejectedValueOnce(new Error('Crash'));

    // 1. Unauthenticated guards (user: null)
    const { result: unauthResult } = renderHook(() =>
      useAccountSecurityActions({
        user: null,
        isRecoveryMode: false,
        onClearRecoveryParam: vi.fn(),
        updatePassword,
        resetPasswordForEmail,
        requestAccountDeletion,
        resendVerificationEmail,
      })
    );

    await act(async () => {
      await unauthResult.current.handleResendVerification();
      await unauthResult.current.handleRequestPasswordReset();
      await unauthResult.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      await unauthResult.current.handleRequestDeletion();
    });
    expect(updatePassword).not.toHaveBeenCalled();

    // 2. Cooldown timers and clipboard copy with authenticated user
    const { result } = renderHook(() =>
      useAccountSecurityActions({
        user: mockUser,
        isRecoveryMode: true,
        onClearRecoveryParam: vi.fn(),
        updatePassword,
        resetPasswordForEmail,
        requestAccountDeletion,
        resendVerificationEmail,
      })
    );

    act(() => {
      result.current.generateStrongPassword();
    });
    expect(writeTextMock).toHaveBeenCalledTimes(1);
    expect(result.current.copiedPassword).toBe(true);

    await act(async () => {
      await result.current.handleResendVerification();
      await result.current.handleRequestPasswordReset();
    });

    expect(result.current.resendSuccess).toBe(true);
    expect(result.current.resendCooldown).toBe(60);
    expect(result.current.resetCooldown).toBe(60);

    // Advance timers by 5 seconds to trigger interval ticks and timeout resets
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    expect(result.current.copiedPassword).toBe(false);
    expect(result.current.resendSuccess).toBe(false);
    expect(result.current.resendCooldown).toBe(55);
    expect(result.current.resetCooldown).toBe(55);

    // Drain remaining cooldown and test catch blocks
    act(() => {
      vi.advanceTimersByTime(55000);
    });
    expect(result.current.resendCooldown).toBe(0);
    expect(result.current.resetCooldown).toBe(0);

    await act(async () => {
      await result.current.handleResendVerification();
      await result.current.handleRequestPasswordReset();
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
      await result.current.handleRequestDeletion();
    });

    expect(result.current.resendError).toContain('Failed to resend');
    expect(result.current.resetEmailError).toContain('Failed to send');
    expect(result.current.passwordError).toContain('unexpected error');
    expect(result.current.deleteError).toContain('unexpected error');

    vi.useRealTimers();
  });

  it('resolves Google-only vs dual-identity states, allows password creation without currentPassword, and handles link/unlink actions', async () => {
    const updatePassword = vi.fn().mockResolvedValue({ error: null });
    const linkOAuthIdentity = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Link failed') })
      .mockRejectedValueOnce(new Error('Network crash'));
    const unlinkOAuthIdentity = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Unlink failed') })
      .mockRejectedValueOnce(new Error('Network crash'));

    // 1. Google-only user (hasGoogleIdentity = true, hasPasswordIdentity = false, canUnlinkGoogle = false)
    const googleOnlyUser = {
      id: 'u-google',
      email: 'scholar@gmail.com',
      identities: [
        {
          id: 'id-google',
          provider: 'google',
          identity_data: { email: 'scholar@gmail.com' },
        },
      ],
      app_metadata: { provider: 'google', providers: ['google'] },
    } as never;

    const { result, rerender } = renderHook(
      ({ activeUser }) =>
        useAccountSecurityActions({
          user: activeUser,
          isRecoveryMode: false,
          onClearRecoveryParam: vi.fn(),
          updatePassword,
          resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
          requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
          resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
          linkOAuthIdentity,
          unlinkOAuthIdentity,
        }),
      { initialProps: { activeUser: googleOnlyUser } }
    );

    expect(result.current.hasGoogleIdentity).toBe(true);
    expect(result.current.hasPasswordIdentity).toBe(false);
    expect(result.current.canUnlinkGoogle).toBe(false);
    expect(result.current.googleIdentityEmail).toBe('scholar@gmail.com');

    // Anti-lockout guard on handleUnlinkGoogle when !canUnlinkGoogle
    await act(async () => {
      await result.current.handleUnlinkGoogle();
    });
    expect(result.current.identityError).toContain('Set an account password first');
    expect(unlinkOAuthIdentity).not.toHaveBeenCalled();

    // Setting password without currentPassword succeeds for Google-only user
    act(() => {
      result.current.setNewPassword('NewStrongPass123!');
      result.current.setConfirmPassword('NewStrongPass123!');
    });
    await act(async () => {
      await result.current.handleUpdatePassword({
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent);
    });
    expect(updatePassword).toHaveBeenCalledWith('NewStrongPass123!');

    // 2. Dual-identity user (both email and google -> canUnlinkGoogle = true)
    const dualUser = {
      id: 'u-google',
      email: 'scholar@gmail.com',
      identities: [
        { id: 'id-email', provider: 'email' },
        { id: 'id-google', provider: 'google', identity_data: { email: 'scholar@gmail.com' } },
      ],
      app_metadata: { provider: 'email', providers: ['email', 'google'] },
    } as never;

    rerender({ activeUser: dualUser });
    expect(result.current.hasGoogleIdentity).toBe(true);
    expect(result.current.hasPasswordIdentity).toBe(true);
    expect(result.current.canUnlinkGoogle).toBe(true);

    // Link & Unlink success, error, and catch paths
    await act(async () => {
      await result.current.handleLinkGoogle();
    });
    expect(linkOAuthIdentity).toHaveBeenCalledWith('google');

    await act(async () => {
      await result.current.handleLinkGoogle();
    });
    expect(result.current.identityError).toBe('Link failed');

    await act(async () => {
      await result.current.handleLinkGoogle();
    });
    expect(result.current.identityError).toContain('Failed to initiate Google account connection');

    await act(async () => {
      await result.current.handleUnlinkGoogle();
    });
    expect(unlinkOAuthIdentity).toHaveBeenCalledWith('google');
    expect(result.current.identitySuccess).toBe('Google account disconnected.');

    await act(async () => {
      await result.current.handleUnlinkGoogle();
    });
    expect(result.current.identityError).toBe('Unlink failed');

    await act(async () => {
      await result.current.handleUnlinkGoogle();
    });
    expect(result.current.identityError).toContain('Failed to disconnect Google account');
  });

  it('forwards optional Turnstile captchaToken on password reset and verification resend while ignoring invalid tokens', async () => {
    const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });
    const resendVerificationEmail = vi.fn().mockResolvedValue({ error: null });

    const { result: firstHook } = renderHook(() =>
      useAccountSecurityActions({
        user: mockUser,
        isRecoveryMode: false,
        onClearRecoveryParam: vi.fn(),
        updatePassword: vi.fn().mockResolvedValue({ error: null }),
        resetPasswordForEmail,
        requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
        resendVerificationEmail,
      })
    );

    // Non-string values (e.g. accidental click events) are ignored cleanly
    await act(async () => {
      await firstHook.current.handleResendVerification({} as unknown as string);
      await firstHook.current.handleRequestPasswordReset({} as unknown as string);
    });
    expect(resendVerificationEmail).toHaveBeenLastCalledWith('scholar@bookarium.test');
    expect(resetPasswordForEmail).toHaveBeenLastCalledWith('scholar@bookarium.test');

    // Fresh hook without active 60s cooldown forwards valid string tokens cleanly
    const { result: secondHook } = renderHook(() =>
      useAccountSecurityActions({
        user: mockUser,
        isRecoveryMode: false,
        onClearRecoveryParam: vi.fn(),
        updatePassword: vi.fn().mockResolvedValue({ error: null }),
        resetPasswordForEmail,
        requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
        resendVerificationEmail,
      })
    );

    await act(async () => {
      await secondHook.current.handleResendVerification('turnstile-verify-token');
      await secondHook.current.handleRequestPasswordReset('turnstile-reset-token');
    });

    expect(resendVerificationEmail).toHaveBeenLastCalledWith(
      'scholar@bookarium.test',
      'turnstile-verify-token'
    );
    expect(resetPasswordForEmail).toHaveBeenLastCalledWith(
      'scholar@bookarium.test',
      'turnstile-reset-token'
    );
  });

  it('loads active sessions on Security tab, resets on user change, and handles revocation and sign-out scopes', async () => {
    const sampleSessions: ActiveUserSession[] = [
      {
        id: 'sess-current',
        userAgent: 'Mozilla/5.0 Chrome/130',
        ipAddress: '203.0.113.x',
        createdAt: '2026-11-14T10:00:00Z',
        updatedAt: '2026-11-14T10:20:00Z',
        refreshedAt: '2026-11-14T10:30:00Z',
        notAfter: null,
        isCurrent: true,
      },
      {
        id: 'sess-mobile',
        userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1',
        ipAddress: '198.51.100.x',
        createdAt: '2026-11-13T09:00:00Z',
        updatedAt: '2026-11-13T11:00:00Z',
        refreshedAt: null,
        notAfter: null,
        isCurrent: false,
      },
    ];

    const listActiveSessions = vi.fn().mockResolvedValue({
      sessions: sampleSessions,
      error: null,
    });
    const revokeSession = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Revoke RPC failed') });
    const signOut = vi.fn().mockResolvedValue(undefined);
    const signOutOtherDevices = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Sign out others failed') });
    const onAfterSignOut = vi.fn();

    const { result, rerender } = renderHook(
      ({ activeUser, tab }: { activeUser: User | null; tab: string }) =>
        useAccountSecurityActions({
          user: activeUser,
          isRecoveryMode: false,
          onClearRecoveryParam: vi.fn(),
          updatePassword: vi.fn().mockResolvedValue({ error: null }),
          resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
          requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
          resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
          activeTab: tab,
          signOut,
          signOutOtherDevices,
          listActiveSessions,
          revokeSession,
          onAfterSignOut,
        }),
      { initialProps: { activeUser: mockUser, tab: 'habits' } as { activeUser: User | null; tab: string } }
    );

    // Not fetched until Security tab is active
    expect(listActiveSessions).not.toHaveBeenCalled();

    rerender({ activeUser: mockUser, tab: 'security' });
    await waitFor(() => {
      expect(listActiveSessions).toHaveBeenCalledTimes(1);
      expect(result.current.sessions).toHaveLength(2);
    });

    // Revoking another device removes it cleanly
    await act(async () => {
      await result.current.handleRevokeSession(sampleSessions[1]);
    });
    expect(revokeSession).toHaveBeenCalledWith('sess-mobile');
    expect(result.current.sessions).toHaveLength(1);
    expect(result.current.sessionsSuccess).toBe('Device session revoked.');

    // Error branch on revokeSession preserves remaining list & exposes error
    await act(async () => {
      await result.current.handleRevokeSession({ ...sampleSessions[1], id: 'sess-err' });
    });
    expect(result.current.sessionsError).toBe('Revoke RPC failed');

    // Manual refresh reloads list
    await act(async () => {
      await result.current.refreshActiveSessions();
    });
    expect(listActiveSessions).toHaveBeenCalledTimes(2);
    expect(result.current.sessions).toHaveLength(2);

    // Sign out other devices keeps current session & surfaces confirmation
    await act(async () => {
      await result.current.handleSignOutOtherDevices();
    });
    expect(signOutOtherDevices).toHaveBeenCalledTimes(1);
    expect(result.current.sessions).toEqual([sampleSessions[0]]);
    expect(result.current.sessionsSuccess).toBe('Signed out from all other devices.');

    await act(async () => {
      await result.current.handleSignOutOtherDevices();
    });
    expect(result.current.sessionsError).toBe('Sign out others failed');

    // Revoking current session delegates cleanly to local sign-out
    await act(async () => {
      await result.current.handleRevokeSession(sampleSessions[0]);
    });
    expect(signOut).toHaveBeenCalledWith('local');
    expect(onAfterSignOut).toHaveBeenCalledTimes(1);

    // Confirmation modal state + confirmed Sign Out All Devices invokes global scope
    act(() => {
      result.current.setIsSignOutAllModalOpen(true);
    });
    expect(result.current.isSignOutAllModalOpen).toBe(true);

    await act(async () => {
      await result.current.handleSignOutAllDevices();
    });
    expect(result.current.isSignOutAllModalOpen).toBe(false);
    expect(signOut).toHaveBeenCalledWith('global');
    expect(onAfterSignOut).toHaveBeenCalledTimes(2);

    // Switching / clearing user resets loaded session state cleanly
    rerender({ activeUser: null, tab: 'security' });
    expect(result.current.sessions).toEqual([]);
    expect(result.current.hasLoadedSessions).toBe(false);
  });

  it('syncs sessions across tabs via BroadcastChannel, token refresh events, and already-ended revocations', async () => {
    const channelInstances: Array<{
      name: string;
      onmessage: ((event: MessageEvent) => void) | null;
      emitMessage: (data: unknown) => void;
      postMessage: ReturnType<typeof vi.fn>;
      close: ReturnType<typeof vi.fn>;
    }> = [];
    const OriginalBroadcastChannel = globalThis.BroadcastChannel;

    class MockBroadcastChannel {
      name: string;
      onmessage: ((event: MessageEvent) => void) | null = null;
      private listeners = new Set<(event: MessageEvent) => void>();
      postMessage = vi.fn();
      close = vi.fn();
      constructor(name: string) {
        this.name = name;
        channelInstances.push(this);
      }
      addEventListener(type: string, listener: (event: MessageEvent) => void) {
        if (type === 'message') {
          this.listeners.add(listener);
        }
      }
      removeEventListener(type: string, listener: (event: MessageEvent) => void) {
        if (type === 'message') {
          this.listeners.delete(listener);
        }
      }
      emitMessage(data: unknown) {
        const event = { data } as MessageEvent;
        this.onmessage?.(event);
        for (const listener of this.listeners) {
          listener(event);
        }
      }
    }

    globalThis.BroadcastChannel = MockBroadcastChannel as unknown as typeof BroadcastChannel;
    let fakeNow = Date.now();
    const dateNowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);

    try {
      const sampleSessions: ActiveUserSession[] = [
        {
          id: 'sess-current',
          userAgent: 'Mozilla/5.0 Chrome/130',
          ipAddress: '203.0.113.x',
          createdAt: '2026-11-14T10:00:00Z',
          updatedAt: '2026-11-14T10:20:00Z',
          refreshedAt: '2026-11-14T10:30:00Z',
          notAfter: null,
          isCurrent: true,
        },
        {
          id: 'sess-phone',
          userAgent: 'Mozilla/5.0 (iPhone) Safari/604.1',
          ipAddress: '198.51.100.x',
          createdAt: '2026-11-13T09:00:00Z',
          updatedAt: '2026-11-13T11:00:00Z',
          refreshedAt: null,
          notAfter: null,
          isCurrent: false,
        },
      ];

      const listActiveSessions = vi.fn().mockResolvedValue({
        sessions: sampleSessions,
        error: null,
      });
      const revokeSession = vi
        .fn()
        .mockResolvedValueOnce({
          error: new Error('This device session had already ended. Refreshing your device list.'),
        })
        .mockResolvedValueOnce({ error: null });
      const signOutOtherDevices = vi.fn().mockResolvedValue({ error: null });

      const { result, rerender, unmount } = renderHook(
        ({ activeUser, tab }: { activeUser: User | null; tab: string }) =>
          useAccountSecurityActions({
            user: activeUser,
            isRecoveryMode: false,
            onClearRecoveryParam: vi.fn(),
            updatePassword: vi.fn().mockResolvedValue({ error: null }),
            resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
            requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
            resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
            activeTab: tab,
            listActiveSessions,
            revokeSession,
            signOutOtherDevices,
          }),
        { initialProps: { activeUser: mockUser as User | null, tab: 'security' } }
      );

      await waitFor(() => {
        expect(listActiveSessions).toHaveBeenCalledTimes(1);
      });
      expect(channelInstances.some((ch) => ch.name === 'bookarium-sessions-sync')).toBe(true);

      // Token refresh event is throttled within the 5s cooldown, then refreshes once elapsed
      act(() => {
        window.dispatchEvent(new CustomEvent('bookarium:auth-token-refreshed'));
      });
      expect(listActiveSessions).toHaveBeenCalledTimes(1);

      fakeNow += 5_001;
      act(() => {
        window.dispatchEvent(new CustomEvent('bookarium:auth-token-refreshed'));
      });
      await waitFor(() => {
        expect(listActiveSessions).toHaveBeenCalledTimes(2);
      });

      // BroadcastChannel message from another tab refreshes Security sessions list
      const syncListener = channelInstances.find((ch) => ch.name === 'bookarium-sessions-sync');
      act(() => {
        syncListener?.emitMessage({
          type: 'sessions-changed',
          userId: 'user-1',
          senderId: 'peer-tab-2',
        });
      });
      await waitFor(() => {
        expect(listActiveSessions).toHaveBeenCalledTimes(3);
      });

      // Revoking an already-ended session sets error and forces a session list refresh
      await act(async () => {
        await result.current.handleRevokeSession(sampleSessions[1]!);
      });
      expect(result.current.sessionsError).toMatch(/already ended/i);
      await waitFor(() => {
        expect(listActiveSessions).toHaveBeenCalledTimes(4);
      });

      // Successful revoke and sign-out-others broadcast to peer tabs
      await act(async () => {
        await result.current.handleRevokeSession(sampleSessions[1]!);
        await result.current.handleSignOutOtherDevices();
      });
      const postCalls = channelInstances.flatMap((ch) => ch.postMessage.mock.calls);
      expect(postCalls.length).toBeGreaterThanOrEqual(2);
      expect(postCalls[0]?.[0]).toEqual(
        expect.objectContaining({ type: 'sessions-changed', userId: 'user-1' })
      );

      // Leaving Security tab ignores token-refresh events
      rerender({ activeUser: mockUser, tab: 'habits' });
      const countBeforeHidden = listActiveSessions.mock.calls.length;
      act(() => {
        window.dispatchEvent(new CustomEvent('bookarium:auth-token-refreshed'));
      });
      expect(listActiveSessions).toHaveBeenCalledTimes(countBeforeHidden);

      unmount();
      expect(syncListener?.close).toHaveBeenCalled();
    } finally {
      dateNowSpy.mockRestore();
      globalThis.BroadcastChannel = OriginalBroadcastChannel;
    }
  });

  it('covers OAuth timeout clearing, BroadcastChannel fallbacks, and error/offline/unmount guards across session actions', async () => {
    const sampleSession: ActiveUserSession = {
      id: 'sess-remote',
      userAgent: 'Mozilla/5.0',
      ipAddress: '198.51.100.7',
      createdAt: '2026-11-10T09:00:00Z',
      updatedAt: '2026-11-15T12:00:00Z',
      refreshedAt: null,
      notAfter: null,
      isCurrent: false,
    };

    const OriginalBroadcastChannel = globalThis.BroadcastChannel;

    try {
      // 1. Throwing BroadcastChannel fallback + unmount cancellation + initial load error/rejection
      globalThis.BroadcastChannel = class ThrowingBroadcastChannel {
        constructor() {
          throw new Error('BroadcastChannel blocked');
        }
      } as unknown as typeof BroadcastChannel;

      let resolveDeferredLoad!: (res: {
        sessions: ActiveUserSession[];
        error: Error | null;
        isRpcUnavailable?: boolean;
      }) => void;
      const deferredListSessions = vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveDeferredLoad = resolve;
          })
      );

      const unmountTest = renderHook(() =>
        useAccountSecurityActions({
          user: mockUser,
          isRecoveryMode: false,
          onClearRecoveryParam: vi.fn(),
          updatePassword: vi.fn().mockResolvedValue({ error: null }),
          resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
          requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
          resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
          activeTab: 'security',
          listActiveSessions: deferredListSessions,
        })
      );

      await waitFor(() => {
        expect(deferredListSessions).toHaveBeenCalledTimes(1);
      });
      unmountTest.unmount();
      await act(async () => {
        resolveDeferredLoad({ sessions: [sampleSession], error: null });
      });

      // Initial effect res.error + rejected promise branches
      const errorThenThrowListSessions = vi
        .fn()
        .mockResolvedValueOnce({ sessions: [], error: new Error('Session RPC failure') })
        .mockRejectedValueOnce(new Error('Network timeout'));

      const { result: errLoadResult, rerender: errRerender } = renderHook(
        ({ activeUser }: { activeUser: User | null }) =>
          useAccountSecurityActions({
            user: activeUser,
            isRecoveryMode: false,
            onClearRecoveryParam: vi.fn(),
            updatePassword: vi.fn().mockResolvedValue({ error: null }),
            resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
            requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
            resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
            activeTab: 'security',
            listActiveSessions: errorThenThrowListSessions,
          }),
        { initialProps: { activeUser: mockUser as User | null } }
      );

      await waitFor(() => {
        expect(errLoadResult.current.sessionsError).toBe('Session RPC failure');
      });

      // Rejected manual refresh branch
      await act(async () => {
        await errLoadResult.current.refreshActiveSessions();
      });
      expect(errLoadResult.current.sessionsError).toBe('Network timeout');

      // Initial effect rejected promise branch (reset user then restore user)
      errorThenThrowListSessions.mockRejectedValueOnce(new Error('Initial boot network failure'));
      errRerender({ activeUser: null });
      errRerender({ activeUser: mockUser });
      await waitFor(() => {
        expect(errLoadResult.current.sessionsError).toBe('Initial boot network failure');
      });

      // 2. BroadcastChannel ignoring non-matching payload type & mismatched userId + fallback temp channel when activeChannel is null
      const postedPayloads: unknown[] = [];
      let registeredListener: ((event: MessageEvent) => void) | null = null;
      globalThis.BroadcastChannel = class MockSyncChannel {
        addEventListener(_type: string, listener: (event: MessageEvent) => void) {
          registeredListener = listener;
        }
        removeEventListener() {}
        postMessage(data: unknown) {
          postedPayloads.push(data);
        }
        close() {}
      } as unknown as typeof BroadcastChannel;

      const listForBroadcast = vi.fn().mockResolvedValue({ sessions: [sampleSession], error: null });
      const signOutOtherOk = vi.fn().mockResolvedValue({ error: null });
      const { result: bcResult, rerender: bcRerender } = renderHook(
        ({ tab, offline }: { tab: string; offline: boolean }) =>
          useAccountSecurityActions({
            user: mockUser,
            isRecoveryMode: false,
            onClearRecoveryParam: vi.fn(),
            updatePassword: vi.fn().mockResolvedValue({ error: null }),
            resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
            requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
            resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
            activeTab: tab,
            isOffline: offline,
            listActiveSessions: listForBroadcast,
            signOutOtherDevices: signOutOtherOk,
            revokeSession: vi.fn().mockRejectedValue(new Error('Revoke dropped')),
            signOut: vi.fn().mockRejectedValue(new Error('Signout dropped')),
          }),
        { initialProps: { tab: 'security', offline: false } }
      );

      await waitFor(() => {
        expect(listForBroadcast).toHaveBeenCalledTimes(1);
      });

      // Ignore unrelated message type and mismatched userId
      act(() => {
        registeredListener?.({ data: { type: 'other-event', userId: 'user-1' } } as MessageEvent);
        registeredListener?.({
          data: { type: 'sessions-changed', userId: 'different-user', senderId: 'tab-9' },
        } as MessageEvent);
      });
      expect(listForBroadcast).toHaveBeenCalledTimes(1);

      // Switch off Security tab so sessionsSyncChannelRef.current is null -> triggers ephemeral BroadcastChannel path
      bcRerender({ tab: 'habits', offline: false });
      await act(async () => {
        await bcResult.current.handleSignOutOtherDevices();
      });
      expect(postedPayloads.length).toBeGreaterThanOrEqual(1);

      // Rejected signOut('local'), signOut('global'), revokeSession, and offline guards
      await act(async () => {
        await bcResult.current.handleSignOutThisBrowser();
      });
      expect(bcResult.current.sessionsError).toBe('Signout dropped');

      await act(async () => {
        await bcResult.current.handleSignOutAllDevices();
      });
      expect(bcResult.current.sessionsError).toBe('Signout dropped');

      await act(async () => {
        await bcResult.current.handleRevokeSession(sampleSession);
      });
      expect(bcResult.current.sessionsError).toBe('Revoke dropped');

      // Missing BroadcastChannel fallback
      delete (globalThis as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
      await act(async () => {
        await bcResult.current.handleSignOutOtherDevices();
      });
      expect(signOutOtherOk).toHaveBeenCalledTimes(2);

      // Offline guards skip reload/signOutOther/signOutAll/revoke
      bcRerender({ tab: 'security', offline: true });
      const callsBeforeOffline = listForBroadcast.mock.calls.length;
      await act(async () => {
        await bcResult.current.refreshActiveSessions();
        await bcResult.current.handleSignOutOtherDevices();
        await bcResult.current.handleSignOutAllDevices();
        await bcResult.current.handleRevokeSession(sampleSession);
      });
      expect(listForBroadcast).toHaveBeenCalledTimes(callsBeforeOffline);

      // 3. OAuth missing-callback early returns + 4s identitySuccess timeout clearing
      vi.useFakeTimers();
      try {
        const dualUser = {
          ...mockUser,
          identities: [
            { id: 'id-email', provider: 'email' },
            { id: 'id-google', provider: 'google', identity_data: { email: 'scholar@bookarium.test' } },
          ],
          app_metadata: { provider: 'email', providers: ['email', 'google'] },
        } as unknown as User;

        const unlinkOAuthIdentity = vi.fn().mockResolvedValue({ error: null });
        const { result: oauthResult } = renderHook(() =>
          useAccountSecurityActions({
            user: dualUser,
            isRecoveryMode: false,
            onClearRecoveryParam: vi.fn(),
            updatePassword: vi.fn().mockResolvedValue({ error: null }),
            resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
            requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
            resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
            unlinkOAuthIdentity,
          })
        );

        await act(async () => {
          await oauthResult.current.handleSignOutThisBrowser();
          await oauthResult.current.handleLinkGoogle();
          await oauthResult.current.handleUnlinkGoogle();
        });
        expect(oauthResult.current.identitySuccess).toBe('Google account disconnected.');

        act(() => {
          vi.advanceTimersByTime(4100);
        });
        expect(oauthResult.current.identitySuccess).toBeNull();
      } finally {
        vi.useRealTimers();
      }

      // Missing unlink callback early return
      const { result: noUnlinkResult } = renderHook(() =>
        useAccountSecurityActions({
          user: mockUser,
          isRecoveryMode: false,
          onClearRecoveryParam: vi.fn(),
          updatePassword: vi.fn().mockResolvedValue({ error: null }),
          resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
          requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
          resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
        })
      );
      await act(async () => {
        await noUnlinkResult.current.handleUnlinkGoogle();
      });
      expect(noUnlinkResult.current.identityError).toBeNull();
    } finally {
      globalThis.BroadcastChannel = OriginalBroadcastChannel;
    }
  });

  it('ignores stale listActiveSessions responses across rapid user changes and cleans timers on unmount', async () => {
    const firstUserSessions: ActiveUserSession[] = [
      {
        id: 'sess-user-1',
        userAgent: 'Mozilla/5.0 Firefox/130',
        ipAddress: '203.0.113.x',
        createdAt: '2026-12-09T09:00:00.000Z',
        updatedAt: '2026-12-09T10:00:00.000Z',
        refreshedAt: '2026-12-09T10:00:00.000Z',
        notAfter: null,
        isCurrent: true,
      },
    ];
    const secondUserSessions: ActiveUserSession[] = [
      {
        id: 'sess-user-2',
        userAgent: 'Mozilla/5.0 Chrome/130',
        ipAddress: '198.51.100.x',
        createdAt: '2026-12-09T10:00:00.000Z',
        updatedAt: '2026-12-09T11:00:00.000Z',
        refreshedAt: '2026-12-09T11:00:00.000Z',
        notAfter: null,
        isCurrent: true,
      },
    ];

    let resolveFirst!: (val: { sessions: ActiveUserSession[]; error: string | null }) => void;
    const listActiveSessions = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({ sessions: secondUserSessions, error: null });

    const secondUser = {
      id: 'user-2',
      email: 'scholar2@bookarium.test',
      user_metadata: {},
    } as unknown as User;

    const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
    try {
      const { result, rerender, unmount } = renderHook(
        ({ activeUser, tab }: { activeUser: User | null; tab: string }) =>
          useAccountSecurityActions({
            user: activeUser,
            isRecoveryMode: false,
            onClearRecoveryParam: vi.fn(),
            updatePassword: vi.fn().mockResolvedValue({ error: null }),
            resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
            requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
            resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
            activeTab: tab,
            listActiveSessions,
            revokeSession: vi.fn().mockResolvedValue({ error: null }),
          }),
        { initialProps: { activeUser: mockUser, tab: 'habits' } as { activeUser: User | null; tab: string } }
      );

      rerender({ activeUser: mockUser, tab: 'security' });
      await waitFor(() => expect(listActiveSessions).toHaveBeenCalledTimes(1));

      rerender({ activeUser: secondUser, tab: 'security' });
      await waitFor(() => expect(listActiveSessions).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.sessions).toEqual(secondUserSessions));

      await act(async () => {
        resolveFirst({ sessions: firstUserSessions, error: null });
        await Promise.resolve();
      });
      expect(result.current.sessions).toEqual(secondUserSessions);

      await act(async () => {
        await result.current.handleResendVerification();
      });

      const clearsBeforeUnmount = clearTimeoutSpy.mock.calls.length;
      unmount();
      expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(clearsBeforeUnmount);
    } finally {
      clearTimeoutSpy.mockRestore();
    }
  });

  it('triggers progressive Supabase reauthenticate flow and forwards nonce on reauthentication_needed errors', async () => {
    const updatePassword = vi
      .fn()
      .mockResolvedValueOnce({
        error: Object.assign(new Error('Reauthentication needed'), {
          code: 'reauthentication_needed',
        }),
      })
      .mockResolvedValueOnce({ error: null });
    const requestPasswordReauthentication = vi.fn().mockResolvedValue({ error: null });

    const { result } = renderHook(() =>
      useAccountSecurityActions({
        user: mockUser,
        isRecoveryMode: false,
        onClearRecoveryParam: vi.fn(),
        updatePassword,
        requestPasswordReauthentication,
        resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
        requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
        resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
      })
    );

    act(() => {
      result.current.setCurrentPassword('CurrentPass123!');
      result.current.setNewPassword('UpdatedStrongPass123!');
      result.current.setConfirmPassword('UpdatedStrongPass123!');
    });

    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });

    expect(result.current.needsReauthNonce).toBe(true);
    expect(requestPasswordReauthentication).toHaveBeenCalledTimes(1);
    expect(result.current.passwordError).toContain('6-digit verification code');

    act(() => {
      result.current.setReauthNonce('654321');
    });

    await act(async () => {
      await result.current.handleUpdatePassword({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });

    expect(updatePassword).toHaveBeenLastCalledWith(
      'UpdatedStrongPass123!',
      'CurrentPass123!',
      undefined,
      '654321'
    );
    expect(result.current.passwordSuccess).toBe(true);
    expect(result.current.needsReauthNonce).toBe(false);
    expect(result.current.reauthNonce).toBe('');
  });

  it('handles reauth nonce validation, reauth resend errors/catches, and auto-clearing passwordSuccess timer', async () => {
    vi.useFakeTimers();
    const updatePassword = vi
      .fn()
      .mockResolvedValueOnce({
        error: Object.assign(new Error('Reauth needed'), { code: 'reauthentication_needed' }),
      })
      .mockResolvedValueOnce({
        error: Object.assign(new Error('Reauth needed'), { code: 'reauthentication_needed' }),
      })
      .mockResolvedValueOnce({ error: null });
    const requestPasswordReauthentication = vi
      .fn()
      .mockResolvedValueOnce({ error: new Error('SMS throttled') })
      .mockRejectedValueOnce(new Error('Network crash'))
      .mockResolvedValueOnce({ error: null });

    try {
      const { result } = renderHook(() =>
        useAccountSecurityActions({
          user: mockUser,
          isRecoveryMode: false,
          onClearRecoveryParam: vi.fn(),
          updatePassword,
          requestPasswordReauthentication,
          resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
          requestAccountDeletion: vi.fn().mockResolvedValue({ error: null }),
          resendVerificationEmail: vi.fn().mockResolvedValue({ error: null }),
        })
      );

      act(() => {
        result.current.setCurrentPassword('CurrentPass123!');
        result.current.setNewPassword('UpdatedStrongPass123!');
        result.current.setConfirmPassword('UpdatedStrongPass123!');
      });

      // 1. Reauth error propagated when requestPasswordReauthentication returns { error }
      await act(async () => {
        await result.current.handleUpdatePassword({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });
      expect(result.current.needsReauthNonce).toBe(true);
      expect(result.current.passwordError).toBe('SMS throttled');

      // 2. Empty nonce rejected locally when needsReauthNonce is true
      await act(async () => {
        await result.current.handleUpdatePassword({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });
      expect(result.current.passwordError).toContain('enter the 6-digit verification code');

      // 3. Direct handleRequestPasswordReauthentication failure + success + catch
      await act(async () => {
        await result.current.handleRequestPasswordReauthentication();
      });
      expect(result.current.passwordError).toBe('Unable to resend security verification code right now.');

      await act(async () => {
        await result.current.handleRequestPasswordReauthentication();
      });
      expect(result.current.passwordError).toContain('fresh 6-digit verification code');

      // 4. Reauth throws inside updatePassword -> catch message displayed
      act(() => {
        result.current.setReauthNonce('123456');
      });
      requestPasswordReauthentication.mockRejectedValueOnce(new Error('Mail failure'));
      await act(async () => {
        await result.current.handleUpdatePassword({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });
      expect(result.current.passwordError).toContain('Unable to send security verification code right now');

      // 5. Success clears passwordSuccess after 3s timeout
      await act(async () => {
        await result.current.handleUpdatePassword({
          preventDefault: vi.fn(),
        } as unknown as React.FormEvent);
      });
      expect(result.current.passwordSuccess).toBe(true);
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(result.current.passwordSuccess).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('exposes reusable useEmailVerificationResend with cooldown and error handling', async () => {
    const resendVerificationEmail = vi
      .fn()
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Rate limited') });

    const { result } = renderHook(() =>
      useEmailVerificationResend({
        userEmail: 'reader@example.com',
        resendVerificationEmail,
      })
    );

    await act(async () => {
      await result.current.handleResendVerification('tok-1');
    });
    expect(resendVerificationEmail).toHaveBeenCalledWith('reader@example.com', 'tok-1');
    expect(result.current.resendSuccess).toBe(true);
    expect(result.current.resendCooldown).toBe(60);

    // Ignored while cooldown is active
    await act(async () => {
      await result.current.handleResendVerification('tok-2');
    });
    expect(resendVerificationEmail).toHaveBeenCalledTimes(1);
  });
});

