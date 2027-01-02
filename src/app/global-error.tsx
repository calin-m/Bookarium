'use client';

/**
 * @module src/app/global-error
 * @scope Root document-level React Error Boundary catching fatal top-level layout exceptions inside a `rounded-3xl` sanctuary card.
 */

import React, { useEffect } from 'react';
import {
  attemptOneTimeChunkReload,
  isChunkLoadError,
  reportClientError,
} from '@/lib/client-error-reporter';

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  const isChunkFault = isChunkLoadError(error);

  useEffect(() => {
    console.error('[AppRouter:RootLayoutFault]', error);
    reportClientError({
      kind: isChunkFault ? 'chunk_load' : 'boundary',
      boundary: 'global-error',
      name: error?.name || 'Error',
      message: error?.message || 'Critical root layout error',
      digest: error?.digest,
    });
    attemptOneTimeChunkReload(error);
  }, [error, isChunkFault]);

  return (
    <html lang="en">
      <body
        className="min-h-dvh bg-neutral-950 text-neutral-100 flex items-center justify-center p-6 font-sans antialiased"
        style={{
          minHeight: '100dvh',
          margin: 0,
          backgroundColor: '#0a0a0a',
          color: '#f5f5f5',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <main
          id="main-content"
          tabIndex={-1}
          role="alert"
          className="max-w-md w-full bg-neutral-900 border border-neutral-800 rounded-3xl p-8 text-center space-y-6 shadow-2xl focus:outline-hidden"
          style={{
            maxWidth: '28rem',
            width: '100%',
            backgroundColor: '#171717',
            border: '1px solid #262626',
            borderRadius: '1.5rem',
            padding: '2rem',
            textAlign: 'center',
          }}
        >
          <div
            aria-hidden="true"
            className="w-14 h-14 rounded-full bg-red-500/10 text-red-400 flex items-center justify-center mx-auto text-2xl font-bold"
            style={{
              width: '3.5rem',
              height: '3.5rem',
              borderRadius: '9999px',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              color: '#f87171',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
              fontSize: '1.5rem',
              fontWeight: 700,
            }}
          >
            !
          </div>
          <div className="space-y-2" style={{ marginBottom: '1.5rem' }}>
            <h1
              className="text-2xl font-serif font-bold text-neutral-50"
              style={{ fontSize: '1.5rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#fafafa' }}
            >
              {isChunkFault ? 'Updated Edition Available' : 'Critical Library Error'}
            </h1>
            <p
              className="text-sm text-neutral-400 leading-relaxed"
              style={{ fontSize: '0.875rem', lineHeight: 1.6, margin: 0, color: '#a3a3a3' }}
            >
              {isChunkFault
                ? 'A newer version of Bookarium was deployed while this tab was open. Reload to finish loading.'
                : 'The application encountered a critical system fault at the root level.'}
            </p>
            {error.digest && (
              <p
                className="text-[11px] font-mono text-neutral-500 break-all"
                style={{ fontSize: '0.6875rem', marginTop: '0.5rem', color: '#737373', wordBreak: 'break-all' }}
              >
                Digest: {error.digest}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => reset()}
            className="w-full py-2.5 px-4 bg-amber-600 hover:bg-amber-500 text-neutral-950 font-semibold rounded-xl transition-colors text-sm"
            style={{
              width: '100%',
              padding: '0.625rem 1rem',
              backgroundColor: '#d97706',
              color: '#0a0a0a',
              fontWeight: 600,
              borderRadius: '0.75rem',
              border: 'none',
              fontSize: '0.875rem',
              cursor: 'pointer',
            }}
          >
            Reload Sanctuary
          </button>
        </main>
      </body>
    </html>
  );
}

