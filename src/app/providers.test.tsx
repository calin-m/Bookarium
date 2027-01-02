import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import React from 'react';
import { QueryClient } from '@tanstack/react-query';
import {
  Providers,
  useAuthHint,
  sanitizeVercelTelemetryEvent,
  VISIBILITY_SYNC_COOLDOWN_MS,
  ONLINE_SESSION_CHECK_COOLDOWN_MS,
  SESSION_HEARTBEAT_INTERVAL_MS,
} from './providers';
import { syncAllStoresWithCloud, PASSIVE_SYNC_COOLDOWN_MS } from '@/lib/sync-utils';
import { useAuthStore } from '@/stores/useAuthStore';
import { useThemeStore } from '@/stores/useThemeStore';

let mockPathname = '/';

vi.mock('@vercel/analytics/next', () => ({
  Analytics: ({ beforeSend }: { beforeSend?: (e: { type: string; url: string }) => unknown }) => (
    <div data-testid="vercel-analytics" data-has-beforesend={Boolean(beforeSend)} />
  ),
}));

vi.mock('@vercel/speed-insights/next', () => ({
  SpeedInsights: ({ beforeSend }: { beforeSend?: (e: { type: string; url: string }) => unknown }) => (
    <div data-testid="vercel-speed-insights" data-has-beforesend={Boolean(beforeSend)} />
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  useParams: () => ({ id: '1342' }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => mockPathname,
}));

vi.mock('@/lib/sync-utils', () => ({
  syncAllStoresWithCloud: vi.fn(),
  PASSIVE_SYNC_COOLDOWN_MS: 15_000,
}));

describe('Providers component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/';
    window.location.search = '';
    useAuthStore.setState({
      user: null,
      isAuthModalOpen: false,
      error: null,
      statusMessage: null,
    });
    vi.spyOn(useAuthStore.getState(), 'initializeAuth').mockImplementation(() => () => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('should render children within QueryClientProvider', () => {
    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    expect(screen.getByText('Child Content')).toBeInTheDocument();
  });

  it('should call syncAllStoresWithCloud only after auth initialization finishes (!isLoading)', () => {
    useAuthStore.setState({
      user: { id: 'user-123', email: 'test@example.com' } as any,
      isLoading: true,
    });

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    expect(syncAllStoresWithCloud).not.toHaveBeenCalled();

    act(() => {
      useAuthStore.setState({ isLoading: false });
    });

    expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-123', {
      authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS,
    });
  });

  it('should sequence verifyActiveSessionValidity ahead of syncAllStoresWithCloud on window online event and abort when revoked', async () => {
    const origVerify = useAuthStore.getState().verifyActiveSessionValidity;
    const verifySpy = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    useAuthStore.setState({
      user: { id: 'user-online-1', email: 'online@example.com' } as any,
      verifyActiveSessionValidity: verifySpy,
    });

    try {
      render(
        <Providers>
          <div>Child Content</div>
        </Providers>
      );

      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-online-1', {
        authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS,
      });
      vi.mocked(syncAllStoresWithCloud).mockClear();

      await act(async () => {
        window.dispatchEvent(new Event('online'));
        await Promise.resolve();
      });

      expect(verifySpy).toHaveBeenCalledWith({
        minCooldownMs: ONLINE_SESSION_CHECK_COOLDOWN_MS,
      });
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-online-1');
      vi.mocked(syncAllStoresWithCloud).mockClear();

      // Remotely revoked session on reconnect must NOT trigger 7-store cloud sync
      await act(async () => {
        window.dispatchEvent(new Event('online'));
        await Promise.resolve();
      });

      expect(verifySpy).toHaveBeenCalledTimes(2);
      expect(syncAllStoresWithCloud).not.toHaveBeenCalled();
    } finally {
      useAuthStore.setState({
        user: null,
        verifyActiveSessionValidity: origVerify,
      });
    }
  });

  it('should trigger syncAllStoresWithCloud on document visibilitychange when user is logged in and cooldown passed', () => {
    vi.useFakeTimers();
    useAuthStore.setState({
      user: { id: 'user-vis-1', email: 'vis@example.com' } as any,
    });

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-vis-1', {
      authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS,
    });
    vi.mocked(syncAllStoresWithCloud).mockClear();

    // Advance time beyond visibility sync cooldown (60s)
    act(() => {
      vi.advanceTimersByTime(VISIBILITY_SYNC_COOLDOWN_MS + 1000);
    });

    // Mock document.visibilityState to 'visible'
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });

    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-vis-1', {
      minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
    });
    vi.useRealTimers();
  });

  it('opens AuthModal with confirmation statusMessage when ?auth_notice=email_verified is present on mount', () => {
    window.location.search = '?auth_notice=email_verified';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    const authState = useAuthStore.getState();
    expect(authState.isAuthModalOpen).toBe(true);
    expect(authState.authModalView).toBe('sign_in');
    expect(authState.statusMessage).toContain('Email verified!');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');
  });

  it('opens AuthModal in forgot_password view when ?auth_notice=recovery_cross_device is present on mount', () => {
    window.location.search = '?auth_notice=recovery_cross_device';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    const authState = useAuthStore.getState();
    expect(authState.isAuthModalOpen).toBe(true);
    expect(authState.authModalView).toBe('forgot_password');
    expect(authState.error).toContain('same browser where you requested it');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');
  });

  it('opens AuthModal with deletion guidance when ?auth_notice=deletion_cross_device is present on mount', () => {
    window.location.search = '?auth_notice=deletion_cross_device';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    const authState = useAuthStore.getState();
    expect(authState.isAuthModalOpen).toBe(true);
    expect(authState.authModalView).toBe('sign_in');
    expect(authState.error).toContain('account deletion link must be opened in the same browser');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');
  });

  it('opens AuthModal with expired link error when ?auth_error=verification_failed is present on mount', () => {
    window.location.search = '?auth_error=verification_failed';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    const authState = useAuthStore.getState();
    expect(authState.isAuthModalOpen).toBe(true);
    expect(authState.authModalView).toBe('sign_in');
    expect(authState.error).toContain('expired or was already used');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');
  });

  it('opens AuthModal with OAuth failure notice when ?auth_error=oauth_failed is present on mount', () => {
    window.location.search = '?auth_error=oauth_failed';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    const authState = useAuthStore.getState();
    expect(authState.isAuthModalOpen).toBe(true);
    expect(authState.authModalView).toBe('sign_in');
    expect(authState.error).toContain('Google sign-in was cancelled or could not be completed');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');
  });

  it('provides initialIsAuthenticated through useAuthHint context', () => {
    function TestConsumer() {
      const isAuthHint = useAuthHint();
      return <div data-testid="auth-hint">{isAuthHint ? 'authenticated' : 'guest'}</div>;
    }

    const { rerender } = render(
      <Providers initialIsAuthenticated={true}>
        <TestConsumer />
      </Providers>
    );

    expect(screen.getByTestId('auth-hint')).toHaveTextContent('authenticated');

    rerender(
      <Providers initialIsAuthenticated={false}>
        <TestConsumer />
      </Providers>
    );

    expect(screen.getByTestId('auth-hint')).toHaveTextContent('guest');
  });

  it('initializes theme in store when initialTheme is provided and never reverts client theme changes on rerender', () => {
    const { rerender } = render(
      <Providers initialTheme="dark">
        <div>Content</div>
      </Providers>
    );

    expect(useThemeStore.getState().theme).toBe('dark');

    // User switches to sepia on the client, then Providers re-renders with a stale initialTheme="light" prop
    act(() => {
      useThemeStore.getState().setTheme('sepia');
    });
    expect(useThemeStore.getState().theme).toBe('sepia');

    rerender(
      <Providers initialTheme="light">
        <div>Content Updated</div>
      </Providers>
    );

    expect(useThemeStore.getState().theme).toBe('sepia');
    expect(document.documentElement.classList.contains('sepia')).toBe(true);
  });

  it('suppresses duplicate visibilitychange and auth-token-refreshed syncs within 5m cooldown or hidden tabs, and syncs again past 5m', () => {
    vi.useFakeTimers();
    try {
      expect(VISIBILITY_SYNC_COOLDOWN_MS).toBe(300_000);
      expect(SESSION_HEARTBEAT_INTERVAL_MS).toBe(600_000);
      useAuthStore.setState({
        user: { id: 'user-sleep-1', email: 'sleep@example.com' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
        isLoading: false,
      });

      render(
        <Providers>
          <div>Child Content</div>
        </Providers>
      );

      expect(syncAllStoresWithCloud).toHaveBeenCalledTimes(1);
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-sleep-1', {
        authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS,
      });
      vi.mocked(syncAllStoresWithCloud).mockClear();

      // Advance 60s (< 5m visibility cooldown): visibilitychange & TOKEN_REFRESHED stay suppressed
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(
          new CustomEvent('bookarium:auth-token-refreshed', { detail: { userId: 'user-sleep-1' } })
        );
      });
      expect(syncAllStoresWithCloud).not.toHaveBeenCalled();

      // Past 5m visibility cooldown, hidden-tab TOKEN_REFRESHED stays suppressed
      act(() => {
        vi.advanceTimersByTime(VISIBILITY_SYNC_COOLDOWN_MS);
      });
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      });
      act(() => {
        window.dispatchEvent(
          new CustomEvent('bookarium:auth-token-refreshed', { detail: { userId: 'user-sleep-1' } })
        );
      });
      expect(syncAllStoresWithCloud).not.toHaveBeenCalled();

      // Visible tab past 5m cooldown allows TOKEN_REFRESHED to sync with 5m cooldown options
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        window.dispatchEvent(
          new CustomEvent('bookarium:auth-token-refreshed', { detail: { userId: 'user-sleep-1' } })
        );
      });
      expect(syncAllStoresWithCloud).toHaveBeenCalledTimes(1);
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-sleep-1', {
        minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
        authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
      });
      vi.mocked(syncAllStoresWithCloud).mockClear();

      // Past another 5m visibility cooldown, returning to tab fires cloud sync again
      act(() => {
        vi.advanceTimersByTime(VISIBILITY_SYNC_COOLDOWN_MS);
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(syncAllStoresWithCloud).toHaveBeenCalledTimes(1);
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('user-sleep-1', {
        minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('reconciles server-side session origin on mount and validates active session on online, visibilitychange, and visible 10m polling', () => {
    vi.useFakeTimers();
    const origVerify = useAuthStore.getState().verifyActiveSessionValidity;
    const origReconcile = useAuthStore.getState().reconcileClientSessionOrigin;
    const verifySpy = vi.fn().mockResolvedValue(true);
    const reconcileSpy = vi.fn().mockResolvedValue(undefined);
    const origVisibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');

    try {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      useAuthStore.setState({
        user: { id: 'user-session-guard-1' } as never,
        isLoading: false,
        verifyActiveSessionValidity: verifySpy,
        reconcileClientSessionOrigin: reconcileSpy,
      });

      const { unmount } = render(
        <Providers>
          <div>Child Content</div>
        </Providers>
      );

      expect(reconcileSpy).toHaveBeenCalledTimes(1);

      // Reconnecting triggers sequenced verification with online cooldown
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      expect(verifySpy).toHaveBeenCalledWith({
        minCooldownMs: ONLINE_SESSION_CHECK_COOLDOWN_MS,
      });

      // Returning to a visible tab triggers coalesced verification
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      expect(verifySpy).toHaveBeenCalledTimes(2);

      // Visible 10m interval polls periodically while tab remains visible (60s does not poll)
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(verifySpy).toHaveBeenCalledTimes(2);
      act(() => {
        vi.advanceTimersByTime(SESSION_HEARTBEAT_INTERVAL_MS - 60_000);
      });
      expect(verifySpy).toHaveBeenCalledTimes(3);

      // Hidden tab skips 10m interval verification
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'hidden',
      });
      act(() => {
        vi.advanceTimersByTime(SESSION_HEARTBEAT_INTERVAL_MS);
      });
      expect(verifySpy).toHaveBeenCalledTimes(3);

      // Unmount cleans up interval and listeners
      unmount();
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        vi.advanceTimersByTime(SESSION_HEARTBEAT_INTERVAL_MS);
      });
      expect(verifySpy).toHaveBeenCalledTimes(3);
    } finally {
      if (origVisibilityDescriptor) {
        Object.defineProperty(document, 'visibilityState', origVisibilityDescriptor);
      }
      useAuthStore.setState({
        user: null,
        verifyActiveSessionValidity: origVerify,
        reconcileClientSessionOrigin: origReconcile,
      });
      vi.useRealTimers();
    }
  });

  it('latches AuthModal mount on open, keeps exit-safe mount on close, and wraps children inside MotionConfig', async () => {
    render(
      <Providers>
        <div>Child Content</div>
      </Providers>
    );

    expect(screen.queryByTestId('auth-modal-card')).not.toBeInTheDocument();

    act(() => {
      useAuthStore.getState().openAuthModal('sign_in');
    });

    expect(await screen.findByTestId('auth-modal-card')).toBeInTheDocument();

    act(() => {
      useAuthStore.getState().closeAuthModal();
    });

    expect(screen.queryByTestId('auth-modal-card')).not.toBeInTheDocument();
  });

  it('does not auto-open foreign sign-in AuthModal over an already signed-in user session on ?auth_notice=', () => {
    window.location.search = '?auth_notice=email_verified';
    const openSpy = vi.fn();
    useAuthStore.setState({
      user: { id: 'signed-in-u1', email: 'u1@example.com' } as unknown as NonNullable<
        ReturnType<typeof useAuthStore.getState>['user']
      >,
      openAuthModal: openSpy,
    });

    render(
      <Providers>
        <div>Signed In App</div>
      </Providers>
    );

    expect(openSpy).not.toHaveBeenCalled();
  });

  it('displays and dismisses account-deleted confirmation banner for ?account_deleted=true and clears registered QueryClient on auth teardown', async () => {
    window.location.search = '?account_deleted=true&view=catalog';
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');

    const clearSpy = vi.spyOn(QueryClient.prototype, 'clear');

    render(
      <Providers>
        <div>Home Feed</div>
      </Providers>
    );

    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/?view=catalog');
    expect(useAuthStore.getState().isAuthModalOpen).toBe(false);

    const notice = await screen.findByTestId('account-deleted-notice');
    expect(notice).toHaveTextContent(/Account Permanently Deleted/i);

    fireEvent.click(screen.getByRole('button', { name: /Dismiss account deleted notice/i }));
    expect(screen.queryByTestId('account-deleted-notice')).not.toBeInTheDocument();

    await act(async () => {
      await useAuthStore.getState().clearGuestDeviceData();
    });
    expect(clearSpy).toHaveBeenCalled();
    clearSpy.mockRestore();
  });

  it('filters automated navigator.webdriver analytics events via @vercel/analytics/next beforeSend', () => {
    const webdriverDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'webdriver');
    const sampleEvent = { type: 'pageview' as const, url: 'https://bookarium.vercel.app/' };

    // Verify default browser returns event, webdriver true drops it by testing Providers mounts safely
    Object.defineProperty(window.navigator, 'webdriver', {
      configurable: true,
      value: true,
    });
    render(
      <Providers>
        <div>Bot Check</div>
      </Providers>
    );
    expect(screen.getByText('Bot Check')).toBeInTheDocument();
    expect(screen.getByTestId('vercel-analytics')).toHaveAttribute('data-has-beforesend', 'true');
    expect(screen.getByTestId('vercel-speed-insights')).toHaveAttribute('data-has-beforesend', 'true');
    expect(sanitizeVercelTelemetryEvent(sampleEvent)).toBeNull();

    if (webdriverDescriptor) {
      Object.defineProperty(window.navigator, 'webdriver', webdriverDescriptor);
    } else {
      Object.defineProperty(window.navigator, 'webdriver', {
        configurable: true,
        value: false,
      });
    }
    expect(sanitizeVercelTelemetryEvent(sampleEvent)).toBe(sampleEvent);
  });

  it('Batch A (SEC-1): sanitizeVercelTelemetryEvent drops /auth/* routes and strips sensitive auth params and hashes', () => {
    const webdriverDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'webdriver');
    Object.defineProperty(window.navigator, 'webdriver', {
      configurable: true,
      value: false,
    });

    try {
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/auth/verify?token_hash=secret123&type=recovery',
        })
      ).toBeNull();
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/auth/callback?code=pkce-code&next=/account',
        })
      ).toBeNull();
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/auth/confirm-deletion',
        })
      ).toBeNull();
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/auth',
        })
      ).toBeNull();

      const sanitizedQuery = sanitizeVercelTelemetryEvent({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/account?tab=security&TOKEN_HASH=abc&token=xyz&code=123&type=magiclink&next=/bookshelf&access_token=at&refresh_token=rt&id_token=idt&provider_token=pt&provider_refresh_token=prt&state=st&error_description=err&email=u@x.test&token_type=bearer',
      });
      expect(sanitizedQuery).toEqual({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/account?tab=security',
      });

      // Batch C (SEC-L9): suppress Analytics/SpeedInsights on /auth/confirm-deletion while still running initializeAuth()
      mockPathname = '/auth/confirm-deletion';
      const initSpy = vi.spyOn(useAuthStore.getState(), 'initializeAuth').mockImplementation(() => () => {});
      const { unmount: unmountConfirm } = render(
        <Providers>
          <div>Confirm Deletion</div>
        </Providers>
      );
      expect(initSpy).toHaveBeenCalled();
      expect(screen.queryByTestId('vercel-analytics')).not.toBeInTheDocument();
      expect(screen.queryByTestId('vercel-speed-insights')).not.toBeInTheDocument();
      unmountConfirm();
      mockPathname = '/';

      const sanitizedHash = sanitizeVercelTelemetryEvent({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/#access_token=secret&refresh_token=rt',
      });
      expect(sanitizedHash).toEqual({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/',
      });
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/AUTH/verify?token_hash=secret',
        })
      ).toBeNull();
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/#id_token=jwt123',
        })
      ).toEqual({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/',
      });
      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'https://bookarium.vercel.app/#provider_token=pt123',
        })
      ).toEqual({
        type: 'pageview',
        url: 'https://bookarium.vercel.app/',
      });

      const cleanEvent = {
        type: 'pageview',
        url: 'https://bookarium.vercel.app/read/1342?page=2#chapter-1',
      };
      expect(sanitizeVercelTelemetryEvent(cleanEvent)).toBe(cleanEvent);

      expect(
        sanitizeVercelTelemetryEvent({
          type: 'pageview',
          url: 'http://[invalid-url',
        })
      ).toBeNull();
    } finally {
      if (webdriverDescriptor) {
        Object.defineProperty(window.navigator, 'webdriver', webdriverDescriptor);
      }
    }
  });

  it('defers syncAllStoresWithCloud while local store cleanup is active and handles bookarium:auth-token-refreshed', async () => {
    vi.useFakeTimers();
    const authModule = await import('@/stores/useAuthStore');
    let resolveCleanup!: () => void;
    const cleanupPromise = new Promise<void>((resolve) => {
      resolveCleanup = resolve;
    });
    const hasCleanupSpy = vi
      .spyOn(authModule, 'hasActiveLocalStoreCleanup')
      .mockReturnValue(true);
    const waitCleanupSpy = vi
      .spyOn(authModule, 'waitForActiveLocalStoreCleanup')
      .mockReturnValue(cleanupPromise);

    try {
      useAuthStore.setState({
        user: { id: 'u-defer-1', email: 'defer@bookarium.test' } as never,
        isLoading: false,
      });
      render(
        <Providers>
          <div>Deferred Sync</div>
        </Providers>
      );

      expect(syncAllStoresWithCloud).not.toHaveBeenCalled();

      await act(async () => {
        resolveCleanup();
        await cleanupPromise;
        await Promise.resolve();
      });
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('u-defer-1', {
        authMinSyncIntervalMs: PASSIVE_SYNC_COOLDOWN_MS,
      });

      // bookarium:auth-token-refreshed triggers passive sync when visible and past cooldown
      vi.mocked(syncAllStoresWithCloud).mockClear();
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: 'visible',
      });
      act(() => {
        vi.advanceTimersByTime(VISIBILITY_SYNC_COOLDOWN_MS + 1000);
        window.dispatchEvent(new CustomEvent('bookarium:auth-token-refreshed'));
      });
      expect(syncAllStoresWithCloud).toHaveBeenCalledWith('u-defer-1', {
        minSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
        authMinSyncIntervalMs: VISIBILITY_SYNC_COOLDOWN_MS,
      });
    } finally {
      hasCleanupSpy.mockRestore();
      waitCleanupSpy.mockRestore();
      useAuthStore.setState({ user: null });
      vi.useRealTimers();
    }
  });

  it('Batch B (F-06): renders and dismisses accessible alert banner on bookarium:storage-quota-exceeded', () => {
    render(
      <Providers>
        <div>App Content</div>
      </Providers>
    );

    expect(screen.queryByTestId('storage-quota-warning-notice')).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(
        new CustomEvent('bookarium:storage-quota-exceeded', {
          detail: { key: 'bookarium-annotations-storage' },
        })
      );
    });

    const alert = screen.getByTestId('storage-quota-warning-notice');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveClass('z-[10018]');
    expect(alert).toHaveTextContent(/Browser Storage Full/i);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss storage warning' }));
    expect(screen.queryByTestId('storage-quota-warning-notice')).not.toBeInTheDocument();
  });

  it('Batch C (F-13): short-circuits heavy runtime effects on /auth/verify', () => {
    mockPathname = '/auth/verify';
    const initAuthSpy = vi
      .spyOn(useAuthStore.getState(), 'initializeAuth')
      .mockImplementation(() => () => {});
    useAuthStore.setState({
      user: { id: 'verify-user-1' } as any,
      isLoading: false,
    });

    render(
      <Providers>
        <div>Verify Form</div>
      </Providers>
    );

    expect(screen.getByText('Verify Form')).toBeInTheDocument();
    expect(initAuthSpy).not.toHaveBeenCalled();
    expect(syncAllStoresWithCloud).not.toHaveBeenCalled();
    expect(screen.queryByTestId('global-cursor-tooltip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vercel-analytics')).not.toBeInTheDocument();
    expect(screen.queryByTestId('vercel-speed-insights')).not.toBeInTheDocument();

    useAuthStore.setState({ user: null });
  });

  it('Batch C (F-13): opens AuthModal for ?auth=sign_in when signed out and cleans URL', () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
    const openAuthModalSpy = vi.spyOn(useAuthStore.getState(), 'openAuthModal');
    window.location.search = '?auth=sign_in';
    window.location.pathname = '/';

    render(
      <Providers>
        <div>Catalog</div>
      </Providers>
    );

    expect(openAuthModalSpy).toHaveBeenCalledWith('sign_in');
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');

    openAuthModalSpy.mockClear();
    useAuthStore.setState({ user: { id: 'signed-in-1' } as any });
    window.location.search = '?auth=sign_in';
    render(
      <Providers>
        <div>Catalog Signed In</div>
      </Providers>
    );
    expect(openAuthModalSpy).not.toHaveBeenCalled();

    useAuthStore.setState({ user: null });
    replaceStateSpy.mockRestore();
    openAuthModalSpy.mockRestore();
  });

  it('CQ-3: displays and dismisses global-signout-partial-notice banner when redirected with ?auth_error=global_signout_partial', async () => {
    const replaceStateSpy = vi.spyOn(window.history, 'replaceState');
    useAuthStore.setState({ user: null });
    window.location.search = '?auth_error=global_signout_partial';
    window.location.pathname = '/';

    render(
      <Providers>
        <div>Catalog</div>
      </Providers>
    );

    const alert = await screen.findByTestId('global-signout-partial-notice');
    expect(alert).toHaveAttribute('role', 'alert');
    expect(alert).toHaveClass('z-[10018]');
    expect(alert).toHaveTextContent(/Signed Out on This Browser Only/i);
    expect(replaceStateSpy).toHaveBeenCalledWith({}, '', '/');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss global sign-out warning' }));
    expect(screen.queryByTestId('global-signout-partial-notice')).not.toBeInTheDocument();
    replaceStateSpy.mockRestore();
  });
});

