import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { PublicShellClient } from './PublicShellClient';
import * as themeStoreModule from '@/stores/useThemeStore';
import * as clientErrorReporterModule from '@/lib/client-error-reporter';

let capturedBeforeSend: ((event: { type: string; url: string }) => unknown) | undefined;

vi.mock('@vercel/analytics/next', () => ({
  Analytics: ({
    beforeSend,
  }: {
    beforeSend?: (event: { type: string; url: string }) => unknown;
  }) => {
    capturedBeforeSend = beforeSend;
    return <div data-testid="public-vercel-analytics" />;
  },
}));

describe('PublicShellClient', () => {
  const originalWebdriver = Object.getOwnPropertyDescriptor(window.navigator, 'webdriver');

  afterEach(() => {
    if (originalWebdriver) {
      Object.defineProperty(window.navigator, 'webdriver', originalWebdriver);
    } else {
      Object.defineProperty(window.navigator, 'webdriver', {
        value: undefined,
        configurable: true,
      });
    }
    capturedBeforeSend = undefined;
    vi.restoreAllMocks();
  });

  it('initializes saved theme on mount and filters webdriver analytics events', () => {
    const initSpy = vi.spyOn(themeStoreModule, 'initializeTheme').mockImplementation(() => {});
    const handlerDispose = vi.fn();
    const errorHandlerSpy = vi
      .spyOn(clientErrorReporterModule, 'installGlobalClientErrorHandlers')
      .mockReturnValue(handlerDispose);
    const { unmount } = render(<PublicShellClient />);

    expect(initSpy).toHaveBeenCalledWith('light');
    expect(errorHandlerSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('public-vercel-analytics')).toBeInTheDocument();
    expect(capturedBeforeSend).toBeDefined();

    const sampleEvent = { type: 'pageview', url: '/genres' };
    Object.defineProperty(window.navigator, 'webdriver', { value: false, configurable: true });
    expect(capturedBeforeSend!(sampleEvent)).toEqual(sampleEvent);

    Object.defineProperty(window.navigator, 'webdriver', { value: true, configurable: true });
    expect(capturedBeforeSend!(sampleEvent)).toBeNull();

    unmount();
    expect(handlerDispose).toHaveBeenCalledTimes(1);
  });
});
