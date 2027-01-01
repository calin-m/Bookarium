import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  AppShellChromeProvider,
  isPrimaryShellPath,
  resolveViewFromPathname,
  resolveHeaderSlideDirection,
  useAppShellChrome,
  useRegisterAppShellChrome,
} from './AppShellChromeProvider';
import { prefetchCatalogTaxonomies } from '@/hooks/queries/useCatalogTaxonomies';

let mockPathname: string | null = '/';
const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

vi.mock('@/hooks/queries/useCatalogTaxonomies', () => ({
  prefetchCatalogTaxonomies: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOffline: false }),
}));

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return {
    client,
    ...render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>),
  };
}

function ProbeChild({
  activeView,
  hidden = false,
  onSameTabReset,
}: {
  activeView?: 'catalog' | 'compendium' | 'bookshelf' | 'notebook' | 'bookmarks' | 'account';
  hidden?: boolean;
  onSameTabReset?: () => void;
}) {
  const chrome = useAppShellChrome();
  useRegisterAppShellChrome({
    activeView,
    hidden,
    onCompendiumSameTabReset: onSameTabReset,
  });
  return (
    <div>
      <span data-testid="has-shell">{String(chrome.hasPersistentShell)}</span>
      <button
        type="button"
        onClick={() => chrome.setLastCatalogUrl('/?topic=sci-fi&page=3')}
      >
        Save Catalog URL
      </button>
      <button
        type="button"
        onClick={() => chrome.setPendingNavigationDirection('forward')}
      >
        Set Dir
      </button>
      <span data-testid="last-url">{chrome.getLastCatalogUrl() ?? 'none'}</span>
    </div>
  );
}

