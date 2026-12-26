import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AuthPasswordFields } from './AuthPasswordFields';

describe('AuthPasswordFields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Forgot password? in sign_in mode and toggles password visibility', () => {
    const onForgotPassword = vi.fn();
    const onToggleShowPassword = vi.fn();

    render(
      <AuthPasswordFields
        titleId="auth-test"
        authModalView="sign_in"
        password="secret"
        confirmPassword=""
        showPassword={false}
        copiedPassword={false}
        strength={{ score: 3, label: 'Strong', color: 'bg-emerald-500' }}
        onPasswordChange={vi.fn()}
        onConfirmPasswordChange={vi.fn()}
        onToggleShowPassword={onToggleShowPassword}
        onGenerateStrongPassword={vi.fn()}
        onForgotPassword={onForgotPassword}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(onForgotPassword).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(onToggleShowPassword).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText(/Confirm Password/i)).not.toBeInTheDocument();
  });

  it('renders Confirm Password, strength meter, and copied confirmation in sign_up mode', () => {
    const onGenerateStrongPassword = vi.fn();

    const { rerender } = render(
      <AuthPasswordFields
        titleId="auth-test"
        authModalView="sign_up"
        password="StrongPassword123!"
        confirmPassword="StrongPassword123!"
        showPassword={true}
        copiedPassword={false}
        strength={{ score: 3, label: 'Strong', color: 'bg-emerald-500' }}
        onPasswordChange={vi.fn()}
        onConfirmPasswordChange={vi.fn()}
        onToggleShowPassword={vi.fn()}
        onGenerateStrongPassword={onGenerateStrongPassword}
        onForgotPassword={vi.fn()}
      />
    );

    expect(screen.getByLabelText(/Confirm Password/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Suggest Strong Password' }));
    expect(onGenerateStrongPassword).toHaveBeenCalledTimes(1);

    rerender(
      <AuthPasswordFields
        titleId="auth-test"
        authModalView="sign_up"
        password="StrongPassword123!"
        confirmPassword="StrongPassword123!"
        showPassword={true}
        copiedPassword={true}
        strength={{ score: 3, label: 'Strong', color: 'bg-emerald-500' }}
        onPasswordChange={vi.fn()}
        onConfirmPasswordChange={vi.fn()}
        onToggleShowPassword={vi.fn()}
        onGenerateStrongPassword={onGenerateStrongPassword}
        onForgotPassword={vi.fn()}
      />
    );

    expect(screen.getByText('Copied to Clipboard!')).toBeInTheDocument();
  });
});
