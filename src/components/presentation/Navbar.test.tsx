import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act, within, waitFor } from '@testing-library/react';
import { Navbar } from './Navbar';
import { useBookshelfStore } from '@/stores/useBookshelfStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { mockBooks } from '@/mocks/handlers';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mockPush,
  }),
}));

describe('Navbar component', () => {
  beforeEach(() => {
    useBookshelfStore.getState().clearBookshelf();
    useThemeStore.setState({ theme: 'light' });
    useReaderStore.getState().resetReaderSession();
    usePreferencesStore.getState().resetAllPreferencesStore();
    document.documentElement.className = '';
  });

  afterEach(async () => {
    const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
    useAnnotationStore.getState().clearAllAnnotations();
    useReaderStore.getState().resetReaderSession();
    usePreferencesStore.getState().resetAllPreferencesStore();
    vi.restoreAllMocks();
  });

  it('should render brand and navigation items with responsive title classes', () => {
    render(<Navbar activeView="catalog" />);
    const brandText = screen.getByText(/Bookarium/i);
    expect(brandText).toBeInTheDocument();
    expect(brandText).toHaveClass('min-[375px]:inline', 'text-xs');
    const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
    const catalogBtn = within(nav).getByRole('button', { name: 'Catalog' });
    const compendiumLink = within(nav).getByRole('link', { name: 'Compendium' });
    expect(catalogBtn).toBeInTheDocument();
    expect(compendiumLink).toHaveAttribute('href', '/compendium');
    expect(compendiumLink.querySelector('svg.lucide-scroll-text')).toBeInTheDocument();
    expect(catalogBtn.compareDocumentPosition(compendiumLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(nav.children[0]).toBe(catalogBtn);
    expect(nav.children[1]).toBe(compendiumLink);
    expect(screen.getByLabelText('Bookshelf')).toBeInTheDocument();
    expect(screen.queryByLabelText('Favorites')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Notebook')).toBeInTheDocument();
    expect(screen.getByLabelText('Bookmarks')).toBeInTheDocument();
  });

  it('should fill highlighter icon when annotations are saved in notebook', async () => {
    const { useAnnotationStore } = await import('@/stores/useAnnotationStore');
    await act(async () => {
      await useAnnotationStore.getState().addAnnotation({
        bookId: 1342,
        chapterIndex: 0,
        chapterPage: 1,
        selectedText: 'Test quote',
        color: 'yellow',
      });
    });

    const { container } = render(<Navbar activeView="catalog" />);
    const highlighterSvg = container.querySelector('svg.lucide-highlighter');
    expect(highlighterSvg).toHaveClass('fill-amber-500');
    expect(highlighterSvg).toHaveClass('text-amber-500');
    expect(screen.queryByTestId('navbar-notebook-badge')).not.toBeInTheDocument();

    act(() => {
      useAnnotationStore.getState().clearAllAnnotations();
    });
  });

  it('triggers onViewChange with notebook when Notebook tab is clicked', () => {
    const handleViewChange = vi.fn();
    render(<Navbar activeView="catalog" onViewChange={handleViewChange} />);

    const notebookBtn = screen.getByLabelText('Notebook');
    fireEvent.click(notebookBtn);
    expect(handleViewChange).toHaveBeenCalledWith('notebook');
  });

  it('falls back to router.push when onViewChange is not provided', () => {
    mockPush.mockClear();
    render(<Navbar activeView="catalog" />);

    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);
    expect(mockPush).toHaveBeenCalledWith('/bookshelf');
  });

  it('applies active styling when activeView is notebook', () => {
    render(<Navbar activeView="notebook" />);
    const notebookBtn = screen.getByLabelText('Notebook');
    expect(notebookBtn).toHaveClass('font-medium');
    expect(notebookBtn).not.toHaveClass('font-bold');
    expect(notebookBtn).toHaveClass('border-amber-500');
  });

  it('triggers onViewChange with bookmarks when Bookmarks tab is clicked', () => {
    const handleViewChange = vi.fn();
    render(<Navbar activeView="catalog" onViewChange={handleViewChange} />);

    const bookmarksBtn = screen.getByLabelText('Bookmarks');
    fireEvent.click(bookmarksBtn);
    expect(handleViewChange).toHaveBeenCalledWith('bookmarks');
  });

  it('applies active styling when activeView is bookmarks', () => {
    render(<Navbar activeView="bookmarks" />);
    const bookmarksBtn = screen.getByLabelText('Bookmarks');
    expect(bookmarksBtn).toHaveClass('font-medium');
    expect(bookmarksBtn).not.toHaveClass('font-bold');
    expect(bookmarksBtn).toHaveClass('border-indigo-500');
  });

  it('should fill library icon when books are saved to bookshelf', () => {
    useBookshelfStore.getState().toggleSaveBook(mockBooks[0]);
    const { container } = render(<Navbar activeView="catalog" />);
    const librarySvg = container.querySelector('svg.lucide-library');
    expect(librarySvg).toHaveClass('fill-primary');
  });

  it('keeps Bookshelf badge strictly at General savedCount when books are favorited', () => {
    useBookshelfStore.getState().toggleFavoriteBook(mockBooks[0]);
    render(<Navbar activeView="catalog" />);
    expect(screen.queryByTestId('navbar-bookshelf-badge')).not.toBeInTheDocument();
  });

  it('should trigger onViewChange callback when clicking tabs', () => {
    const handleViewChange = vi.fn();
    render(<Navbar activeView="catalog" onViewChange={handleViewChange} />);

    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    fireEvent.click(bookshelfBtn);
    expect(handleViewChange).toHaveBeenCalledWith('bookshelf');

    const bookmarksBtn = screen.getByLabelText('Bookmarks');
    fireEvent.click(bookmarksBtn);
    expect(handleViewChange).toHaveBeenCalledWith('bookmarks');

    const brand = screen.getByText(/Bookarium/i);
    fireEvent.click(brand);
    expect(handleViewChange).toHaveBeenCalledWith('catalog');
  });

  it('applies active styling when activeView is bookshelf', () => {
    render(<Navbar activeView="bookshelf" />);
    const bookshelfBtn = screen.getByLabelText('Bookshelf');
    expect(bookshelfBtn).toHaveClass('font-medium');
    expect(bookshelfBtn).not.toHaveClass('font-bold');
    expect(bookshelfBtn).toHaveClass('border-primary');
  });

  it('should cycle through themes when clicking theme button and synchronize reader store and preferences timestamp', () => {
    usePreferencesStore.getState().setPreferencesUpdatedAt(null);
    useReaderStore.setState({ theme: 'light' });
    render(<Navbar activeView="catalog" />);
    const themeBtn = screen.getByRole('button', { name: /Current theme:/i });

    // Light -> Sepia
    fireEvent.click(themeBtn);
    expect(useThemeStore.getState().theme).toBe('sepia');
    expect(useReaderStore.getState().theme).toBe('sepia');
    expect(usePreferencesStore.getState().preferencesUpdatedAt).toBeTruthy();
    expect(document.documentElement.classList.contains('sepia')).toBe(true);

    // Sepia -> Dark
    fireEvent.click(themeBtn);
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useReaderStore.getState().theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Dark -> Light
    fireEvent.click(themeBtn);
    expect(useThemeStore.getState().theme).toBe('light');
    expect(useReaderStore.getState().theme).toBe('light');
  });

  it('renders Sign In button for guests immediately without a pulsing skeleton placeholder', () => {
    const { container } = render(<Navbar activeView="catalog" />);
    const signInBtn = screen.getByRole('button', { name: /Sign In/i });
    expect(signInBtn).toBeInTheDocument();
    expect(container.querySelector('.animate-pulse.bg-muted\\/40')).toBeNull();
  });

  it('renders direct Account Link when user is authenticated', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    useAuthStore.setState({
      user: { id: 'u1', email: 'reader@bookarium.test' } as any,
      profile: { display_name: 'Test Reader' } as any,
    });

    render(<Navbar activeView="catalog" />);
    const userLink = screen.getByLabelText('User Account');
    expect(userLink).toBeInTheDocument();
    expect(userLink).toHaveAttribute('href', '/account');
    expect(screen.getByText('Account')).toBeInTheDocument();
  });

  it('renders Account Link on initial render when initialIsAuthenticated is true', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    useAuthStore.setState({
      user: null,
      profile: null,
    });

    render(<Navbar activeView="catalog" initialIsAuthenticated={true} />);
    const userLink = screen.getByLabelText('User Account');
    expect(userLink).toBeInTheDocument();
    expect(userLink).toHaveAttribute('href', '/account');
    expect(screen.getByText('Account')).toBeInTheDocument();
  });

  it('renders Account Link on initial render when auth hint cookie is set', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    useAuthStore.setState({
      user: null,
      profile: null,
    });
    document.cookie = 'bookarium-auth-hint=authenticated; path=/';

    render(<Navbar activeView="catalog" />);
    const userLink = screen.getByLabelText('User Account');
    expect(userLink).toBeInTheDocument();
    expect(userLink).toHaveAttribute('href', '/account');

    document.cookie = 'bookarium-auth-hint=guest; path=/; max-age=0';
  });

  it('renders theme icon synchronously according to store theme without defaulting to light', () => {
    useThemeStore.setState({ theme: 'dark' });
    const { container: darkContainer, unmount } = render(<Navbar activeView="catalog" />);
    const moonIcon = darkContainer.querySelector('svg.lucide-moon');
    expect(moonIcon).toBeInTheDocument();
    expect(darkContainer.querySelector('svg.lucide-sun')).toBeNull();
    unmount();

    useThemeStore.setState({ theme: 'sepia' });
    const { container: sepiaContainer } = render(<Navbar activeView="catalog" />);
    const coffeeIcon = sepiaContainer.querySelector('svg.lucide-coffee');
    expect(coffeeIcon).toBeInTheDocument();
    expect(sepiaContainer.querySelector('svg.lucide-sun')).toBeNull();
  });

  it('handles keyboard Enter and Space on brand logo to navigate back to catalog without reloading or resetting theme', () => {
    const handleViewChange = vi.fn();
    const handleBrandReset = vi.fn();
    mockPush.mockClear();
    useThemeStore.getState().setTheme('dark');

    render(<Navbar activeView="bookshelf" onViewChange={handleViewChange} onBrandReset={handleBrandReset} />);

    const brand = screen.getByLabelText('Bookarium logo, click to refresh catalog');
    fireEvent.keyDown(brand, { key: 'Enter' });
    expect(handleViewChange).toHaveBeenCalledWith('catalog');
    expect(handleBrandReset).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(useThemeStore.getState().theme).toBe('dark');

    fireEvent.keyDown(brand, { key: ' ' });
    expect(handleViewChange).toHaveBeenCalledWith('catalog');
    expect(handleBrandReset).toHaveBeenCalledTimes(2);
    expect(useThemeStore.getState().theme).toBe('dark');
  });

  it('falls back to router.push(ROUTES.HOME) when brand logo is clicked without onViewChange and preserves sepia/dark theme', () => {
    mockPush.mockClear();
    useThemeStore.getState().setTheme('sepia');

    render(<Navbar activeView="catalog" />);

    const brand = screen.getByLabelText('Bookarium logo, click to refresh catalog');
    fireEvent.click(brand);

    expect(mockPush).toHaveBeenCalledWith('/');
    expect(window.location.reload).not.toHaveBeenCalled();
    expect(useThemeStore.getState().theme).toBe('sepia');
    expect(document.documentElement.classList.contains('sepia')).toBe(true);
  });

  it('applies -translate-y-full, aria-hidden, and inert when isVisible is false', () => {
    const { container } = render(<Navbar activeView="catalog" isVisible={false} />);
    const header = container.querySelector('header');
    expect(header).toHaveClass('-translate-y-full');
    expect(header).toHaveClass('pointer-events-none');
    expect(header).toHaveAttribute('aria-hidden', 'true');
    expect(header).toHaveAttribute('inert');
  });

  it('applies translate-y-0, transition-transform kinematics, and z-40 stacking context when isVisible is true so popovers stack above z-30 toolbars', () => {
    const { container } = render(<Navbar activeView="catalog" isVisible={true} />);
    const header = container.querySelector('header');
    expect(header).not.toHaveAttribute('inert');
    expect(header).toHaveClass('translate-y-0', 'z-40', 'shadow-md', 'transition-transform', 'duration-300', 'ease-in-out');
    expect(header).not.toHaveClass('sm:shadow-none');
  });

  it('suppresses desktop drop shadow via sm:shadow-none when hasShadow is false while retaining z-40 and mobile shadow-md', () => {
    const { container } = render(<Navbar activeView="catalog" isVisible={true} hasShadow={false} />);
    const header = container.querySelector('header');
    expect(header).toHaveClass('z-40', 'sm:shadow-none', 'shadow-md');
  });

  it('renders active account button styling when activeView is account', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'reader@bookarium.test',
        email_confirmed_at: '2026-10-01T00:00:00Z',
      } as any,
      profile: { display_name: 'Test Reader' } as any,
    });

    render(<Navbar activeView="account" />);
    const userLink = screen.getByLabelText('User Account');
    expect(userLink).toHaveClass('border-primary');
    expect(userLink).toHaveClass('text-primary');
  });

  it('renders active Sign In button styling for guests when activeView is account', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    useAuthStore.setState({
      user: null,
      profile: null,
    });

    render(<Navbar activeView="account" />);
    const signInBtn = screen.getByRole('button', { name: /Sign In/i });
    expect(signInBtn).toHaveClass('bg-primary');
  });

  it('renders GitHub repository link with target _blank on the header', () => {
    render(<Navbar activeView="catalog" />);
    const githubLink = screen.getByRole('link', { name: /View Bookarium repository on GitHub/i });
    expect(githubLink).toBeInTheDocument();
    expect(githubLink).toHaveAttribute('href', 'https://github.com/calin-m/Bookarium');
    expect(githubLink).toHaveAttribute('target', '_blank');
    expect(githubLink).toHaveClass('hidden', 'min-[320px]:inline-flex');
  });

  it('renders dynamic active view masthead subtitle with section theme color and responsive classes', () => {
    const { rerender } = render(<Navbar activeView="catalog" />);
    let subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toBeInTheDocument();
    expect(subtitle).toHaveTextContent('Catalog');
    expect(subtitle).toHaveClass('text-primary', 'lg:hidden', 'min-[375px]:inline');

    rerender(<Navbar activeView="bookshelf" />);
    subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toHaveTextContent('Bookshelf');
    expect(subtitle).toHaveClass('text-primary');

    rerender(<Navbar activeView="notebook" />);
    subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toHaveTextContent('Notebook');
    expect(subtitle).toHaveClass('text-amber-700');

    rerender(<Navbar activeView="bookmarks" />);
    subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toHaveTextContent('Bookmarks');
    expect(subtitle).toHaveClass('text-indigo-600');

    rerender(<Navbar activeView="compendium" />);
    subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toHaveTextContent('Compendium');
    expect(subtitle).toHaveClass('text-primary');

    rerender(<Navbar activeView="account" />);
    subtitle = screen.getByTestId('navbar-active-view-subtitle');
    expect(subtitle).toHaveTextContent('Account');
    expect(subtitle).toHaveClass('text-primary');
  });

  it('routes Sign In clicks via signInHref when mounted on static (public) pages', () => {
    mockPush.mockClear();
    render(<Navbar activeView="catalog" signInHref="/?auth=sign_in" />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(mockPush).toHaveBeenCalledWith('/?auth=sign_in');
  });

  it('applies hidden and lg:inline responsive classes to navigation and action text labels', () => {
    render(<Navbar activeView="catalog" />);
    const catalogBtn = screen.getByRole('button', { name: 'Catalog' });
    expect(catalogBtn.querySelector('span')).toHaveClass('hidden', 'lg:inline');

    const compendiumLink = screen.getByRole('link', { name: 'Compendium' });
    expect(compendiumLink.querySelector('span')).toHaveClass('hidden', 'lg:inline');

    const bookshelfBtn = screen.getByRole('button', { name: 'Bookshelf' });
    expect(bookshelfBtn.querySelector('span')).toHaveClass('hidden', 'lg:inline');

    const notebookBtn = screen.getByRole('button', { name: 'Notebook' });
    expect(notebookBtn.querySelector('span')).toHaveClass('hidden', 'lg:inline');

    const bookmarksBtn = screen.getByRole('button', { name: 'Bookmarks' });
    expect(bookmarksBtn.querySelector('span')).toHaveClass('hidden', 'lg:inline');

    const signInBtn = screen.getByRole('button', { name: /Sign In/i });
    expect(signInBtn.querySelector('span')).toHaveClass('hidden', 'lg:inline');
  });

  it('renders 0px-width fellowship notification dot on Account link when pending invitations exist', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      useAuthStore.setState({
        user: {
          id: 'u1',
          email: 'reader@bookarium.test',
          email_confirmed_at: '2026-10-01T00:00:00Z',
        } as any,
        profile: { display_name: 'Test Reader', username: 'reader', is_public: true } as any,
      });
      useFellowshipStore.setState({
        circles: [
          {
            id: 'circle-pending-1',
            requester_id: 'u2',
            requester_username: 'marcus_aurelius',
            requester_display_name: 'Marcus Aurelius',
            recipient_id: 'u1',
            recipient_username: 'reader',
            recipient_display_name: 'Test Reader',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
        symposiums: [],
      });
    });

    render(<Navbar activeView="catalog" />);
    expect(screen.getByTestId('navbar-fellowship-dot')).toHaveTextContent('1');

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('renders simplified Account dropdown links and reactively updates notification bubbles across trigger and Invitations link', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    act(() => {
      useAuthStore.setState({
        user: {
          id: 'u1',
          email: 'reader@bookarium.test',
          email_confirmed_at: '2026-10-01T00:00:00Z',
        } as any,
        profile: { display_name: 'Test Reader', username: 'reader_pub', is_public: true } as any,
      });
      useFellowshipStore.getState().clearFellowshipState();
    });

    render(<Navbar activeView="catalog" />);
    expect(screen.queryByTestId('navbar-fellowship-dot')).toBeNull();

    const wrapper = screen.getByLabelText('User Account').parentElement!;
    fireEvent.mouseEnter(wrapper);
    const menu = screen.getByTestId('navbar-account-hover-menu');
    expect(within(menu).getByRole('menuitem', { name: 'Account' })).toBeInTheDocument();
    expect(within(menu).getByTestId('navbar-hover-fellowship-link')).toHaveTextContent('Fellowship');
    expect(within(menu).getByTestId('navbar-hover-public-profile-link')).toHaveTextContent('Public Profile');
    expect(within(menu).getByTestId('navbar-hover-sign-out-button')).toHaveTextContent('Sign Out');
    expect(screen.queryByText('Account Sanctuary')).not.toBeInTheDocument();
    expect(screen.queryByText('Fellowships & Symposiums')).not.toBeInTheDocument();
    expect(screen.queryByText('My Public Profile')).not.toBeInTheDocument();
    expect(screen.queryByTestId('navbar-hover-verify-badge')).toBeNull();
    expect(screen.queryByTestId('navbar-hover-invite-count')).toBeNull();

    // Update store reactively after mount -> trigger bubble displays count and Fellowship flips to Invitations
    act(() => {
      useFellowshipStore.setState({
        circles: [
          {
            id: 'c-in',
            requester_id: 'u2',
            requester_username: 'shelley',
            requester_display_name: 'Mary Shelley',
            recipient_id: 'u1',
            recipient_username: 'reader_pub',
            recipient_display_name: 'Test Reader',
            status: 'pending',
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          },
        ],
        symposiums: [],
      });
    });
    expect(screen.getByTestId('navbar-fellowship-dot')).toHaveTextContent('1');

    const inviteLink = screen.getByTestId('navbar-hover-fellowship-link');
    expect(inviteLink).toHaveAttribute('href', '/account?tab=symposiums');
    expect(inviteLink).toHaveTextContent('Invitations');
    expect(screen.getByTestId('navbar-hover-invite-count')).toHaveTextContent('1');

    const profileLink = screen.getByTestId('navbar-hover-public-profile-link');
    expect(profileLink).toHaveAttribute('href', '/u/reader_pub');

    act(() => {
      useFellowshipStore.getState().clearFellowshipState();
    });
  });

  it('caps trigger bubble at 9+ and surfaces Verify notification badge on Account item for unverified email', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const { useFellowshipStore } = await import('@/stores/useFellowshipStore');
    const onlineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);

    try {
      act(() => {
        useAuthStore.setState({
          user: {
            id: 'u1',
            email: 'unverified@bookarium.test',
            email_confirmed_at: null,
          } as any,
          profile: { display_name: 'Unverified Scholar' } as any,
        });
        useFellowshipStore.getState().clearFellowshipState();
      });

      render(<Navbar activeView="catalog" />);
      expect(screen.getByTestId('navbar-fellowship-dot')).toHaveTextContent('1');

      const wrapper = screen.getByLabelText('User Account').parentElement!;
      fireEvent.mouseEnter(wrapper);
      expect(screen.getByTestId('navbar-hover-verify-badge')).toHaveTextContent('Verify');
      expect(screen.getByTestId('navbar-hover-fellowship-link')).toHaveTextContent('Fellowship');

      // Add 10 incoming invitations -> trigger sums unverified + invites (11 -> 9+) while dropdown shows exact 10
      act(() => {
        useFellowshipStore.setState({
          circles: Array.from({ length: 10 }, (_, idx) => ({
            id: `c-overflow-${idx}`,
            requester_id: `u-req-${idx}`,
            requester_username: `fellow_${idx}`,
            requester_display_name: `Fellow ${idx}`,
            recipient_id: 'u1',
            recipient_username: 'unverified',
            recipient_display_name: 'Unverified Scholar',
            status: 'pending' as const,
            created_at: '2026-10-15T10:00:00Z',
            updated_at: '2026-10-15T10:00:00Z',
          })),
          symposiums: [],
        });
      });
      expect(screen.getByTestId('navbar-fellowship-dot')).toHaveTextContent('9+');
      expect(screen.getByTestId('navbar-hover-invite-count')).toHaveTextContent('10');

      // When offline, offline indicator supersedes notification badges cleanly
      onlineSpy.mockReturnValue(false);
      act(() => {
        window.dispatchEvent(new Event('offline'));
      });
      expect(screen.getByTestId('navbar-offline-dot')).toBeInTheDocument();
      expect(screen.queryByTestId('navbar-fellowship-dot')).toBeNull();
      expect(screen.queryByTestId('navbar-hover-verify-badge')).toBeNull();
    } finally {
      onlineSpy.mockRestore();
      act(() => {
        window.dispatchEvent(new Event('online'));
        useFellowshipStore.getState().clearFellowshipState();
      });
    }
  });

  it('renders red offline Account button and offline dot when authenticated user is offline', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });
    useAuthStore.setState({
      user: {
        id: 'u1',
        email: 'reader@bookarium.test',
        email_confirmed_at: '2026-10-01T00:00:00Z',
      } as any,
      profile: { display_name: 'Test Reader' } as any,
    });

    render(<Navbar activeView="catalog" />);
    const userLink = screen.getByLabelText('User Account');
    expect(userLink).toHaveClass('border-destructive/50', 'bg-destructive/10', 'text-destructive');
    expect(userLink).toHaveAttribute('title', 'User Account (Offline Mode)');
    expect(screen.getByTestId('navbar-offline-dot')).toBeInTheDocument();

    networkSpy.mockRestore();
  });

  it('renders red offline Sign In button for guests when offline and routes to /account on click', async () => {
    const { useAuthStore } = await import('@/stores/useAuthStore');
    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });
    useAuthStore.setState({
      user: null,
      profile: null,
    });
    mockPush.mockClear();

    render(<Navbar activeView="catalog" />);
    const signInBtn = screen.getByRole('button', { name: /Sign In/i });
    expect(signInBtn).toHaveClass('border-destructive/50', 'bg-destructive/10', 'text-destructive');
    expect(screen.getByTestId('navbar-offline-dot')).toBeInTheDocument();

    fireEvent.click(signInBtn);
    expect(mockPush).toHaveBeenCalledWith('/account');

    networkSpy.mockRestore();
  });

  describe('Tier-Adaptive Gliding Active Underline Bar', () => {
    let originalOffsetWidth: PropertyDescriptor | undefined;
    let originalOffsetLeft: PropertyDescriptor | undefined;

    beforeEach(() => {
      originalOffsetWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
      originalOffsetLeft = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetLeft');
    });

    afterEach(() => {
      if (originalOffsetWidth) {
        Object.defineProperty(HTMLElement.prototype, 'offsetWidth', originalOffsetWidth);
      }
      if (originalOffsetLeft) {
        Object.defineProperty(HTMLElement.prototype, 'offsetLeft', originalOffsetLeft);
      }
      vi.restoreAllMocks();
    });

    it('falls back to button border when dimensions are 0 (e.g. unmeasured or SSR)', () => {
      render(<Navbar activeView="bookshelf" />);
      expect(screen.queryByTestId('navbar-active-indicator')).not.toBeInTheDocument();
      const bookshelfBtn = screen.getByLabelText('Bookshelf');
      expect(bookshelfBtn).toHaveClass('border-primary');
    });

    it('renders gliding indicator with position, width, and theme bottom border when measurable', () => {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return 120;
        },
      });

      render(<Navbar activeView="bookshelf" />);
      const indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator).toBeInTheDocument();
      expect(indicator).toHaveClass('h-8', 'rounded', 'border-b-2', 'border-primary');
      expect(indicator).not.toHaveClass('bg-primary');
      expect(indicator.className).not.toMatch(/shadow-/);
      expect(indicator.style.transform).toBe('translate3d(120px, 0px, 0px)');
      expect(indicator.style.width).toBe('80px');

      // Active button should now have transparent border to avoid duplicate lines
      const bookshelfBtn = screen.getByLabelText('Bookshelf');
      expect(bookshelfBtn).toHaveClass('border-transparent');
      expect(bookshelfBtn).not.toHaveClass('border-primary');
    });

    it('updates indicator styling for different views', () => {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 90;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return 210;
        },
      });

      const { rerender } = render(<Navbar activeView="notebook" />);
      let indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator).toHaveClass('border-amber-500');

      rerender(<Navbar activeView="bookmarks" />);
      indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator).toHaveClass('border-indigo-500');
    });

    it('glides directly in a single phase without elongating width when moving right on high tier', async () => {
      const perfModule = await import('@/hooks/usePerformanceTier');
      vi.spyOn(perfModule, 'usePerformanceTier').mockReturnValue({
        tier: 'high',
        allowHeavyMotion: true,
        enablePrefetching: true,
        cores: 8,
      });

      let currentLeft = 10;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return currentLeft;
        },
      });

      const { rerender } = render(<Navbar activeView="catalog" />);
      const indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator.style.transform).toBe('translate3d(10px, 0px, 0px)');
      expect(indicator.style.width).toBe('80px');
      expect(indicator).toHaveClass('rounded');

      // Switch tab to bookshelf at left = 120
      currentLeft = 120;
      rerender(<Navbar activeView="bookshelf" />);

      expect(indicator.style.transform).toBe('translate3d(120px, 0px, 0px)');
      expect(indicator.style.width).toBe('80px');
      expect(indicator).toHaveClass('rounded');
      expect(indicator).toHaveClass('border-primary');
    });

    it('glides directly in a single phase without elongating width when moving left on high tier', async () => {
      const perfModule = await import('@/hooks/usePerformanceTier');
      vi.spyOn(perfModule, 'usePerformanceTier').mockReturnValue({
        tier: 'high',
        allowHeavyMotion: true,
        enablePrefetching: true,
        cores: 8,
      });

      let currentLeft = 120;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return currentLeft;
        },
      });

      const { rerender } = render(<Navbar activeView="bookshelf" />);
      const indicator = screen.getByTestId('navbar-active-indicator');

      // Switch tab to catalog at left = 10
      currentLeft = 10;
      rerender(<Navbar activeView="catalog" />);

      expect(indicator.style.transform).toBe('translate3d(10px, 0px, 0px)');
      expect(indicator.style.width).toBe('80px');
      expect(indicator).toHaveClass('rounded');
    });

    it('applies direct target rect without bridge phase on medium tier', async () => {
      const perfModule = await import('@/hooks/usePerformanceTier');
      vi.spyOn(perfModule, 'usePerformanceTier').mockReturnValue({
        tier: 'medium',
        allowHeavyMotion: true,
        enablePrefetching: false,
        cores: 4,
      });

      let currentLeft = 10;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return currentLeft;
        },
      });

      const { rerender } = render(<Navbar activeView="catalog" />);
      const indicator = screen.getByTestId('navbar-active-indicator');

      currentLeft = 120;
      rerender(<Navbar activeView="bookshelf" />);

      // On medium tier, it immediately sets targetRect without bridging width
      expect(indicator.style.transform).toBe('translate3d(120px, 0px, 0px)');
      expect(indicator.style.width).toBe('80px');
      expect(indicator).toHaveClass('rounded');
    });

    it('falls back to border-primary and sets aria-current on Compendium when unmeasured', () => {
      render(<Navbar activeView="compendium" />);
      expect(screen.queryByTestId('navbar-active-indicator')).not.toBeInTheDocument();
      const compendiumLink = screen.getByRole('link', { name: 'Compendium' });
      expect(compendiumLink).toHaveAttribute('aria-current', 'page');
      expect(compendiumLink).toHaveClass('border-primary', 'text-primary');
    });

    it('keeps gliding indicator visible with border-primary on compendium and fades out on account', () => {
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return 50;
        },
      });

      const { rerender } = render(<Navbar activeView="catalog" />);
      expect(screen.getByTestId('navbar-active-indicator')).toHaveClass('opacity-100');

      rerender(<Navbar activeView="compendium" />);
      let indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator).toHaveClass('opacity-100', 'border-primary');
      expect(screen.getByRole('link', { name: 'Compendium' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Compendium' })).toHaveClass('border-transparent', 'text-primary');

      rerender(<Navbar activeView="account" />);
      indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator).toHaveClass('opacity-0', 'scale-x-50');
    });

    it('re-measures on window resize event', () => {
      let currentOffsetLeft = 50;
      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });
      Object.defineProperty(HTMLElement.prototype, 'offsetLeft', {
        configurable: true,
        get() {
          return currentOffsetLeft;
        },
      });

      render(<Navbar activeView="catalog" />);
      const indicator = screen.getByTestId('navbar-active-indicator');
      expect(indicator.style.transform).toBe('translate3d(50px, 0px, 0px)');

      currentOffsetLeft = 75;
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(indicator.style.transform).toBe('translate3d(75px, 0px, 0px)');
    });

    it('disables gliding indicator and stays on fallback border when prefers-reduced-motion is active', () => {
      vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
        configurable: true,
        get() {
          return 80;
        },
      });

      render(<Navbar activeView="bookshelf" />);
      expect(screen.queryByTestId('navbar-active-indicator')).not.toBeInTheDocument();
      const bookshelfBtn = screen.getByLabelText('Bookshelf');
      expect(bookshelfBtn).toHaveClass('border-primary');
    });
  });

  describe('Desktop Account Hover Menu & Touch Suppression', () => {
    it('opens the hover quick-menu on mouse enter, closes after 150ms on mouse leave, and triggers signOut on Sign Out click', async () => {
      vi.useFakeTimers();
      const mockSignOut = vi.fn().mockResolvedValue(undefined);
      const { useAuthStore } = await import('@/stores/useAuthStore');
      useAuthStore.setState({
        user: {
          id: 'u1',
          email: 'scholar@bookarium.test',
          email_confirmed_at: '2026-10-01T00:00:00Z',
        } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
        profile: { display_name: 'Ada Lovelace' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['profile'],
        signOut: mockSignOut,
      });

      render(<Navbar activeView="catalog" />);
      const userLink = screen.getByLabelText('User Account');
      const wrapper = userLink.parentElement!;

      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();

      fireEvent.mouseEnter(wrapper);
      expect(screen.getByTestId('navbar-account-hover-menu')).toBeInTheDocument();
      expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
      expect(screen.queryByText('Scholar Account')).not.toBeInTheDocument();
      expect(screen.queryByText('scholar@bookarium.test')).not.toBeInTheDocument();

      // Mouse leave schedules 150ms close timer, re-entering cancels it
      fireEvent.mouseLeave(wrapper);
      fireEvent.mouseEnter(wrapper);
      act(() => {
        vi.advanceTimersByTime(200);
      });
      expect(screen.getByTestId('navbar-account-hover-menu')).toBeInTheDocument();

      // Clicking Sign Out invokes signOut and redirects to home
      const signOutBtn = screen.getByTestId('navbar-hover-sign-out-button');
      await act(async () => {
        fireEvent.click(signOutBtn);
      });
      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(mockPush).toHaveBeenCalledWith('/');
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();

      // Re-open and let 150ms timer expire on mouseLeave
      fireEvent.mouseEnter(wrapper);
      expect(screen.getByTestId('navbar-account-hover-menu')).toBeInTheDocument();
      fireEvent.mouseLeave(wrapper);
      act(() => {
        vi.advanceTimersByTime(160);
      });
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();
      vi.useRealTimers();
    });

    it('toggles the hover quick-menu on touch pointer events and closes on outside tap', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      useAuthStore.setState({
        user: {
          id: 'u1',
          email: 'scholar@bookarium.test',
          email_confirmed_at: '2026-10-01T00:00:00Z',
        } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
        profile: { display_name: 'Ada Lovelace' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['profile'],
      });

      render(<Navbar activeView="catalog" />);
      const userLink = screen.getByLabelText('User Account');
      const wrapper = userLink.parentElement!;

      // Initial touch tap on Account button toggles the quick-menu open
      fireEvent.touchStart(wrapper);
      fireEvent.click(userLink);
      expect(screen.getByTestId('navbar-account-hover-menu')).toBeInTheDocument();
      expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
      expect(screen.queryByText('@')).not.toBeInTheDocument();

      // Outside tap closes the menu
      fireEvent.pointerDown(document.body);
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();

      // Second touch tap toggles it open again, tapping Account closes menu
      fireEvent.touchStart(wrapper);
      fireEvent.click(userLink);
      const menu = screen.getByTestId('navbar-account-hover-menu');
      expect(menu).toBeInTheDocument();

      const accountLink = within(menu).getByRole('menuitem', { name: 'Account' });
      fireEvent.click(accountLink);
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();

      // Mouse pointerDown resets the touch suppression flag
      fireEvent.pointerDown(wrapper, { pointerType: 'mouse' });
      fireEvent.mouseEnter(wrapper);
      expect(screen.getByTestId('navbar-account-hover-menu')).toBeInTheDocument();
      expect(screen.getByTestId('brand-monogram-icon')).toHaveAttribute('viewBox', '30 38 456 456');
    });

    it('supports Spacebar default prevention on brand, Primary navigation aria-current, and keyboard Account menu navigation', () => {
      const handleViewChange = vi.fn();
      render(<Navbar activeView="bookshelf" onViewChange={handleViewChange} />);

      const nav = screen.getByRole('navigation', { name: 'Primary navigation' });
      expect(nav).toBeInTheDocument();

      const bookshelfTab = screen.getByRole('button', { name: /Bookshelf/i });
      const catalogTab = screen.getByRole('button', { name: 'Catalog' });
      expect(bookshelfTab).toHaveAttribute('aria-current', 'page');
      expect(catalogTab).not.toHaveAttribute('aria-current');

      const brandTrigger = screen.getByRole('button', { name: /Bookarium/i });
      const spaceEvent = new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
      act(() => {
        brandTrigger.dispatchEvent(spaceEvent);
      });
      expect(spaceEvent.defaultPrevented).toBe(true);
      expect(handleViewChange).toHaveBeenCalledWith('catalog');
    });

    it('opens Account menu with ArrowDown, closes with Escape returning focus, and closes on outside blur', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      useAuthStore.setState({
        user: { id: 'u1', email: 'ada@example.com' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
        profile: { display_name: 'Ada Lovelace' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['profile'],
      });

      render(<Navbar activeView="catalog" />);
      const accountBtn = screen.getByLabelText('User Account');
      expect(accountBtn).toHaveAttribute('aria-haspopup', 'menu');
      expect(accountBtn).toHaveAttribute('aria-expanded', 'false');

      accountBtn.focus();
      fireEvent.keyDown(accountBtn, { key: 'ArrowDown' });

      const menu = screen.getByTestId('navbar-account-hover-menu');
      expect(menu).toBeInTheDocument();
      expect(accountBtn).toHaveAttribute('aria-expanded', 'true');
      expect(accountBtn).toHaveAttribute('aria-controls', menu.id);

      const firstMenuItem = within(menu).getAllByRole('menuitem')[0];
      await waitFor(() => {
        expect(document.activeElement).toBe(firstMenuItem);
      });

      fireEvent.keyDown(menu, { key: 'Escape' });
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(accountBtn);

      fireEvent.keyDown(accountBtn, { key: 'ArrowDown' });
      const reopenedMenu = screen.getByTestId('navbar-account-hover-menu');
      const outsideButton = screen.getByRole('button', { name: 'Catalog' });
      fireEvent.blur(reopenedMenu.parentElement!, { relatedTarget: outsideButton });
      expect(screen.queryByTestId('navbar-account-hover-menu')).not.toBeInTheDocument();
    });

    it('forwards optional onCompendiumClick, hover-debounced onPrefetchCompendium, and onAccountNavigate callbacks cleanly', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      const onCompendiumClick = vi.fn((e: React.MouseEvent<HTMLAnchorElement>) => e.preventDefault());
      const onPrefetchCompendium = vi.fn();
      const onAccountNavigate = vi.fn();
      useAuthStore.setState({
        user: { id: 'user-1', email: 'reader@bookarium.test' } as unknown as ReturnType<
          typeof useAuthStore.getState
        >['user'],
      });

      vi.useFakeTimers();
      try {
        render(
          <Navbar
            activeView="catalog"
            onCompendiumClick={onCompendiumClick}
            onPrefetchCompendium={onPrefetchCompendium}
            onAccountNavigate={onAccountNavigate}
          />
        );

        const compendiumLink = screen.getByRole('link', { name: 'Compendium' });

        // Accidental cursor sweep-through (< 120ms) must not trigger prefetch
        fireEvent.mouseEnter(compendiumLink);
        vi.advanceTimersByTime(60);
        fireEvent.mouseLeave(compendiumLink);
        vi.advanceTimersByTime(200);
        expect(onPrefetchCompendium).not.toHaveBeenCalled();

        // Sustained hover (>= 120ms) fires prefetch once
        fireEvent.mouseEnter(compendiumLink);
        vi.advanceTimersByTime(119);
        expect(onPrefetchCompendium).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(onPrefetchCompendium).toHaveBeenCalledTimes(1);

        // Accidental brief focus-then-blur (< 120ms) must not trigger prefetch
        fireEvent.focus(compendiumLink);
        vi.advanceTimersByTime(60);
        fireEvent.blur(compendiumLink);
        vi.advanceTimersByTime(200);
        expect(onPrefetchCompendium).toHaveBeenCalledTimes(1);

        // Sustained keyboard focus (>= 120ms) fires prefetch once
        fireEvent.focus(compendiumLink);
        vi.advanceTimersByTime(119);
        expect(onPrefetchCompendium).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(1);
        expect(onPrefetchCompendium).toHaveBeenCalledTimes(2);

        // Clicking before 120ms cancels any pending hover timer cleanly
        fireEvent.mouseEnter(compendiumLink);
        fireEvent.click(compendiumLink);
        vi.advanceTimersByTime(200);
        expect(onPrefetchCompendium).toHaveBeenCalledTimes(2);
        expect(onCompendiumClick).toHaveBeenCalledTimes(1);

        const accountLink = screen.getByLabelText('User Account');
        fireEvent.click(accountLink);
        expect(onAccountNavigate).toHaveBeenCalledTimes(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('CQ-3: still navigates home when signOut rejects from the account hover menu', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      const signOutMock = vi.fn().mockRejectedValueOnce(new Error('Network fail'));
      mockPush.mockClear();
      useAuthStore.setState({
        user: { id: 'u-signout-err', email: 'reader@bookarium.test' } as never,
        signOut: signOutMock,
      });

      render(<Navbar activeView="account" />);
      const accountBtn = screen.getByLabelText('User Account');
      fireEvent.keyDown(accountBtn, { key: 'ArrowDown' });
      const signOutItem = await screen.findByTestId('navbar-hover-sign-out-button');
      fireEvent.click(signOutItem);

      await waitFor(() => {
        expect(signOutMock).toHaveBeenCalledTimes(1);
        expect(mockPush).toHaveBeenCalledWith('/');
      });
    });

    it('renders Skip-to-Main-Content link, cycles Account menu with Arrow/Home/End, and wires aria-describedby for offline/notifications', async () => {
      const { useAuthStore } = await import('@/stores/useAuthStore');
      const networkModule = await import('@/hooks/useNetworkStatus');
      const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
        isOnline: false,
        isOffline: true,
      });

      useAuthStore.setState({
        user: {
          id: 'u-kbd',
          email: 'kbd@bookarium.test',
          email_confirmed_at: '2026-10-01T00:00:00Z',
        } as never,
        profile: { display_name: 'Kbd Scholar' } as never,
      });

      render(<Navbar activeView="catalog" />);

      const skipLink = screen.getByRole('link', { name: 'Skip to main content' });
      expect(skipLink).toHaveAttribute('href', '#main-content');

      const accountBtn = screen.getByLabelText('User Account');
      const describedById = accountBtn.getAttribute('aria-describedby');
      expect(describedById).toBeTruthy();
      expect(document.getElementById(describedById!)).toHaveTextContent('Offline Mode');

      // Open menu via ArrowDown, wait for rAF focus, then cycle menu items
      fireEvent.keyDown(accountBtn, { key: 'ArrowDown' });
      const menu = await screen.findByTestId('navbar-account-hover-menu');
      const items = within(menu).getAllByRole('menuitem');
      expect(items.length).toBeGreaterThanOrEqual(2);

      items[0].focus();
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[1]);
      fireEvent.keyDown(menu, { key: 'End' });
      expect(document.activeElement).toBe(items[items.length - 1]);
      fireEvent.keyDown(menu, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[0]);
      fireEvent.keyDown(menu, { key: 'ArrowUp' });
      expect(document.activeElement).toBe(items[items.length - 1]);
      fireEvent.keyDown(menu, { key: 'Home' });
      expect(document.activeElement).toBe(items[0]);

      networkSpy.mockRestore();
    });
  });
});