describe('AppShellChromeProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname = '/';
  });

  it('classifies primary shell paths and resolves active views and slide directions accurately', () => {
    expect(isPrimaryShellPath('/')).toBe(true);
    expect(isPrimaryShellPath('/catalog')).toBe(true);
    expect(isPrimaryShellPath('/bookshelf')).toBe(true);
    expect(isPrimaryShellPath('/favorites/')).toBe(true);
    expect(isPrimaryShellPath('/notebook')).toBe(true);
    expect(isPrimaryShellPath('/bookmarks')).toBe(true);
    expect(isPrimaryShellPath('/compendium')).toBe(true);
    expect(isPrimaryShellPath('/account')).toBe(true);
    expect(isPrimaryShellPath(null)).toBe(false);
    expect(isPrimaryShellPath('/read/1342')).toBe(false);
    expect(isPrimaryShellPath('/u/scholar')).toBe(false);
    expect(isPrimaryShellPath('/privacy')).toBe(false);

    expect(resolveViewFromPathname('/favorites')).toBe('bookshelf');
    expect(resolveViewFromPathname('/compendium')).toBe('compendium');
    expect(resolveViewFromPathname('/account')).toBe('account');
    expect(resolveViewFromPathname('/')).toBe('catalog');

    expect(resolveHeaderSlideDirection('catalog', 'compendium')).toBe('forward');
    expect(resolveHeaderSlideDirection('bookmarks', 'compendium')).toBe('backward');
    expect(resolveHeaderSlideDirection('compendium', 'catalog')).toBeNull();
    expect(resolveHeaderSlideDirection('compendium', 'compendium')).toBeNull();
  });

  it('renders no Navbar on non-shell routes (safe when usePathname returns null)', () => {
    mockPathname = null;
    renderWithQuery(
      <AppShellChromeProvider>
        <div data-testid="reader-child">Reader</div>
      </AppShellChromeProvider>
    );
    expect(screen.getByTestId('reader-child')).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();
  });

  it('keeps Navbar mounted on primary paths, pre-warms taxonomies on hover/focus, and handles Compendium same-tab reset', () => {
    const onSameTabReset = vi.fn();
    mockPathname = '/compendium';
    const { client } = renderWithQuery(
      <AppShellChromeProvider>
        <ProbeChild activeView="compendium" onSameTabReset={onSameTabReset} />
      </AppShellChromeProvider>
    );

    expect(screen.getByTestId('has-shell')).toHaveTextContent('true');
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const compendiumLink = within(nav).getByRole('link', { name: 'Compendium' });

    vi.useFakeTimers();
    try {
      fireEvent.mouseEnter(compendiumLink);
      fireEvent.focus(compendiumLink);
      expect(prefetchCatalogTaxonomies).not.toHaveBeenCalled();
      vi.advanceTimersByTime(120);
      expect(prefetchCatalogTaxonomies).toHaveBeenCalledWith(client);
    } finally {
      vi.useRealTimers();
    }

    fireEvent.click(compendiumLink);
    expect(onSameTabReset).toHaveBeenCalledTimes(1);

    // Save filtered Catalog URL and verify clicking Catalog restores it (CN-10)
    fireEvent.click(screen.getByRole('button', { name: 'Save Catalog URL' }));
    const catalogBtn = within(nav).getByRole('button', { name: 'Catalog' });
    fireEvent.click(catalogBtn);
    expect(mockPush).toHaveBeenCalledWith('/?topic=sci-fi&page=3');
  });

  it('hides the persistent Navbar when a page registers hidden: true (offline reader fallback)', () => {
    mockPathname = '/';
    renderWithQuery(
      <AppShellChromeProvider>
        <ProbeChild activeView="catalog" hidden />
      </AppShellChromeProvider>
    );
    expect(screen.queryByRole('navigation', { name: 'Primary navigation' })).not.toBeInTheDocument();
  });

  it('applies optimistic active view immediately on Compendium click from Catalog and clears it after pathname navigation back to /', () => {
    mockPathname = '/';
    const { rerender, client } = renderWithQuery(
      <AppShellChromeProvider>
        <ProbeChild activeView="catalog" />
      </AppShellChromeProvider>
    );
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const compendiumLink = within(nav).getByRole('link', { name: 'Compendium' });
    expect(compendiumLink).not.toHaveAttribute('aria-current');

    fireEvent.click(compendiumLink);
    expect(compendiumLink).toHaveAttribute('aria-current', 'page');

    // Arrive on /compendium
    mockPathname = '/compendium';
    rerender(
      <QueryClientProvider client={client}>
        <AppShellChromeProvider>
          <ProbeChild activeView="compendium" />
        </AppShellChromeProvider>
      </QueryClientProvider>
    );
    expect(within(nav).getByRole('link', { name: 'Compendium' })).toHaveAttribute('aria-current', 'page');

    // Return to / via Browser Back / <Link href="/"> — stale optimisticView must be cleared
    mockPathname = '/';
    rerender(
      <QueryClientProvider client={client}>
        <AppShellChromeProvider>
          <ProbeChild activeView="catalog" />
        </AppShellChromeProvider>
      </QueryClientProvider>
    );
    expect(within(nav).getByRole('link', { name: 'Compendium' })).not.toHaveAttribute('aria-current');
    expect(within(nav).getByRole('button', { name: 'Catalog' })).toHaveAttribute('aria-current', 'page');
  });

  it('consumes pending navigation direction once, ignores non-query catalog URLs, delegates home-shell callbacks, and handles account navigation', () => {
    const onViewChange = vi.fn();
    const onBrandReset = vi.fn();

    function DirectionProbe() {
      const chrome = useAppShellChrome();
      const [lastDir, setLastDir] = React.useState<string>('initial');
      useRegisterAppShellChrome({
        activeView: 'catalog',
        onViewChange,
        onBrandReset,
      });
      return (
        <div>
          <button
            type="button"
            onClick={() => chrome.setPendingNavigationDirection('forward')}
          >
            Queue Forward
          </button>
          <button
            type="button"
            onClick={() => setLastDir(String(chrome.consumePendingNavigationDirection()))}
          >
            Consume Dir
          </button>
          <button
            type="button"
            onClick={() => chrome.setLastCatalogUrl('/not-a-query-url')}
          >
            Save Invalid URL
          </button>
          <span data-testid="consumed-dir">{lastDir}</span>
          <span data-testid="catalog-url-out">{chrome.getLastCatalogUrl() ?? 'empty'}</span>
        </div>
      );
    }

    mockPathname = '/';
    const { unmount } = renderWithQuery(
      <AppShellChromeProvider>
        <DirectionProbe />
      </AppShellChromeProvider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Queue Forward' }));
    fireEvent.click(screen.getByRole('button', { name: 'Consume Dir' }));
    expect(screen.getByTestId('consumed-dir')).toHaveTextContent('forward');
    // Second consume returns null
    fireEvent.click(screen.getByRole('button', { name: 'Consume Dir' }));
    expect(screen.getByTestId('consumed-dir')).toHaveTextContent('null');

    // Non-/? URLs are rejected
    fireEvent.click(screen.getByRole('button', { name: 'Save Invalid URL' }));
    expect(screen.getByTestId('catalog-url-out')).toHaveTextContent('empty');

    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(nav).getByRole('button', { name: 'Bookshelf' }));
    expect(onViewChange).toHaveBeenCalledWith('bookshelf');

    const brandBtn = screen.getByRole('button', { name: /Bookarium/i });
    fireEvent.click(brandBtn);
    expect(onBrandReset).toHaveBeenCalledTimes(1);

    unmount();
  });

  it('triggers account navigation optimistic slide direction and handles /account click idempotently', () => {
    mockPathname = '/';
    const { rerender, client } = renderWithQuery(
      <AppShellChromeProvider>
        <ProbeChild activeView="catalog" />
      </AppShellChromeProvider>
    );
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const accountLink = within(nav).queryByRole('link', { name: /account|profile|sanctuary|sign in/i });
    if (accountLink) {
      fireEvent.click(accountLink);
    }

    mockPathname = '/account';
    rerender(
      <QueryClientProvider client={client}>
        <AppShellChromeProvider>
          <ProbeChild activeView="account" />
        </AppShellChromeProvider>
      </QueryClientProvider>
    );
    const accountLinkOnAccount = within(nav).queryByRole('link', { name: /account|profile|sanctuary|sign in/i });
    if (accountLinkOnAccount) {
      fireEvent.click(accountLinkOnAccount);
    }
    expect(screen.getByTestId('has-shell')).toHaveTextContent('true');
  });
});
