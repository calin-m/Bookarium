import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ConfirmDeletionPage from './page';
import { useAuthStore } from '@/stores/useAuthStore';
import * as supabaseClient from '@/lib/supabase/client';
import { ROUTES } from '@/config/routes';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('ConfirmDeletionPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders loading state when isLoading is true', () => {
    useAuthStore.setState({
      user: null,
      isLoading: true,
    });

    render(<ConfirmDeletionPage />);
    expect(screen.getByText(/Verifying secure deletion link/i)).toBeInTheDocument();
  });

  it('renders expired/invalid link state when unauthenticated', () => {
    useAuthStore.setState({
      user: null,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Link Expired or Invalid' })).toBeInTheDocument();
    const goToAccountLink = screen.getByRole('link', { name: /Go to Account/i });
    expect(goToAccountLink).toHaveAttribute('href', ROUTES.ACCOUNT);
    expect(goToAccountLink.querySelector('button')).toBeNull();
    expect(screen.getByRole('link', { name: /Return Home/i }).querySelector('button')).toBeNull();
  });

  it('blocks ambient signed-in sessions missing fresh email OTP re-auth and allows resending a fresh link', async () => {
    vi.spyOn(useAuthStore.getState(), 'deleteAccount').mockResolvedValue({ error: null });
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(false);
    const mockRequestAccountDeletion = vi
      .spyOn(useAuthStore.getState(), 'requestAccountDeletion')
      .mockResolvedValue({ error: null });

    useAuthStore.setState({
      user: { id: 'u-del', email: 'delete-me@bookarium.test' } as any,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Email Re-Verification Required' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /Return to Account/i }).querySelector('button')).toBeNull();
    expect(screen.queryByRole('button', { name: /Permanently Delete Account/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Send Verification Email/i }));
    await waitFor(() => {
      expect(mockRequestAccountDeletion).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/fresh deletion verification link has been sent/i)).toBeInTheDocument();
    });
  });

  it('renders authenticated confirmation portal and handles successful deletion', async () => {
    const mockDeleteAccount = vi
      .spyOn(useAuthStore.getState(), 'deleteAccount')
      .mockResolvedValue({ error: null });
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(true);

    useAuthStore.setState({
      user: { id: 'u-del', email: 'delete-me@bookarium.test' } as any,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);

    await waitFor(() => {
      expect(screen.getByText('Confirm Account Deletion')).toBeInTheDocument();
    });
    expect(screen.getByText('delete-me@bookarium.test')).toBeInTheDocument();
    expect(screen.getByText(/Final Warning: Permanent Data Loss/i)).toBeInTheDocument();
    expect(screen.getByText(/accolades, and Reader Circle & Symposium connections across cloud and local storage/i)).toBeInTheDocument();
    expect(screen.getByText(/deletion-challenge & invite-throttle telemetry, downloaded offline books\/archives, cached covers/i)).toBeInTheDocument();

    const deleteBtn = screen.getByRole('button', { name: /Permanently Delete Account/i });
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(mockDeleteAccount).toHaveBeenCalled();
      expect(screen.getByRole('heading', { level: 1, name: 'Account Permanently Deleted' })).toBeInTheDocument();
      expect(screen.getByText(/accolades, and Reader Circle & Symposium records have been permanently purged alongside deletion-challenge & invite-throttle telemetry, offline downloads, cached covers/i)).toBeInTheDocument();
    });
  });

  it('renders error message if deleteAccount fails', async () => {
    const mockDeleteAccount = vi
      .spyOn(useAuthStore.getState(), 'deleteAccount')
      .mockResolvedValue({ error: new Error('Network deletion error') });
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(true);

    useAuthStore.setState({
      user: { id: 'u-del', email: 'delete-me@bookarium.test' } as any,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);

    const deleteBtn = await screen.findByRole('button', { name: /Permanently Delete Account/i });
    fireEvent.click(deleteBtn);

    await waitFor(() => {
      expect(screen.getByText('Network deletion error')).toBeInTheDocument();
    });

    // Navbar onViewChange navigation and post-deletion redirect timer
    fireEvent.click(screen.getByRole('button', { name: /^Bookshelf$/i }));
    expect(mockPush).toHaveBeenCalledWith('/bookshelf');

    vi.useFakeTimers();
    try {
      mockDeleteAccount.mockResolvedValueOnce({ error: null });
      await act(async () => {
        fireEvent.click(deleteBtn);
        await vi.runAllTimersAsync();
      });
      expect(mockPush).toHaveBeenCalledWith('/?account_deleted=true');
    } finally {
      vi.useRealTimers();
    }
  });

  it('falls back to re-verification required when verifyDeletionSession rejects and surfaces resend errors', async () => {
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockRejectedValue(
      new Error('JWT decode failed')
    );
    const mockRequestDeletion = vi
      .spyOn(useAuthStore.getState(), 'requestAccountDeletion')
      .mockResolvedValue({ error: new Error('Email rate limit exceeded') as never });

    useAuthStore.setState({
      user: { id: 'u-del-reject', email: 'retry@bookarium.test' } as any,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1, name: 'Email Re-Verification Required' })).toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: /Return to Account/i }).querySelector('button')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Send Verification Email/i }));
    await waitFor(() => {
      expect(mockRequestDeletion).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Email rate limit exceeded')).toBeInTheDocument();
    });
  });

  it('gates fresh verification resend behind Turnstile when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '1x00000000000000000000AA');
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(false);
    const mockRequestDeletion = vi
      .spyOn(useAuthStore.getState(), 'requestAccountDeletion')
      .mockResolvedValue({ error: null });

    useAuthStore.setState({
      user: { id: 'u-del-ts', email: 'ts@bookarium.test' } as any,
      isLoading: false,
    });

    render(<ConfirmDeletionPage />);

    await waitFor(() => {
      expect(screen.getByTestId('confirm-deletion-turnstile-panel')).toBeInTheDocument();
    });
    const sendBtn = screen.getByRole('button', { name: /Send Verification Email/i });
    expect(sendBtn).toBeDisabled();
    expect(mockRequestDeletion).not.toHaveBeenCalled();
  });

  it('Batch C (SEC-12): calls cancel_account_deletion_challenge() on Cancel & Keep Account and still navigates if RPC fails', async () => {
    const isCfgSpy = vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    const rpcMock = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockRejectedValueOnce(new Error('Offline'));
    vi.spyOn(supabaseClient, 'createClient').mockReturnValue({
      rpc: rpcMock,
    } as unknown as ReturnType<typeof supabaseClient.createClient>);
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(true);

    useAuthStore.setState({
      user: { id: 'u-del-cancel', email: 'cancel@bookarium.test' } as any,
      isLoading: false,
    });

    const { unmount } = render(<ConfirmDeletionPage />);
    const cancelBtn = await screen.findByRole('button', { name: /Cancel & Keep Account/i });
    fireEvent.click(cancelBtn);
    await waitFor(() => {
      expect(rpcMock).toHaveBeenCalledWith('cancel_account_deletion_challenge');
      expect(mockPush).toHaveBeenCalledWith(ROUTES.ACCOUNT);
    });
    unmount();

    mockPush.mockClear();
    render(<ConfirmDeletionPage />);
    const cancelBtn2 = await screen.findByRole('button', { name: /Cancel & Keep Account/i });
    fireEvent.click(cancelBtn2);
    await waitFor(() => {
      expect(rpcMock).toHaveBeenCalledTimes(2);
      expect(mockPush).toHaveBeenCalledWith(ROUTES.ACCOUNT);
    });
    isCfgSpy.mockRestore();
  });

  it('CQ-8: disables Delete while Cancel is in-flight and skips cancel RPC when offline', async () => {
    const isCfgSpy = vi.spyOn(supabaseClient, 'isSupabaseConfigured').mockReturnValue(true);
    let resolveRpc!: () => void;
    const rpcMock = vi.fn(
      () =>
        new Promise<{ data: null; error: null }>((resolve) => {
          resolveRpc = () => resolve({ data: null, error: null });
        })
    );
    vi.spyOn(supabaseClient, 'createClient').mockReturnValue({
      rpc: rpcMock,
    } as unknown as ReturnType<typeof supabaseClient.createClient>);
    vi.spyOn(useAuthStore.getState(), 'verifyDeletionSession').mockResolvedValue(true);
    const deleteSpy = vi.spyOn(useAuthStore.getState(), 'deleteAccount');

    useAuthStore.setState({
      user: { id: 'u-del-race', email: 'race@bookarium.test' } as any,
      isLoading: false,
    });

    const { unmount } = render(<ConfirmDeletionPage />);
    const cancelBtn = await screen.findByRole('button', { name: /Cancel & Keep Account/i });
    const deleteBtn = screen.getByRole('button', { name: /Permanently Delete Account/i });
    fireEvent.click(cancelBtn);
    await waitFor(() => {
      expect(deleteBtn).toBeDisabled();
    });
    fireEvent.click(deleteBtn);
    expect(deleteSpy).not.toHaveBeenCalled();
    resolveRpc();
    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(ROUTES.ACCOUNT);
    });
    unmount();

    // Offline skips RPC completely and navigates back to /account
    const onLineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
    mockPush.mockClear();
    rpcMock.mockClear();
    try {
      render(<ConfirmDeletionPage />);
      const offlineCancelBtn = await screen.findByRole('button', { name: /Cancel & Keep Account/i });
      fireEvent.click(offlineCancelBtn);
      await waitFor(() => {
        expect(mockPush).toHaveBeenCalledWith(ROUTES.ACCOUNT);
      });
      expect(rpcMock).not.toHaveBeenCalled();
    } finally {
      if (onLineDescriptor) {
        Object.defineProperty(window.navigator, 'onLine', onLineDescriptor);
      }
      isCfgSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });
});

