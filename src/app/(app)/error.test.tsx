import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import RouteError, { CHUNK_RELOAD_STORAGE_KEY, isChunkLoadError } from './error';

describe('RouteError Component', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const message = args.map(String).join(' ');
      if (message.includes('[AppRouter:FatalBoundary]')) {
        return;
      }
      console.warn(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders heading, description, and action buttons', () => {
    const resetMock = vi.fn();
    const testError = new Error('Test rendering fault');

    render(<RouteError error={testError} reset={resetMock} />);

    const alertMain = screen.getByRole('alert');
    expect(alertMain).toBeInTheDocument();
    expect(alertMain.tagName).toBe('MAIN');
    expect(alertMain).toHaveAttribute('id', 'main-content');
    expect(screen.getByTestId('ambient-sanctuary-glow')).toHaveAttribute('data-tone', 'alert');
    expect(screen.getByRole('heading', { name: /a disturbance in the library/i })).toBeInTheDocument();
    expect(screen.getByText(/the volume or section you requested/i)).toBeInTheDocument();
    expect(consoleErrorSpy).toHaveBeenCalledWith('[AppRouter:FatalBoundary]', testError);
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
    const catalogLink = screen.getByRole('link', { name: /return to catalog/i });
    expect(catalogLink).toHaveAttribute('href', '/');
    expect(catalogLink.querySelector('button')).toBeNull();
  });

  it('renders error digest when provided', () => {
    const resetMock = vi.fn();
    const testError = Object.assign(new Error('Cryptic fault'), { digest: '12345abcdef' });

    render(<RouteError error={testError} reset={resetMock} />);

    expect(screen.getByText(/error digest: 12345abcdef/i)).toBeInTheDocument();
    expect(consoleErrorSpy).toHaveBeenCalledWith('[AppRouter:FatalBoundary]', testError);
  });

  it('calls reset handler when Try Again button is clicked', () => {
    const resetMock = vi.fn();
    const testError = new Error('Recoverable fault');

    render(<RouteError error={testError} reset={resetMock} />);

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(resetMock).toHaveBeenCalledTimes(1);
    expect(consoleErrorSpy).toHaveBeenCalledWith('[AppRouter:FatalBoundary]', testError);
    expect(screen.getByRole('alert').firstElementChild).toHaveClass('rounded-3xl');
  });

  it('detects ChunkLoadError and performs a one-time online reload with offline/repeat fallback copy', () => {
    window.sessionStorage.clear();
    expect(isChunkLoadError(Object.assign(new Error('boom'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new Error('Loading chunk 42 failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Unrelated error'))).toBe(false);

    const reloadMock = vi.fn();
    const chunkError = Object.assign(new Error('Loading chunk 99 failed.'), {
      name: 'ChunkLoadError',
    });

    const { unmount } = render(
      <RouteError error={chunkError} reset={vi.fn()} onReloadPage={reloadMock} />
    );
    expect(reloadMock).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe(window.location.pathname);
    expect(screen.getByRole('heading', { name: /updated edition available/i })).toBeInTheDocument();
    expect(screen.getByText(/newer version of bookarium was deployed/i)).toBeInTheDocument();
    unmount();

    // Repeat error on same pathname must not loop reload
    render(<RouteError error={chunkError} reset={vi.fn()} onReloadPage={reloadMock} />);
    expect(reloadMock).toHaveBeenCalledTimes(1);
    window.sessionStorage.clear();

    // Offline chunk error skips reload and surfaces reconnect guidance
    const onlineDesc = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    try {
      render(<RouteError error={chunkError} reset={vi.fn()} onReloadPage={reloadMock} />);
      expect(reloadMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/could not load while offline/i)).toBeInTheDocument();
    } finally {
      if (onlineDesc) {
        Object.defineProperty(window.navigator, 'onLine', onlineDesc);
      } else {
        Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
      }
      window.sessionStorage.clear();
    }
  });
});

