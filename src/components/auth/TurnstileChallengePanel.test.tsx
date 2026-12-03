import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { TurnstileChallengePanel } from './TurnstileChallengePanel';
import type { TurnstileWidgetHandle } from './TurnstileWidget';

describe('TurnstileChallengePanel', () => {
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

  it('returns null when siteKey is empty or blank', () => {
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    const { container } = render(
      <TurnstileChallengePanel
        siteKey=""
        panelTestId="test-panel"
        widgetTestId="test-widget"
        variant="gated"
        promptText="Verify"
        onToken={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders auto-submit variant with Cancel button, handles token, reset, and error banner', () => {
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAAATestPanel';
    let capturedOpts: {
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    } = {};

    window.turnstile = {
      render: vi.fn((_el, opts) => {
        capturedOpts = opts;
        return 'widget-1';
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };

    const onToken = vi.fn();
    const onError = vi.fn();
    const onCancel = vi.fn();
    const widgetRef = React.createRef<TurnstileWidgetHandle>();

    render(
      <TurnstileChallengePanel
        panelTestId="resend-panel"
        widgetTestId="resend-widget"
        variant="auto-submit"
        promptText="Complete check to resend"
        errorMessage="Verification error occurred"
        widgetRef={widgetRef}
        onToken={onToken}
        onError={onError}
        onCancel={onCancel}
        containerClassName="bg-card/80"
      />
    );

    const panel = screen.getByTestId('resend-panel');
    expect(panel).toHaveClass('bg-card/80');
    expect(screen.getByText('Complete check to resend')).toBeInTheDocument();
    expect(screen.getByTestId('resend-widget')).toBeInTheDocument();
    expect(screen.getByText('Verification error occurred')).toBeInTheDocument();

    act(() => {
      capturedOpts.callback?.('tok-123');
    });
    expect(onToken).toHaveBeenCalledWith('tok-123');

    act(() => {
      capturedOpts['error-callback']?.();
    });
    expect(onError).toHaveBeenCalledWith(
      expect.stringMatching(/Security verification failed to load or verify/i)
    );

    widgetRef.current?.reset();
    expect(window.turnstile.reset).toHaveBeenCalledWith('widget-1');

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('renders centered gated prompt without Cancel button when variant is gated', () => {
    const { container } = render(
      <TurnstileChallengePanel
        siteKey="0x4AAAAAAATestGated"
        panelTestId="gated-panel"
        widgetTestId="gated-widget"
        variant="gated"
        promptText="Gated verification"
        promptCentered={true}
        onToken={vi.fn()}
      />
    );

    expect(screen.getByTestId('gated-panel')).toBeInTheDocument();
    const prompt = screen.getByText('Gated verification');
    expect(prompt).toHaveClass('text-center');
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(container.querySelector('.animate-in')).toBeNull();
  });
});
