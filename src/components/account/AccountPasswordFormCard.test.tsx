import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { AccountPasswordFormCard } from './AccountPasswordFormCard';

describe('AccountPasswordFormCard', () => {
  const originalSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const originalTurnstile = window.turnstile;

  afterEach(() => {
    if (originalSiteKey === undefined) {
      delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    } else {
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = originalSiteKey;
    }
    window.turnstile = originalTurnstile;
    vi.restoreAllMocks();
  });

  const baseProps = {
    currentPassword: 'old-password',
    newPassword: 'new-password-123',
    confirmPassword: 'new-password-123',
    showPassword: false,
    copiedPassword: true,
    isUpdatingPassword: false,
    passwordSuccess: true,
    passwordError: null,
    strength: { score: 3, label: 'Strong', color: 'bg-emerald-500' },
    isOffline: false,
    onCurrentPasswordChange: vi.fn(),
    onNewPasswordChange: vi.fn(),
    onConfirmPasswordChange: vi.fn(),
    onToggleShowPassword: vi.fn(),
    onGeneratePassword: vi.fn(),
    onUpdatePassword: vi.fn((e: React.FormEvent) => e.preventDefault()),
    onRequestPasswordReset: vi.fn(),
  };

  it('handles password updates, reset email trigger, generator, visibility toggle, and feedback banners', () => {
    render(<AccountPasswordFormCard {...baseProps} resetEmailError="Reset rate limited" />);

    expect(screen.getByText('Update Account Password')).toBeInTheDocument();
    expect(
      screen.getByText(/Generated high-entropy password auto-filled and copied/i)
    ).toBeInTheDocument();
    expect(screen.getByText('Password successfully updated')).toBeInTheDocument();
    expect(screen.getByText('Reset rate limited')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Current Password'), { target: { value: 'changed-1' } });
    expect(baseProps.onCurrentPasswordChange).toHaveBeenCalledWith('changed-1');

    fireEvent.change(screen.getByLabelText('New Password'), { target: { value: 'changed-2' } });
    expect(baseProps.onNewPasswordChange).toHaveBeenCalledWith('changed-2');

    fireEvent.change(screen.getByLabelText('Confirm New Password'), {
      target: { value: 'changed-2' },
    });
    expect(baseProps.onConfirmPasswordChange).toHaveBeenCalledWith('changed-2');

    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(baseProps.onToggleShowPassword).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Suggest Strong Password/i }));
    expect(baseProps.onGeneratePassword).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Forgot current password/i }));
    expect(baseProps.onRequestPasswordReset).toHaveBeenCalledWith();

    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    expect(baseProps.onUpdatePassword).toHaveBeenCalledTimes(1);
  });

  it('gates password updates and reset requests behind Turnstile tokens when configured', async () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAAAPwCardTest';
    const callbacksByTestId = new Map<
      string,
      { callback?: (token: string) => void; 'error-callback'?: () => void }
    >();

    window.turnstile = {
      render: vi.fn((el: HTMLElement, opts) => {
        const testId = el.getAttribute('data-testid') || 'unknown';
        callbacksByTestId.set(testId, opts);
        return `w-${testId}`;
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };

    const onUpdatePassword = vi.fn().mockResolvedValue(undefined);
    const onRequestPasswordReset = vi.fn().mockResolvedValue(undefined);

    render(
      <AccountPasswordFormCard
        {...baseProps}
        passwordError="Incorrect password"
        onUpdatePassword={onUpdatePassword}
        onRequestPasswordReset={onRequestPasswordReset}
      />
    );

    expect(screen.getByTestId('password-update-turnstile-panel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Update Password' })).toBeDisabled();
    expect(screen.getByText('Incorrect password')).toBeInTheDocument();

    // Open and cancel reset captcha panel
    fireEvent.click(screen.getByRole('button', { name: /Forgot current password/i }));
    expect(screen.getByTestId('password-reset-turnstile-panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('password-reset-turnstile-panel')).not.toBeInTheDocument();

    // Complete reset captcha token
    fireEvent.click(screen.getByRole('button', { name: /Forgot current password/i }));
    act(() => {
      callbacksByTestId.get('account-reset-turnstile-widget')?.callback?.('reset-tok-1');
    });
    await waitFor(() => {
      expect(onRequestPasswordReset).toHaveBeenCalledWith('reset-tok-1');
    });

    // Submit form gated without token first, then with token
    const form = screen.getByLabelText('Current Password').closest('form')!;
    fireEvent.submit(form);
    expect(
      screen.getByText('Please complete the security verification check first.')
    ).toBeInTheDocument();

    act(() => {
      callbacksByTestId.get('account-password-turnstile-widget')?.callback?.('pw-tok-2');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Update Password' }));
    await waitFor(() => {
      expect(onUpdatePassword).toHaveBeenCalledWith(expect.anything(), 'pw-tok-2');
    });
  });

  it('renders offline hint and OAuth set-password mode cleanly', () => {
    render(
      <AccountPasswordFormCard
        {...baseProps}
        hasPasswordIdentity={false}
        isOffline={true}
        showPassword={true}
      />
    );

    expect(screen.getByTestId('oauth-set-password-banner')).toBeInTheDocument();
    expect(screen.getByTestId('security-offline-hint')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set Password' })).toBeDisabled();
  });

  it('displays Minimum 8 characters hint and progressive Security Verification Code input when needsReauthNonce is true', () => {
    const onReauthNonceChange = vi.fn();
    const onRequestPasswordReauthentication = vi.fn();
    render(
      <AccountPasswordFormCard
        {...baseProps}
        needsReauthNonce={true}
        reauthNonce="123456"
        onReauthNonceChange={onReauthNonceChange}
        onRequestPasswordReauthentication={onRequestPasswordReauthentication}
      />
    );

    expect(screen.getByText('Minimum 8 characters')).toBeInTheDocument();
    const nonceInput = screen.getByLabelText('Security Verification Code');
    expect(nonceInput).toHaveValue('123456');
    fireEvent.change(nonceInput, { target: { value: '654321' } });
    expect(onReauthNonceChange).toHaveBeenCalledWith('654321');
    fireEvent.click(screen.getByRole('button', { name: 'Resend code' }));
    expect(onRequestPasswordReauthentication).toHaveBeenCalledTimes(1);
  });
});
