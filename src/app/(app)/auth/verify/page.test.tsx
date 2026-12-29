import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import AuthVerifyPage from './page';
import { ROUTES } from '@/config/routes';

const mockGetAllCookies = vi.fn(() => [] as Array<{ name: string; value: string }>);

vi.mock('next/headers', () => ({
  cookies: vi.fn(async () => ({
    getAll: () => mockGetAllCookies(),
  })),
}));

describe('AuthVerifyPage', () => {
  beforeEach(() => {
    mockGetAllCookies.mockReset();
    mockGetAllCookies.mockReturnValue([]);
  });
  it('renders a POST form to /auth/callback with hidden token_hash, type, and sanitized next inputs', async () => {
    const element = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_signup_123',
        type: 'signup',
        next: '/bookshelf',
      }),
    });

    const { container } = render(element);
    expect(screen.getByRole('heading', { name: /Confirm Your Email Address/i })).toBeInTheDocument();
    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    expect(form?.getAttribute('method')).toBe('POST');
    expect(form?.getAttribute('action')).toBe(ROUTES.AUTH_CALLBACK);
    expect(container.querySelector('input[name="token_hash"]')).toHaveValue('tok_signup_123');
    expect(container.querySelector('input[name="type"]')).toHaveValue('signup');
    expect(container.querySelector('input[name="next"]')).toHaveValue('/bookshelf');
    expect(screen.getByRole('button', { name: /Verify Email & Continue/i })).toBeInTheDocument();
  });

  it('renders contextual copy for account deletion, password recovery, email change, and magic links', async () => {
    const deletionEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_del',
        type: 'magiclink',
        next: ROUTES.CONFIRM_DELETION,
      }),
    });
    const { unmount } = render(deletionEl);
    expect(screen.getByRole('heading', { name: /Confirm Deletion Link/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue to Deletion Portal/i })).toBeInTheDocument();
    unmount();

    const recoveryEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_rec',
        type: 'recovery',
        next: '/?recovery=true',
      }),
    });
    const recRender = render(recoveryEl);
    expect(screen.getByRole('heading', { name: /Continue Password Reset/i })).toBeInTheDocument();
    recRender.unmount();

    const emailChangeEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_chg',
        type: 'email_change',
      }),
    });
    const chgRender = render(emailChangeEl);
    expect(screen.getByRole('heading', { name: /Confirm Email Address Change/i })).toBeInTheDocument();
    chgRender.unmount();

    const magicEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: ['tok_magic'],
        type: 'magiclink',
        next: 'https://evil.example/phish',
      }),
    });
    const { container } = render(magicEl);
    expect(screen.getByRole('heading', { name: /Complete Email Sign-In/i })).toBeInTheDocument();
    expect(container.querySelector('input[name="next"]')).toHaveValue('/');
  });

  it('renders invalid link fallback when token_hash or type is missing, unsupported, or oversized', async () => {
    const missingEl = await AuthVerifyPage({
      searchParams: Promise.resolve({ type: 'magiclink' }),
    });
    const first = render(missingEl);
    expect(screen.getByRole('heading', { name: /Invalid or Expired Link/i })).toBeInTheDocument();
    first.unmount();

    const oversizedEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'a'.repeat(513),
        type: 'magiclink',
      }),
    });
    const second = render(oversizedEl);
    expect(screen.getByRole('heading', { name: /Invalid or Expired Link/i })).toBeInTheDocument();
    second.unmount();

    const badTypeEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_valid',
        type: 'unknown_type',
      }),
    });
    render(badTypeEl);
    expect(screen.getByRole('heading', { name: /Invalid or Expired Link/i })).toBeInTheDocument();
  });

  it('Batch B (SEC-14): shows active-session warning for magiclink/email/signup/invite when an auth cookie exists', async () => {
    mockGetAllCookies.mockReturnValue([{ name: 'sb-project-auth-token.0', value: 'tok' }]);

    for (const type of ['magiclink', 'email', 'signup', 'invite']) {
      const el = await AuthVerifyPage({
        searchParams: Promise.resolve({
          token_hash: `tok_${type}`,
          type,
          next: '/account',
        }),
      });
      const { unmount } = render(el);
      const warning = screen.getByTestId('active-session-warning');
      expect(warning).toHaveAttribute('role', 'note');
      unmount();
    }

    // CQ-7: magiclink pointing to /account?recovery=true must still warn signed-in users
    const spoofRecEl = await AuthVerifyPage({
      searchParams: Promise.resolve({
        token_hash: 'tok_ml_rec',
        type: 'magiclink',
        next: '/account?recovery=true',
      }),
    });
    const r0 = render(spoofRecEl);
    expect(screen.getByTestId('active-session-warning')).toHaveAttribute('role', 'note');
    r0.unmount();

    // Recovery, email_change, and deletion confirmation flows suppress the switch warning
    const recoveryEl = await AuthVerifyPage({
      searchParams: Promise.resolve({ token_hash: 'tok_rec', type: 'recovery', next: '/?recovery=true' }),
    });
    const r1 = render(recoveryEl);
    expect(screen.queryByTestId('active-session-warning')).not.toBeInTheDocument();
    r1.unmount();

    const changeEl = await AuthVerifyPage({
      searchParams: Promise.resolve({ token_hash: 'tok_chg', type: 'email_change' }),
    });
    const r2 = render(changeEl);
    expect(screen.queryByTestId('active-session-warning')).not.toBeInTheDocument();
    r2.unmount();

    const delEl = await AuthVerifyPage({
      searchParams: Promise.resolve({ token_hash: 'tok_del', type: 'magiclink', next: ROUTES.CONFIRM_DELETION }),
    });
    const r3 = render(delEl);
    expect(screen.queryByTestId('active-session-warning')).not.toBeInTheDocument();
    r3.unmount();
  });
});
