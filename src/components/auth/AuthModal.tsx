'use client';

import React, { useRef, useId } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { X, Mail, User as UserIcon, Sparkles, AlertCircle, ArrowRight, Check } from 'lucide-react';
import { ROUTES } from '@/config/routes';
import { type AuthModalView } from '@/stores/useAuthStore';
import { useAuthModalController } from '@/hooks/useAuthModalController';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { Button } from '@/components/ui/Button';
import { AmbientSanctuaryGlow } from '@/components/ui/AmbientSanctuaryGlow';
import { Input } from '@/components/ui/Input';
import { Alert } from '@/components/ui/Alert';
import { ContentCrossfade } from '@/components/motion/ContentCrossfade';
import { motion, AnimatePresence } from 'framer-motion';
import { motionTokens } from '@/components/motion/motion-config';
import { EmailSentView } from './EmailSentView';
import { GoogleBrandIcon } from './GoogleBrandIcon';
import { AuthPasswordFields } from './AuthPasswordFields';
import {
  TurnstileWidget,
  type TurnstileWidgetHandle,
  type TurnstileRenderOptions,
  type TurnstileApi,
} from './TurnstileWidget';

export type { TurnstileRenderOptions, TurnstileApi };

export const AUTH_VIEW_CONFIG: Record<AuthModalView, { title: string; description: string; submitLabel: string }> = {
  sign_in: {
    title: 'Welcome Back',
    description: 'Sign in to access your custom bookshelves and sync reading progress across devices.',
    submitLabel: 'Sign In to Bookarium',
  },
  sign_up: {
    title: 'Create Your Bookshelf',
    description: 'Join Bookarium to organize personal reading lists and sync public domain masterworks.',
    submitLabel: 'Create Account',
  },
  forgot_password: {
    title: 'Reset Your Password',
    description: 'Enter your account email and we will send you a secure link to reset your password.',
    submitLabel: 'Send Password Reset Link',
  },
  magic_link: {
    title: 'Sign In via Magic Link',
    description: 'We will email you a secure login link with zero password required.',
    submitLabel: 'Send Magic Link',
  },
};

