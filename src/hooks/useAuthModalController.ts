'use client';

/**
 * @module src/hooks/useAuthModalController
 * @scope Headless authentication modal controller managing `useAuthStore`/`useBookshelfStore` bindings, form & transient state resets, Turnstile widget token handling, email verification resend cooldowns, strong password generation, strength scoring, password/magic-link/recovery/OAuth submission flows, and `authContentKey` transitions.
 * @invariant Keep all client-side validation early returns (honeypot, missing Turnstile token, password length/mismatch, unchecked ToS) strictly OUTSIDE `try/finally` so `resetTurnstileWidget()` is NOT invoked on validation errors; clean up `resendSuccessTimerRef` on modal close and unmount; and accept `turnstileRef` owned by `AuthModal`.
 * @rationale Moving ~260 lines of auth modal orchestration into a dedicated controller hook isolates submission state machines from modal chrome, focus trapping, and animation markup.
 * @adr ADR-005, ADR-008, ADR-053, ADR-055
 */

import { useState, useRef, useCallback, useEffect, type RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/stores/useAuthStore';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useCooldownTimer } from '@/hooks/useCooldownTimer';
import { useCopyFeedback } from '@/hooks/useCopyFeedback';
import {
  generateStrongPassword as generatePasswordUtil,
  evaluatePasswordStrength,
  MIN_PASSWORD_LENGTH,
} from '@/lib/password';
import {
  getTurnstileSiteKey,
  type TurnstileWidgetHandle,
} from '@/components/auth/TurnstileWidget';

export interface UseAuthModalControllerOptions {
  turnstileRef: RefObject<TurnstileWidgetHandle | null>;
}

export function useAuthModalController({ turnstileRef }: UseAuthModalControllerOptions) {
  const {
    isAuthModalOpen,
    authModalView,
    error,
    statusMessage,
    closeAuthModal,
    setAuthModalView,
    setError,
    signInWithPassword,
    signUpWithPassword,
    signInWithOtp,
    signInWithOAuth,
    resetPasswordForEmail,
    resendVerificationEmail,
  } = useAuthStore(
    useShallow((s) => ({
      isAuthModalOpen: s.isAuthModalOpen,
      authModalView: s.authModalView,
      error: s.error,
      statusMessage: s.statusMessage,
      closeAuthModal: s.closeAuthModal,
      setAuthModalView: s.setAuthModalView,
      setError: s.setError,
      signInWithPassword: s.signInWithPassword,
      signUpWithPassword: s.signUpWithPassword,
      signInWithOtp: s.signInWithOtp,
      signInWithOAuth: s.signInWithOAuth,
      resetPasswordForEmail: s.resetPasswordForEmail,
      resendVerificationEmail: s.resendVerificationEmail,
    }))
  );

  const syncWithCloud = useBookshelfStore((s) => s.syncWithCloud);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const {
    copiedKey: copiedPasswordKey,
    setCopiedKey: setCopiedPasswordKey,
    triggerCopied: triggerCopiedPassword,
  } = useCopyFeedback<'password'>(2500);
  const copiedPassword = copiedPasswordKey === 'password';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOAuthSubmitting, setIsOAuthSubmitting] = useState(false);
  const [magicLinkSent, setMagicLinkSent] = useState(false);
  const [verificationEmailSent, setVerificationEmailSent] = useState(false);
  const [resetPasswordSent, setResetPasswordSent] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const {
    secondsLeft: resendCooldown,
    startCooldown: startResendCooldown,
    resetCooldown: resetResendCooldown,
  } = useCooldownTimer();
  const [honeypot, setHoneypot] = useState('');
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const [resendNotice, setResendNotice] = useState<string | null>(null);
  const [prevIsAuthModalOpen, setPrevIsAuthModalOpen] = useState(isAuthModalOpen);

  const resetTransientFormState = useCallback(() => {
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setFullName('');
    setShowPassword(false);
    setCopiedPasswordKey(null);
    setMagicLinkSent(false);
    setVerificationEmailSent(false);
    setResetPasswordSent(false);
    setIsResending(false);
    setResendSuccess(false);
    resetResendCooldown();
    setHoneypot('');
    setCaptchaToken(null);
    setAgreedToTerms(false);
    setResendNotice(null);
  }, [resetResendCooldown, setCopiedPasswordKey]);

  if (isAuthModalOpen !== prevIsAuthModalOpen) {
    setPrevIsAuthModalOpen(isAuthModalOpen);
    if (isAuthModalOpen) {
      resetTransientFormState();
    }
  }

  const turnstileSiteKey = getTurnstileSiteKey();
  const resendSuccessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isAuthModalOpen && resendSuccessTimerRef.current !== null) {
      clearTimeout(resendSuccessTimerRef.current);
      resendSuccessTimerRef.current = null;
    }
  }, [isAuthModalOpen]);

  useEffect(() => {
    return () => {
      if (resendSuccessTimerRef.current !== null) {
        clearTimeout(resendSuccessTimerRef.current);
        resendSuccessTimerRef.current = null;
      }
    };
  }, []);

  const resetTurnstileWidget = useCallback(() => {
    setCaptchaToken(null);
    turnstileRef.current?.reset();
  }, [turnstileRef]);

  const handleTurnstileTokenChange = useCallback((token: string | null) => {
    setCaptchaToken(token);
    if (token) {
      setResendNotice(null);
    }
  }, []);

  const handleResendVerification = async (tokenOverride?: string) => {
    if (!email || isResending || resendCooldown > 0) return;
    const resolvedToken =
      typeof tokenOverride === 'string' && tokenOverride.length > 0
        ? tokenOverride
        : captchaToken;
    if (turnstileSiteKey && !resolvedToken) {
      setResendNotice('Please complete the security check below before resending.');
      return;
    }

    setResendNotice(null);
    setIsResending(true);
    setError(null);
    setResendSuccess(false);

    try {
      const { error: resendErr } = resolvedToken
        ? await resendVerificationEmail(email, resolvedToken)
        : await resendVerificationEmail(email);
      if (resendErr) {
        setError(resendErr.message);
      } else {
        setResendSuccess(true);
        startResendCooldown(60);
        if (resendSuccessTimerRef.current !== null) {
          clearTimeout(resendSuccessTimerRef.current);
        }
        resendSuccessTimerRef.current = setTimeout(() => {
          resendSuccessTimerRef.current = null;
          setResendSuccess(false);
        }, 5000);
      }
    } catch {
      setError('Failed to resend verification email. Please try again.');
    } finally {
      setIsResending(false);
      resetTurnstileWidget();
    }
  };

  const generateStrongPassword = () => {
    const result = generatePasswordUtil();
    setPassword(result);
    setConfirmPassword(result);
    setShowPassword(true);

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      Promise.resolve(navigator.clipboard.writeText(result)).catch(() => {});
      triggerCopiedPassword('password');
    }
  };

  const strength = evaluatePasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (honeypot.trim().length > 0) {
      setError('Automated submission blocked.');
      return;
    }

    if (turnstileSiteKey && !captchaToken) {
      setError('Please complete the security verification check.');
      return;
    }

    if (authModalView === 'sign_up') {
      if (password.length < MIN_PASSWORD_LENGTH) {
        setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      if (!agreedToTerms) {
        setError('Please agree to the Terms of Service and confirm you meet the minimum age requirement.');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      const tokenArg = captchaToken || undefined;
      if (authModalView === 'sign_in') {
        const { error: err, user: signedInUser } = tokenArg
          ? await signInWithPassword(email, password, tokenArg)
          : await signInWithPassword(email, password);
        if (!err && signedInUser?.id) {
          await syncWithCloud(signedInUser.id);
        }
      } else if (authModalView === 'sign_up') {
        const { error: err, needsEmailConfirmation, user: signedUpUser } = tokenArg
          ? await signUpWithPassword(email, password, fullName, tokenArg)
          : await signUpWithPassword(email, password, fullName);
        if (!err) {
          if (needsEmailConfirmation) {
            setVerificationEmailSent(true);
          } else if (signedUpUser?.id) {
            await syncWithCloud(signedUpUser.id);
          }
        }
      } else if (authModalView === 'magic_link') {
        const { error: err } = tokenArg
          ? await signInWithOtp(email, tokenArg)
          : await signInWithOtp(email);
        if (!err) {
          setMagicLinkSent(true);
        }
      } else if (authModalView === 'forgot_password') {
        const { error: err } = tokenArg
          ? await resetPasswordForEmail(email, tokenArg)
          : await resetPasswordForEmail(email);
        if (!err) {
          setResetPasswordSent(true);
        }
      }
    } finally {
      setIsSubmitting(false);
      resetTurnstileWidget();
    }
  };

  const handleOAuth = async (provider: 'google' | 'github') => {
    setIsOAuthSubmitting(true);
    setError(null);
    try {
      await signInWithOAuth(provider);
    } finally {
      setIsOAuthSubmitting(false);
    }
  };

  const authContentKey = `auth-modal-content-${
    verificationEmailSent && authModalView === 'sign_up'
      ? 'verify-sent'
      : magicLinkSent && authModalView === 'magic_link'
      ? 'magic-sent'
      : resetPasswordSent && authModalView === 'forgot_password'
      ? 'reset-sent'
      : authModalView
  }`;

  return {
    isAuthModalOpen,
    authModalView,
    error,
    statusMessage,
    closeAuthModal,
    setAuthModalView,
    setError,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    fullName,
    setFullName,
    showPassword,
    setShowPassword,
    copiedPassword,
    isSubmitting,
    isOAuthSubmitting,
    magicLinkSent,
    setMagicLinkSent,
    verificationEmailSent,
    setVerificationEmailSent,
    resetPasswordSent,
    setResetPasswordSent,
    isResending,
    resendSuccess,
    resendCooldown,
    honeypot,
    setHoneypot,
    agreedToTerms,
    setAgreedToTerms,
    resendNotice,
    resetTransientFormState,
    handleTurnstileTokenChange,
    handleResendVerification,
    generateStrongPassword,
    strength,
    handleSubmit,
    handleOAuth,
    authContentKey,
  };
}
