import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import ConfirmDeletionPage from './page';
import { useAuthStore } from '@/stores/useAuthStore';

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
    expect(screen.getByText('Link Expired or Invalid')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Go to Account/i })).toBeInTheDocument();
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
      expect(screen.getByText('Email Re-Verification Required')).toBeInTheDocument();
    });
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
      expect(screen.getByText('Account Permanently Deleted')).toBeInTheDocument();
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
      expect(screen.getByText('Email Re-Verification Required')).toBeInTheDocument();
    });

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
});

