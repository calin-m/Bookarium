import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountDeleteModal } from './AccountDeleteModal';

describe('AccountDeleteModal', () => {
  it('renders confirmation modal and handles cancel and send deletion link', () => {
    const handleClose = vi.fn();
    const handleRequestDeletion = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <AccountDeleteModal
        isOpen={true}
        onClose={handleClose}
        userEmail="reader@bookarium.test"
        isSendingDeletionEmail={false}
        deletionEmailSent={false}
        deleteError={null}
        onRequestDeletion={handleRequestDeletion}
      />
    );

    expect(screen.getByText('Request Account Deletion')).toBeInTheDocument();
    expect(screen.getByText('Security Verification Required')).toBeInTheDocument();
    expect(screen.getByText('Confirming deletion permanently erases:')).toBeInTheDocument();
    expect(screen.getByText(/Your account credentials, deletion challenge & invite throttle telemetry/i)).toBeInTheDocument();
    expect(screen.getByText(/Local offline downloads, cached covers, app-shell/i)).toBeInTheDocument();
    expect(screen.queryByText(/avatar files/i)).not.toBeInTheDocument();

    const cancelBtn = screen.getByRole('button', { name: /Cancel/i });
    fireEvent.click(cancelBtn);
    expect(handleClose).toHaveBeenCalled();

    const sendBtn = screen.getByRole('button', { name: /Send Deletion Link/i });
    fireEvent.click(sendBtn);
    expect(handleRequestDeletion).toHaveBeenCalled();

    // Rerender with email sent state
    rerender(
      <AccountDeleteModal
        isOpen={true}
        onClose={handleClose}
        userEmail="reader@bookarium.test"
        isSendingDeletionEmail={false}
        deletionEmailSent={true}
        deleteError={null}
        onRequestDeletion={handleRequestDeletion}
      />
    );

    expect(screen.getByText('Verification Link Sent')).toBeInTheDocument();
    expect(screen.getByText(/We sent a secure deletion confirmation link to/i)).toBeInTheDocument();
    expect(screen.getByText(/this same browser/i)).toBeInTheDocument();
    expect(screen.getByText(/offline downloads, cached covers, app-shell/i)).toBeInTheDocument();
    expect(screen.getByText(/deletion challenge & invite throttle telemetry/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^Close$/i }));
    expect(handleClose).toHaveBeenCalledTimes(2);
  });

  it('prevents dismissal while email dispatch is in flight (isSendingDeletionEmail)', () => {
    const handleClose = vi.fn();
    const handleRequestDeletion = vi.fn().mockResolvedValue(undefined);

    render(
      <AccountDeleteModal
        isOpen={true}
        onClose={handleClose}
        userEmail="reader@bookarium.test"
        isSendingDeletionEmail={true}
        deletionEmailSent={false}
        deleteError={null}
        onRequestDeletion={handleRequestDeletion}
      />
    );

    expect(screen.getByRole('button', { name: /Cancel/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Close modal/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-backdrop'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(handleClose).not.toHaveBeenCalled();
  });

  it('renders nothing when closed, displays deleteError banner, and closes on Escape/backdrop when idle', () => {
    const handleClose = vi.fn();
    const handleRequestDeletion = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <AccountDeleteModal
        isOpen={false}
        onClose={handleClose}
        userEmail="reader@bookarium.test"
        isSendingDeletionEmail={false}
        deletionEmailSent={false}
        deleteError={null}
        onRequestDeletion={handleRequestDeletion}
      />
    );
    expect(screen.queryByTestId('delete-account-dialog')).not.toBeInTheDocument();

    rerender(
      <AccountDeleteModal
        isOpen={true}
        onClose={handleClose}
        userEmail=""
        isSendingDeletionEmail={false}
        deletionEmailSent={false}
        deleteError="Rate limit exceeded"
        onRequestDeletion={handleRequestDeletion}
      />
    );
    expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('modal-backdrop'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalledTimes(2);
  });

  it('gates deletion link dispatch behind Turnstile token when NEXT_PUBLIC_TURNSTILE_SITE_KEY is configured', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '1x00000000000000000000AA');
    const handleClose = vi.fn();
    const handleRequestDeletion = vi.fn().mockResolvedValue(undefined);

    let capturedOnVerify: ((token: string) => void) | null = null;
    vi.stubGlobal('turnstile', {
      render: (_el: HTMLElement, opts: { callback?: (token: string) => void }) => {
        capturedOnVerify = opts.callback ?? null;
        return 'widget-del-1';
      },
      reset: vi.fn(),
      remove: vi.fn(),
    });

    try {
      render(
        <AccountDeleteModal
          isOpen={true}
          onClose={handleClose}
          userEmail="reader@bookarium.test"
          isSendingDeletionEmail={false}
          deletionEmailSent={false}
          deleteError={null}
          onRequestDeletion={handleRequestDeletion}
        />
      );

      const sendBtn = screen.getByRole('button', { name: /Send Deletion Link/i });
      expect(sendBtn).toBeDisabled();
      fireEvent.click(sendBtn);
      expect(handleRequestDeletion).not.toHaveBeenCalled();

      // Simulate Turnstile verification completion
      await vi.waitFor(() => expect(capturedOnVerify).not.toBeNull());
      act(() => {
        capturedOnVerify?.('cf-turnstile-token-ok');
      });

      await vi.waitFor(() => {
        expect(sendBtn).not.toBeDisabled();
      });

      fireEvent.click(sendBtn);
      await vi.waitFor(() => {
        expect(handleRequestDeletion).toHaveBeenCalledWith('cf-turnstile-token-ok');
      });
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

