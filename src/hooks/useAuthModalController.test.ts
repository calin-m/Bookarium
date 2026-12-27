import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAuthModalController } from './useAuthModalController';
import { useAuthStore } from '@/stores/useAuthStore';

describe('useAuthModalController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      isAuthModalOpen: true,
      authModalView: 'sign_up',
      error: null,
      statusMessage: null,
    });
  });

  it('keeps Turnstile un-reset on client-side validation errors and generates strong password', async () => {
    const resetSpy = vi.fn();
    const { result } = renderHook(() =>
      useAuthModalController({ turnstileRef: { current: { reset: resetSpy } } })
    );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });

    // Honeypot validation early return must NOT reset Turnstile
    act(() => {
      result.current.setHoneypot('bot-value');
    });
    await act(async () => {
      await result.current.handleSubmit({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(useAuthStore.getState().error).toBe('Automated submission blocked.');
    expect(resetSpy).not.toHaveBeenCalled();

    // Password mismatch validation early return must NOT reset Turnstile
    act(() => {
      result.current.setHoneypot('');
      result.current.setEmail('reader@example.com');
      result.current.setPassword('ValidPass1!');
      result.current.setConfirmPassword('Different1!');
    });
    await act(async () => {
      await result.current.handleSubmit({ preventDefault: vi.fn() } as unknown as React.FormEvent);
    });
    expect(useAuthStore.getState().error).toBe('Passwords do not match.');
    expect(resetSpy).not.toHaveBeenCalled();

    // Strong password generator populates both password fields and copies
    act(() => {
      result.current.generateStrongPassword();
    });
    expect(result.current.password.length).toBeGreaterThanOrEqual(12);
    expect(result.current.confirmPassword).toBe(result.current.password);
    expect(result.current.showPassword).toBe(true);
    expect(result.current.copiedPassword).toBe(true);
  });

  it('validates password length and terms, handles sign_in/sign_up/magic_link/forgot_password/OAuth, and enforces Turnstile & resend cooldowns', async () => {
    vi.stubEnv('NEXT_PUBLIC_TURNSTILE_SITE_KEY', '1x00000000000000000000AA');
    const resetSpy = vi.fn();
    const signInSpy = vi.spyOn(useAuthStore.getState(), 'signInWithPassword').mockResolvedValue({ error: null });
    const signUpSpy = vi
      .spyOn(useAuthStore.getState(), 'signUpWithPassword')
      .mockResolvedValue({ error: null, needsEmailConfirmation: true });
    const otpSpy = vi.spyOn(useAuthStore.getState(), 'signInWithOtp').mockResolvedValue({ error: null });
    const forgotSpy = vi.spyOn(useAuthStore.getState(), 'resetPasswordForEmail').mockResolvedValue({ error: null });
    const oauthSpy = vi.spyOn(useAuthStore.getState(), 'signInWithOAuth').mockResolvedValue({ error: null });
    const resendSpy = vi
      .spyOn(useAuthStore.getState(), 'resendVerificationEmail')
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: new Error('Rate limited') as never })
      .mockRejectedValueOnce(new Error('Network down'));

    try {
      const { result } = renderHook(() =>
        useAuthModalController({ turnstileRef: { current: { reset: resetSpy } } })
      );
      const fakeEvent = { preventDefault: vi.fn() } as unknown as React.FormEvent;

      // Turnstile required early return does NOT call reset
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(useAuthStore.getState().error).toContain('security verification');
      expect(resetSpy).not.toHaveBeenCalled();

      // Provide token, test short password and unchecked terms early returns
      act(() => {
        result.current.handleTurnstileTokenChange('tok-1');
        result.current.setEmail('reader@bookarium.test');
        result.current.setPassword('short');
        result.current.setConfirmPassword('short');
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(useAuthStore.getState().error).toMatch(/at least 8 characters/i);
      expect(resetSpy).not.toHaveBeenCalled();

      act(() => {
        result.current.setPassword('ValidPass1!');
        result.current.setConfirmPassword('ValidPass1!');
        result.current.setAgreedToTerms(false);
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(useAuthStore.getState().error).toMatch(/Terms of Service/i);

      // Successful sign_up with needsEmailConfirmation
      act(() => {
        result.current.setFullName('Jane Reader');
        result.current.setAgreedToTerms(true);
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(signUpSpy).toHaveBeenCalledWith('reader@bookarium.test', 'ValidPass1!', 'Jane Reader', 'tok-1');
      expect(result.current.verificationEmailSent).toBe(true);
      expect(result.current.authContentKey).toBe('auth-modal-content-verify-sent');
      expect(resetSpy).toHaveBeenCalled();

      // sign_in
      act(() => {
        useAuthStore.setState({ authModalView: 'sign_in' });
        result.current.handleTurnstileTokenChange('tok-in');
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(signInSpy).toHaveBeenCalledWith('reader@bookarium.test', 'ValidPass1!', 'tok-in');

      // magic_link
      act(() => {
        useAuthStore.setState({ authModalView: 'magic_link' });
        result.current.handleTurnstileTokenChange('tok-otp');
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(otpSpy).toHaveBeenCalledWith('reader@bookarium.test', 'tok-otp');
      expect(result.current.magicLinkSent).toBe(true);

      // forgot_password
      act(() => {
        useAuthStore.setState({ authModalView: 'forgot_password' });
        result.current.handleTurnstileTokenChange('tok-fp');
      });
      await act(async () => {
        await result.current.handleSubmit(fakeEvent);
      });
      expect(forgotSpy).toHaveBeenCalledWith('reader@bookarium.test', 'tok-fp');
      expect(result.current.resetPasswordSent).toBe(true);

      // OAuth
      await act(async () => {
        await result.current.handleOAuth('google');
      });
      expect(oauthSpy).toHaveBeenCalledWith('google');

      // Resend verification: missing token notice
      await act(async () => {
        await result.current.handleResendVerification();
      });
      expect(result.current.resendNotice).toMatch(/security check/i);

      // Resend verification: success with token override starts cooldown
      vi.useFakeTimers();
      await act(async () => {
        await result.current.handleResendVerification('tok-resend');
      });
      expect(resendSpy).toHaveBeenCalledWith('reader@bookarium.test', 'tok-resend');
      expect(result.current.resendSuccess).toBe(true);
      expect(result.current.resendCooldown).toBeGreaterThan(0);

      // Advance past 5s resendSuccess banner reset & 60s cooldown
      act(() => {
        vi.advanceTimersByTime(61_000);
      });
      expect(result.current.resendSuccess).toBe(false);

      // Resend error message & thrown rejection
      await act(async () => {
        await result.current.handleResendVerification('tok-err');
      });
      expect(useAuthStore.getState().error).toBe('Rate limited');

      await act(async () => {
        await result.current.handleResendVerification('tok-throw');
      });
      expect(useAuthStore.getState().error).toBe('Failed to resend verification email. Please try again.');
    } finally {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    }
  });
});
