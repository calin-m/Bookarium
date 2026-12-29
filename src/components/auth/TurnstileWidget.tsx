'use client';

/**
 * @module src/components/auth/TurnstileWidget
 * @scope Shared Cloudflare Turnstile Managed CAPTCHA widget wrapper for authentication, resend verification, and account password-reset forms.
 * @invariant Render zero external scripts, containers, or UI overhead when `getTurnstileSiteKey()` is blank or `active` is false, load `challenges.cloudflare.com/turnstile/v0/api.js` via Next.js `<Script strategy="lazyOnload">` (skipping `ReactDOM.preload` so zero un-nonced `<link rel="preload">` tags are injected while remaining trusted automatically under `'strict-dynamic'` without serializing plaintext CSP nonces into client RSC payloads), isolate per-mount widget lifecycles via `removeTurnstileInstance`, and clear tokens deterministically on reset/expiration/error callbacks.
 * @rationale Keeping CAPTCHA rendering strictly optional and keyless-graceful preserves 100% zero-config local/offline usability while hardening public auth forms in production deployments without leaking CSP nonces or emitting preload violations.
 * @adr ADR-022, ADR-080
 */

import React, { useEffect, useImperativeHandle, useRef } from 'react';
import Script from 'next/script';

export interface TurnstileRenderOptions {
  sitekey: string;
  theme?: 'light' | 'dark' | 'auto';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export interface TurnstileWidgetHandle {
  reset: () => void;
}

export interface TurnstileWidgetProps {
  active?: boolean;
  mountKey?: string | number;
  theme?: 'light' | 'dark' | 'auto';
  testId?: string;
  className?: string;
  onTokenChange: (token: string | null) => void;
  onLoadError?: (message: string) => void;
}

export function getTurnstileSiteKey(): string {
  return (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
}

function removeTurnstileInstance(widgetIdRef: React.MutableRefObject<string | null>): void {
  if (typeof window !== 'undefined' && window.turnstile && widgetIdRef.current) {
    try {
      window.turnstile.remove(widgetIdRef.current);
    } catch {
      // Ignore cleanup errors on unmounted widgets
    }
    widgetIdRef.current = null;
  }
}

const DEFAULT_TURNSTILE_ERROR =
  'Security verification failed to load or verify. Please retry or allow challenges.cloudflare.com.';

/**
 * Shared Cloudflare Turnstile explicit widget wrapper. Renders nothing when
 * `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is blank or `active` is false so zero-config
 * local/offline setups incur zero external scripts or layout overhead.
 */
export const TurnstileWidget = React.forwardRef<TurnstileWidgetHandle, TurnstileWidgetProps>(
  function TurnstileWidget(
    {
      active = true,
      mountKey,
      theme = 'auto',
      testId = 'turnstile-widget-container',
      className,
      onTokenChange,
      onLoadError,
    },
    ref
  ) {
    const siteKey = getTurnstileSiteKey();
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    const onTokenChangeRef = useRef(onTokenChange);
    const onLoadErrorRef = useRef(onLoadError);

    useEffect(() => {
      onTokenChangeRef.current = onTokenChange;
      onLoadErrorRef.current = onLoadError;
    }, [onTokenChange, onLoadError]);

    const mountWidget = React.useCallback(() => {
      if (
        !active ||
        !siteKey ||
        typeof window === 'undefined' ||
        !window.turnstile ||
        !containerRef.current
      ) {
        return;
      }

      removeTurnstileInstance(widgetIdRef);
      onTokenChangeRef.current(null);
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme,
        callback: (token: string) => {
          onTokenChangeRef.current(token);
        },
        'expired-callback': () => {
          onTokenChangeRef.current(null);
        },
        'error-callback': () => {
          onTokenChangeRef.current(null);
          onLoadErrorRef.current?.(DEFAULT_TURNSTILE_ERROR);
        },
      });
    }, [active, siteKey, theme]);

    useImperativeHandle(
      ref,
      () => ({
        reset: () => {
          onTokenChangeRef.current(null);
          if (typeof window !== 'undefined' && window.turnstile && widgetIdRef.current) {
            try {
              window.turnstile.reset(widgetIdRef.current);
            } catch {
              // Ignore reset errors on unmounted widgets
            }
          }
        },
      }),
      []
    );

    useEffect(() => {
      if (!active || !siteKey) return;
      mountWidget();
      return () => {
        removeTurnstileInstance(widgetIdRef);
      };
    }, [active, siteKey, mountKey, mountWidget]);

    if (!active || !siteKey) {
      return null;
    }

    return (
      <div className={className}>
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="lazyOnload"
          onReady={mountWidget}
          onError={() => {
            onTokenChangeRef.current(null);
            onLoadErrorRef.current?.(DEFAULT_TURNSTILE_ERROR);
          }}
        />
        <div
          ref={containerRef}
          data-testid={testId}
          className="min-h-[65px] flex items-center justify-center"
        />
      </div>
    );
  }
);