export const AuthModal: React.FC = () => {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle>(null);

  const {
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
  } = useAuthModalController({ turnstileRef });

  useDialogFocusTrap({
    isOpen: isAuthModalOpen,
    containerRef: cardRef,
    onClose: closeAuthModal,
    inertBackground: true,
  });

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <AnimatePresence onExitComplete={resetTransientFormState}>
      {isAuthModalOpen && (
        <motion.div
          key="auth-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: motionTokens.duration.fast, ease: motionTokens.ease.fade }}
          className="fixed inset-0 z-[10010] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
          onClick={closeAuthModal}
        >
          <motion.div
            ref={cardRef}
            data-testid="auth-modal-card"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.2, ease: motionTokens.ease.smooth }}
            className="relative w-full max-w-md max-h-[calc(100dvh-2rem)] sm:max-h-[90dvh] bg-card border border-border rounded-2xl shadow-2xl overflow-hidden flex flex-col text-foreground"
            onClick={(e) => e.stopPropagation()}
          >
        <AmbientSanctuaryGlow tone="warm" scale="compact" className="opacity-75" />

        {/* Header */}
        <div
          data-testid="auth-modal-header"
          className="relative z-10 shrink-0 flex items-start justify-between gap-4 px-5 pt-4 pb-2 sm:px-8 sm:pt-8 sm:pb-3"
        >
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-mono font-bold bg-primary/10 text-primary border border-primary/30">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Bookarium Cloud</span>
            </div>
            <ContentCrossfade transitionKey={`auth-modal-header-${authModalView}`} className="space-y-1">
              <h2 id={titleId} className="text-xl sm:text-2xl font-serif font-bold text-foreground">
                {AUTH_VIEW_CONFIG[authModalView].title}
              </h2>
              <p className="text-xs text-muted-foreground font-sans">
                {AUTH_VIEW_CONFIG[authModalView].description}
              </p>
            </ContentCrossfade>
          </div>

          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close Authentication Modal"
            className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted transition-all cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          data-testid="auth-modal-scroll-body"
          className="relative z-10 flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-4 pt-1 sm:px-8 sm:pb-8 sm:pt-3 space-y-3 sm:space-y-6"
        >

        {/* Status / Verification Notice Banner */}
        {statusMessage && (
          <Alert variant="success" icon={<Check className="w-4 h-4 shrink-0" />}>
            {statusMessage}
          </Alert>
        )}

        {/* Error Alert with Optional Resend Action if Email Not Confirmed */}
        {error && (
          <Alert
            variant="error"
            icon={<AlertCircle className="w-4 h-4 shrink-0" />}
            footer={
              error.toLowerCase().includes('email not confirmed') ? (
                <div className="pt-1.5 space-y-1.5 border-t border-destructive/20">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-foreground/80">
                      Didn&apos;t receive or link expired?
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void handleResendVerification();
                      }}
                      disabled={isResending || resendCooldown > 0}
                      className="text-[11px] font-mono shrink-0 cursor-pointer h-7 px-2"
                    >
                      {isResending
                        ? 'Sending...'
                        : resendCooldown > 0
                        ? `Wait ${resendCooldown}s`
                        : 'Resend Link'}
                    </Button>
                  </div>
                  {resendNotice && (
                    <p className="text-[11px] font-mono text-amber-800 dark:text-amber-300 sepia:text-amber-300">
                      {resendNotice}
                    </p>
                  )}
                </div>
              ) : undefined
            }
          >
            {error}
          </Alert>
        )}

        <ContentCrossfade
          transitionKey={authContentKey}
          className="space-y-3 sm:space-y-4"
        >
          {/* Verification Email Sent Screen (Sign Up) */}
          {verificationEmailSent && authModalView === 'sign_up' ? (
            <EmailSentView
              email={email}
              messagePrefix="We sent a verification link to"
              subtitle="Please click the link in your email to activate your account. Verification links expire in 1 hour."
              resendSuccess={resendSuccess}
              onResend={handleResendVerification}
              isResending={isResending}
              resendCooldown={resendCooldown}
              onBackToSignIn={() => {
                setVerificationEmailSent(false);
                setAuthModalView('sign_in');
              }}
              backButtonLabel="Go to Sign In"
            />
          ) : /* Magic Link Sent Success */
          magicLinkSent && authModalView === 'magic_link' ? (
            <EmailSentView
              email={email}
              messagePrefix="We sent a magic sign-in link to"
              onBackToSignIn={() => {
                setMagicLinkSent(false);
                setAuthModalView('sign_in');
              }}
            />
          ) : /* Password Reset Email Sent Success */
          resetPasswordSent && authModalView === 'forgot_password' ? (
            <EmailSentView
              email={email}
              messagePrefix="We sent a password reset link to"
              subtitle="Click the link in your email to set a new password."
              onBackToSignIn={() => {
                setResetPasswordSent(false);
                setAuthModalView('sign_in');
              }}
            />
          ) : (
            <>
              {/* Form */}
              <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-4">
            {(authModalView === 'sign_in' || authModalView === 'sign_up') && (
              <div className="space-y-2.5 sm:space-y-4">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  isLoading={isOAuthSubmitting}
                  disabled={isSubmitting || isOAuthSubmitting}
                  onClick={() => handleOAuth('google')}
                  data-testid="google-oauth-button"
                  className="w-full h-9 sm:h-10 font-mono text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <GoogleBrandIcon />
                  <span>Continue with Google</span>
                </Button>

                {authModalView === 'sign_up' && (
                  <p className="text-[10px] text-muted-foreground text-center leading-snug font-sans -mt-1">
                    Continuing with Google creates an account under our{' '}
                    <Link
                      href={ROUTES.TERMS} prefetch={false}
                      onClick={closeAuthModal}
                      className="text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                    >
                      Terms of Service
                    </Link>{' '}
                    and{' '}
                    <Link
                      href={ROUTES.PRIVACY} prefetch={false}
                      onClick={closeAuthModal}
                      className="text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                    >
                      Privacy Architecture
                    </Link>
                    .
                  </p>
                )}

                <div className="relative flex items-center justify-center">
                  <div className="w-full border-t border-border" />
                  <span className="bg-card px-3 text-[10px] font-mono uppercase tracking-widest text-muted-foreground shrink-0">
                    or continue with email
                  </span>
                  <div className="w-full border-t border-border" />
                </div>
              </div>
            )}

            <div className="sr-only" aria-hidden="true">
              <label htmlFor={`${titleId}-website`}>Website</label>
              <input
                id={`${titleId}-website`}
                type="text"
                name="website_url"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                data-testid="auth-honeypot-input"
              />
            </div>

            {authModalView === 'sign_up' && (
              <div className="space-y-0.5 sm:space-y-1">
                <label
                  htmlFor={`${titleId}-full-name`}
                  className="text-xs font-mono uppercase text-muted-foreground flex items-center gap-1.5"
                >
                  <UserIcon className="w-3 h-3" /> Full Name
                </label>
                <Input
                  id={`${titleId}-full-name`}
                  type="text"
                  autoComplete="name"
                  placeholder="Jane Austen"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="h-10 sm:h-11 text-base sm:text-xs font-mono"
                  required
                />
              </div>
            )}

            <div className="space-y-0.5 sm:space-y-1">
              <label
                htmlFor={`${titleId}-email`}
                className="text-xs font-mono uppercase text-muted-foreground flex items-center gap-1.5"
              >
                <Mail className="w-3 h-3" /> Email Address
              </label>
              <Input
                id={`${titleId}-email`}
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(error)}
                placeholder="reader@bookarium.org"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 sm:h-11 text-base sm:text-xs font-mono"
                required
              />
            </div>

            {authModalView !== 'magic_link' && authModalView !== 'forgot_password' && (
              <AuthPasswordFields
                titleId={titleId}
                authModalView={authModalView}
                password={password}
                confirmPassword={confirmPassword}
                showPassword={showPassword}
                copiedPassword={copiedPassword}
                strength={strength}
                onPasswordChange={setPassword}
                onConfirmPasswordChange={setConfirmPassword}
                onToggleShowPassword={() => setShowPassword(!showPassword)}
                onGenerateStrongPassword={generateStrongPassword}
                onForgotPassword={() => {
                  setError(null);
                  setAuthModalView('forgot_password');
                }}
              />
            )}

            <TurnstileWidget
              ref={turnstileRef}
              active={isAuthModalOpen}
              mountKey={authModalView}
              onTokenChange={handleTurnstileTokenChange}
              onLoadError={setError}
              className="pt-1 flex justify-center"
            />

            {authModalView === 'sign_up' && (
              <div className="flex items-start gap-2.5 pt-0.5 sm:pt-1.5">
                <input
                  id="auth-tos-agreement"
                  type="checkbox"
                  checked={agreedToTerms}
                  onChange={(e) => {
                    setAgreedToTerms(e.target.checked);
                    if (e.target.checked && error?.includes('Terms of Service')) {
                      setError(null);
                    }
                  }}
                  aria-required="true"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-border accent-primary cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary"
                />
                <label
                  htmlFor="auth-tos-agreement"
                  className="text-[11px] text-muted-foreground leading-snug sm:leading-relaxed font-sans cursor-pointer"
                >
                  I confirm that I am at least 13 years of age (or the digital age of consent in my jurisdiction) and agree to the{' '}
                  <Link
                    href={ROUTES.TERMS} prefetch={false}
                    onClick={closeAuthModal}
                    className="text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                  >
                    Terms of Service
                  </Link>
                  ,{' '}
                  <Link
                    href={ROUTES.PRIVACY} prefetch={false}
                    onClick={closeAuthModal}
                    className="text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                  >
                    Privacy Architecture
                  </Link>
                  , and{' '}
                  <Link
                    href={ROUTES.COPYRIGHT} prefetch={false}
                    onClick={closeAuthModal}
                    className="text-foreground underline underline-offset-2 hover:text-primary transition-colors"
                  >
                    Copyright Governance
                  </Link>
                  .
                </label>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSubmitting}
              className="w-full h-9 sm:h-10 font-mono text-xs uppercase tracking-wider font-bold"
            >
              <span>{AUTH_VIEW_CONFIG[authModalView].submitLabel}</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
            </Button>
          </form>

          {/* View Switchers */}
          <div className="pt-2 sm:pt-3 border-t border-border flex items-center justify-between text-xs font-mono text-muted-foreground">
            {authModalView === 'sign_in' ? (
              <>
                <button
                  type="button"
                  onClick={() => setAuthModalView('magic_link')}
                  className="hover:text-primary transition-colors cursor-pointer"
                >
                  Use Magic Link
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalView('sign_up')}
                  className="text-primary font-bold hover:underline cursor-pointer"
                >
                  Sign Up &rarr;
                </button>
              </>
            ) : authModalView === 'sign_up' ? (
              <>
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => setAuthModalView('sign_in')}
                  className="text-primary font-bold hover:underline cursor-pointer"
                >
                  Sign In &rarr;
                </button>
              </>
            ) : authModalView === 'forgot_password' ? (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setAuthModalView('sign_in');
                }}
                className="hover:text-primary transition-colors cursor-pointer mx-auto"
              >
                &larr; Back to Sign In
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalView('sign_in')}
                className="hover:text-primary transition-colors cursor-pointer mx-auto"
              >
                &larr; Back to Email & Password Sign In
              </button>
            )}
          </div>
        </>
      )}
    </ContentCrossfade>
          </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};