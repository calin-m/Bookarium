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
});
