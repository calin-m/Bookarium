'use client';

/**
 * @module src/components/auth/AuthPasswordFields
 * @scope Password, show/hide toggle, `Forgot password?` / `Suggest Strong Password` clipboard action, `sign_up` Confirm Password field, and live `<PasswordStrengthMeter />` for `AuthModal`.
 * @invariant Keep `htmlFor`/`id` bindings deterministic via `titleId`, enforce `MIN_PASSWORD_LENGTH` on `sign_up` inputs, and preserve the `"Copied to Clipboard!"` confirmation state.
 * @rationale Isolating ~110 lines of password inputs keeps `AuthModal` focused on dialog layout, Turnstile lifecycle, and view transitions without coupling to Account re-authentication fields.
 * @adr ADR-005, ADR-008
 */

import React from 'react';
import { Check, Eye, EyeOff, KeyRound, Lock } from 'lucide-react';
import type { AuthModalView } from '@/stores/useAuthStore';
import { MIN_PASSWORD_LENGTH, type PasswordStrength } from '@/lib/password';
import { Input } from '@/components/ui/Input';
import { PasswordStrengthMeter } from '@/components/ui/PasswordStrengthMeter';

export interface AuthPasswordFieldsProps {
  titleId: string;
  authModalView: AuthModalView;
  password: string;
  confirmPassword: string;
  showPassword: boolean;
  copiedPassword: boolean;
  strength: PasswordStrength;
  onPasswordChange: (val: string) => void;
  onConfirmPasswordChange: (val: string) => void;
  onToggleShowPassword: () => void;
  onGenerateStrongPassword: () => void;
  onForgotPassword: () => void;
}

export const AuthPasswordFields: React.FC<AuthPasswordFieldsProps> = ({
  titleId,
  authModalView,
  password,
  confirmPassword,
  showPassword,
  copiedPassword,
  strength,
  onPasswordChange,
  onConfirmPasswordChange,
  onToggleShowPassword,
  onGenerateStrongPassword,
  onForgotPassword,
}) => {
  return (
    <div className="space-y-1 sm:space-y-1.5">
      <div className="flex items-center justify-between">
        <label
          htmlFor={`${titleId}-password`}
          className="text-xs font-mono uppercase text-muted-foreground flex items-center gap-1.5"
        >
          <Lock className="w-3 h-3" /> Password
        </label>
        {authModalView === 'sign_in' && (
          <button
            type="button"
            onClick={onForgotPassword}
            className="text-[11px] font-mono text-primary hover:underline cursor-pointer transition-colors"
          >
            Forgot password?
          </button>
        )}
        {authModalView === 'sign_up' && (
          <button
            type="button"
            onClick={onGenerateStrongPassword}
            className="inline-flex items-center gap-1 text-[11px] font-mono text-primary hover:underline cursor-pointer transition-colors"
            aria-label="Suggest Strong Password"
          >
            {copiedPassword ? (
              <span role="status" aria-live="polite" className="inline-flex items-center gap-1">
                <Check className="w-3 h-3 text-success" />
                <span className="text-success font-bold">Copied to Clipboard!</span>
              </span>
            ) : (
              <>
                <KeyRound className="w-3 h-3" />
                <span>Suggest Strong Password</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="relative">
        <Input
          id={`${titleId}-password`}
          type={showPassword ? 'text' : 'password'}
          placeholder="••••••••••••"
          value={password}
          onChange={(e) => onPasswordChange(e.target.value)}
          autoComplete={authModalView === 'sign_up' ? 'new-password' : 'current-password'}
          className="h-10 sm:h-11 text-base sm:text-xs font-mono pr-9"
          required
          minLength={authModalView === 'sign_up' ? MIN_PASSWORD_LENGTH : 6}
        />
        <button
          type="button"
          onClick={onToggleShowPassword}
          aria-pressed={showPassword}
          aria-label={showPassword ? 'Hide password' : 'Show password'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
        >
          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      </div>

      {authModalView === 'sign_up' && (
        <div className="space-y-1 sm:space-y-1.5 pt-1 sm:pt-1.5">
          <label
            htmlFor={`${titleId}-confirm-password`}
            className="text-xs font-mono uppercase text-muted-foreground flex items-center gap-1.5"
          >
            <Lock className="w-3 h-3" /> Confirm Password
          </label>
          <div className="relative">
            <Input
              id={`${titleId}-confirm-password`}
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••••••"
              value={confirmPassword}
              onChange={(e) => onConfirmPasswordChange(e.target.value)}
              autoComplete="new-password"
              className="h-10 sm:h-11 text-base sm:text-xs font-mono pr-9"
              required
              minLength={MIN_PASSWORD_LENGTH}
            />
          </div>
        </div>
      )}

      {authModalView === 'sign_up' && password.length > 0 && (
        <div className="pt-1 animate-in fade-in duration-150">
          <PasswordStrengthMeter strength={strength} />
        </div>
      )}
    </div>
  );
};
