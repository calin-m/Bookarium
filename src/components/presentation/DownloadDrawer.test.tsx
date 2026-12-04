import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import React from 'react';
import { unzipSync, strFromU8 } from 'fflate';
import { DownloadDrawer } from './DownloadDrawer';
import { mockBooks } from '@/mocks/handlers';
import { useJurisdictionStore } from '@/stores/useJurisdictionStore';
import { useThemeStore } from '@/stores/useThemeStore';
import type { CatalogBook } from '@/types/book.types';

vi.mock('@/lib/offline-storage', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/offline-storage')>();
  return {
    ...actual,
    getOfflineBookIds: vi.fn().mockResolvedValue([]),
    getAllOfflineBookMetas: vi.fn().mockResolvedValue([]),
    getOfflineBook: vi.fn().mockResolvedValue(null),
    getOfflineBookCover: vi.fn().mockResolvedValue(null),
    saveOfflineBook: vi.fn().mockResolvedValue(undefined),
    removeOfflineBook: vi.fn().mockResolvedValue(undefined),
    getStorageQuota: vi.fn().mockResolvedValue(null),
    OFFLINE_BOOKS_UPDATED_EVENT: 'bookarium:offline-updated',
    notifyOfflineStorageChanged: vi.fn(),
  };
});

const ASYNC_EXPORT_WAIT_OPTIONS = { timeout: 5000 };

describe('DownloadDrawer component', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const storage = await import('@/lib/offline-storage');
    vi.mocked(storage.getOfflineBookIds).mockResolvedValue([]);
    vi.mocked(storage.getOfflineBook).mockResolvedValue(null);
    vi.mocked(storage.getOfflineBookCover).mockResolvedValue(null);
    useJurisdictionStore.setState({
      country: 'US',
      rule: 'US_PUBLIC_DOMAIN',
      overrideCountry: null,
    });
    useThemeStore.setState({ theme: 'light' });
  });

  it('should render active plain-text export and disabled Coming Soon formats with zero external Gutenberg hotlinks', () => {
    const handleClose = vi.fn();
    const { container } = render(
      <DownloadDrawer
        book={mockBooks[0]}
        isOpen={true}
        onClose={handleClose}
      />
    );

    expect(screen.getByText('Download Hub')).toBeInTheDocument();
    const titleEl = screen.getByText('Pride and Prejudice');
    expect(titleEl).toBeInTheDocument();
    expect(titleEl).toHaveClass('line-clamp-2');
    const copyMeta = screen.getByTestId(`download-drawer-copy-meta-${mockBooks[0].id}`);
    expect(copyMeta).toHaveAttribute('data-tooltip', 'Pride and Prejudice — by Jane Austen');
    expect(screen.getByText('EPUB E-Reader')).toBeInTheDocument();
    expect(screen.getByText('Clean Plain Text')).toBeInTheDocument();
    expect(screen.getByText('Public Domain')).toBeInTheDocument();

    const formatsGrid = screen.getByTestId('download-formats-grid');
    expect(formatsGrid).toHaveClass('grid', 'grid-cols-1', 'sm:grid-cols-2');
    expect(within(formatsGrid).queryAllByRole('link')).toHaveLength(0);
    expect(container.querySelectorAll('a[href*="gutenberg"]')).toHaveLength(0);

    const txtRow = screen.getByTestId('download-format-row-.txt');
    expect(within(txtRow).getByText('Default')).toBeInTheDocument();
    expect(
      within(txtRow).getByRole('button', { name: `Download ${mockBooks[0].title} as plain text (.txt)` })
    ).not.toBeDisabled();

    const epubRow = screen.getByTestId('download-format-row-.epub');
    const htmlRow = screen.getByTestId('download-format-row-.html');
    expect(
      within(epubRow).getByRole('button', { name: `Download ${mockBooks[0].title} as EPUB (.epub)` })
    ).not.toBeDisabled();
    expect(within(epubRow).queryByText('Default')).not.toBeInTheDocument();
    expect(
      within(htmlRow).getByRole('button', { name: `Download ${mockBooks[0].title} as Web HTML (.html)` })
    ).not.toBeDisabled();
    expect(within(htmlRow).queryByText('Default')).not.toBeInTheDocument();

    const mobiRow = screen.getByTestId('download-format-row-.mobi');
    const mobiBtn = within(mobiRow).getByRole('button', { name: /coming soon/i });
    expect(mobiBtn).toBeDisabled();
    expect(within(mobiRow).queryByText('Default')).not.toBeInTheDocument();
  });

  it('should return null when book is null', () => {
    const { container } = render(
      <DownloadDrawer book={null} isOpen={true} onClose={() => {}} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('should neutralize download links and show legal banner when book is protected in UK', () => {
    act(() => {
      useJurisdictionStore.getState().setCountry('GB');
    });

    const christieBook: CatalogBook = {
      id: 863,
      title: 'The Mysterious Affair at Styles',
      authors: [{ name: 'Christie, Agatha', birth_year: 1890, death_year: 1976 }],
      translators: [],
      subjects: ['Fiction'],
      bookshelves: [],
      languages: ['en'],
      copyright: false,
      media_type: 'Text',
      formats: { 'application/epub+zip': 'https://example.com/epub' },
      download_count: 500,
    };

    render(
      <DownloadDrawer
        book={christieBook}
        isOpen={true}
        onClose={() => {}}
      />
    );

    expect(screen.getByText('Regional Copyright Notice')).toBeInTheDocument();
    expect(screen.getByText(/Protected in GB/i)).toBeInTheDocument();
    expect(screen.getByText(/Downloads Withheld Under Local Copyright Law/i)).toBeInTheDocument();
    expect(screen.getByText(/January 1, 2047/i)).toBeInTheDocument();
    // Verify zero download buttons are present in the DOM
    expect(screen.queryByText('Download')).not.toBeInTheDocument();
  });

  it('should expose same-origin plain-text download and Coming Soon states even when book.formats is empty', () => {
    const minimalBook = {
      ...mockBooks[0],
      formats: {},
    };

    render(
      <DownloadDrawer
        book={minimalBook}
        isOpen={true}
        onClose={() => {}}
      />
    );

    const downloadButtons = screen.getAllByRole('button', {
      name: /as (?:plain text \(\.txt\)|Web HTML \(\.html\)|EPUB \(\.epub\))/i,
    });
    expect(downloadButtons).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /coming soon/i })).toHaveLength(1);
    expect(screen.queryByText('Unavailable')).not.toBeInTheDocument();
  });

  it('fetches plain text via /api/books/content and triggers sanitized Blob download on click', async () => {
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('It is a truth universally acknowledged.', { status: 200 }));
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:https://bookarium.app/mock-txt');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });

    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    const clickSpy = vi.fn();
    HTMLAnchorElement.prototype.click = clickSpy;
    let appendedDownloadName = '';
    const originalAppendChild = document.body.appendChild.bind(document.body);
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        appendedDownloadName = node.download;
      }
      return originalAppendChild(node);
    });

    try {
      render(
        <DownloadDrawer
          book={mockBooks[0]}
          isOpen={true}
          onClose={() => {}}
        />
      );

      const txtDownloadBtn = screen.getByRole('button', {
        name: `Download ${mockBooks[0].title} as plain text (.txt)`,
      });

      await act(async () => {
        fireEvent.click(txtDownloadBtn);
      });

      expect(fetchSpy).toHaveBeenCalledWith(`/api/books/content?id=${mockBooks[0].id}`);
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
      expect(appendedDownloadName).toBe('pride-and-prejudice-pg1342.txt');
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:https://bookarium.app/mock-txt');
      expect(screen.getByTestId('download-export-success')).toHaveTextContent(
        'Plain text (.txt) download started.'
      );
    } finally {
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      appendSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('displays inline error banner without downloading when /api/books/content returns 404', async () => {
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ error: 'Plain text unavailable in R2.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    render(
      <DownloadDrawer
        book={mockBooks[0]}
        isOpen={true}
        onClose={() => {}}
      />
    );

    const txtDownloadBtn = screen.getByRole('button', {
      name: `Download ${mockBooks[0].title} as plain text (.txt)`,
    });

    await act(async () => {
      fireEvent.click(txtDownloadBtn);
    });

    const errBanner = screen.getByTestId('download-export-error');
    expect(errBanner).toHaveTextContent('Plain text unavailable in R2.');
    expect(screen.queryByTestId('download-export-success')).not.toBeInTheDocument();
    fetchSpy.mockRestore();
  });

  it('should render content advisory banner when book contains mature subjects', () => {
    const matureBook: CatalogBook = {
      ...mockBooks[0],
      id: 99999,
      title: 'Memoirs of a Woman of Pleasure',
      subjects: ['Erotic literature', 'Prostitution -- England -- Fiction'],
      bookshelves: ['Banned Books'],
    };

    render(
      <DownloadDrawer
        book={matureBook}
        isOpen={true}
        onClose={() => {}}
      />
    );

    expect(screen.getByText('Historical Content Advisory')).toBeInTheDocument();
    expect(screen.getByText(/Erotic literature/i)).toBeInTheDocument();
  });

  it('renders Browser Offline Cache card and allows saving and removing book for offline reading', async () => {
    const { getOfflineBookIds, saveOfflineBook, removeOfflineBook } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('Full text for offline cache', { status: 200 }));

    render(
      <DownloadDrawer
        book={mockBooks[0]}
        isOpen={true}
        onClose={() => {}}
      />
    );

    expect(screen.getByTestId('download-drawer-offline-card')).toBeInTheDocument();
    const saveOfflineBtn = screen.getByRole('button', { name: `Save ${mockBooks[0].title} for offline reading` });
    expect(saveOfflineBtn).toBeInTheDocument();

    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);

    await act(async () => {
      fireEvent.click(saveOfflineBtn);
    });

    expect(saveOfflineBook).toHaveBeenCalledWith(
      mockBooks[0].id,
      mockBooks[0].title,
      'Full text for offline cache',
      mockBooks[0].authors,
      undefined,
      expect.objectContaining({ contentFormat: 'txt' })
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: `Remove offline copy of ${mockBooks[0].title}` })).toBeInTheDocument();
    }, ASYNC_EXPORT_WAIT_OPTIONS);

    const removeBtn = screen.getByRole('button', { name: `Remove offline copy of ${mockBooks[0].title}` });
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    await act(async () => {
      fireEvent.click(removeBtn);
    });

    const confirmModal = screen.getByTestId('remove-offline-book-dialog');
    expect(confirmModal).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(confirmModal).getByRole('button', { name: /remove download/i }));
    });

    expect(removeOfflineBook).toHaveBeenCalledWith(mockBooks[0].id);
    fetchSpy.mockRestore();
  });

  it('displays Offline Mode Notice Banner, disables external format links and Save Offline when offline and book is not cached', async () => {
    const { getOfflineBookIds } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([]);

    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });

    render(
      <DownloadDrawer
        book={mockBooks[0]}
        isOpen={true}
        onClose={() => {}}
      />
    );

    const banner = screen.getByTestId('download-drawer-offline-mode-banner');
    expect(banner).toBeInTheDocument();
    expect(banner).toHaveTextContent(/Offline Mode Active/i);
    expect(banner).toHaveTextContent(/You can only export or remove already-downloaded books while offline/i);

    const saveOfflineBtn = screen.getByRole('button', { name: `Save ${mockBooks[0].title} for offline reading` });
    expect(saveOfflineBtn).toBeDisabled();

    // Uncached export formats (.txt, .epub, .html) show disabled Offline buttons while .mobi stays Coming Soon
    expect(screen.queryByRole('link', { name: /Download/i })).not.toBeInTheDocument();
    const offlineFormatButtons = screen.getAllByRole('button', { name: 'Offline' });
    expect(offlineFormatButtons).toHaveLength(3);
    offlineFormatButtons.forEach((btn) => {
      expect(btn).toBeDisabled();
    });
    const comingSoonButtons = screen.getAllByRole('button', { name: /coming soon/i });
    expect(comingSoonButtons).toHaveLength(1);
    expect(comingSoonButtons[0]).toBeDisabled();

    networkSpy.mockRestore();
  });

  it('keeps Remove and cached Plain Text export active when offline and book is already downloaded', async () => {
    const { getOfflineBookIds, getOfflineBook, removeOfflineBook } = await import('@/lib/offline-storage');
    vi.mocked(getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);
    vi.mocked(getOfflineBook).mockResolvedValue('Offline cached Pride and Prejudice text');

    const networkModule = await import('@/hooks/useNetworkStatus');
    const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
      isOnline: false,
      isOffline: true,
    });
    const fetchSpy = vi.spyOn(global, 'fetch');
    const createObjectUrlSpy = vi.fn().mockReturnValue('blob:https://bookarium.app/offline-txt');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = vi.fn();

    try {
      render(
        <DownloadDrawer
          book={mockBooks[0]}
          isOpen={true}
          onClose={() => {}}
        />
      );

      expect(screen.getByTestId('download-drawer-offline-mode-banner')).toBeInTheDocument();

      const offlineTxtBtn = await screen.findByRole('button', {
        name: `Download ${mockBooks[0].title} as plain text (.txt)`,
      });
      expect(offlineTxtBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(offlineTxtBtn);
      });

      expect(getOfflineBook).toHaveBeenCalledWith(mockBooks[0].id);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);

      const removeBtn = await screen.findByRole('button', { name: `Remove offline copy of ${mockBooks[0].title}` });
      expect(removeBtn).not.toBeDisabled();

      await act(async () => {
        fireEvent.click(removeBtn);
      });

      const confirmModal = screen.getByTestId('remove-offline-book-dialog');
      await act(async () => {
        fireEvent.click(within(confirmModal).getByRole('button', { name: /remove download/i }));
      });

      expect(removeOfflineBook).toHaveBeenCalledWith(mockBooks[0].id);
    } finally {
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      fetchSpy.mockRestore();
      networkSpy.mockRestore();
    }
  });

  it('copies book share link when clicking unified Title + Author block in DownloadDrawer', async () => {
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(
      <DownloadDrawer
        book={mockBooks[0]}
        isOpen={true}
        onClose={() => {}}
      />
    );

    const copyBlock = await screen.findByTestId(`download-drawer-copy-meta-${mockBooks[0].id}`);
    expect(copyBlock).toHaveAttribute('data-copy-book-id', String(mockBooks[0].id));
    expect(copyBlock).toHaveAttribute(
      'data-tooltip',
      'Pride and Prejudice — by Jane Austen'
    );
    fireEvent.click(copyBlock);
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
    expect(screen.getByTestId(`copy-book-link-indicator-${mockBooks[0].id}`)).toHaveTextContent(
      'Copied!'
    );

    // Keyboard activation on copy metadata triggers copy flow (onKeyDown)
    writeTextMock.mockClear();
    fireEvent.keyDown(copyBlock, { key: 'Enter' });
    expect(writeTextMock).toHaveBeenCalledWith(expect.stringMatching(/\/read\/1342$/));
  });

  it('serves cached plain text from QueryClient and surfaces HTTP 404/empty/unsupported export errors', async () => {
    const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    queryClient.setQueryData(['book-content', undefined, mockBooks[0].id], 'Cached query prose.');

    const originalCreateObjectURL = URL.createObjectURL;
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn(() => 'blob:cached-txt');
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    try {
      const { rerender } = render(
        <QueryClientProvider client={queryClient}>
          <DownloadDrawer book={mockBooks[0]} isOpen={true} onClose={() => {}} />
        </QueryClientProvider>
      );

      const txtBtn = await screen.findByRole('button', {
        name: `Download ${mockBooks[0].title} as plain text (.txt)`,
      });
      await act(async () => {
        fireEvent.click(txtBtn);
      });
      expect(fetchSpy).not.toHaveBeenCalled();

      // Clear QueryClient cache and exercise HTTP 404 and empty response error feedback
      queryClient.clear();
      fetchSpy
        .mockResolvedValueOnce(
          new Response(JSON.stringify({}), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          })
        )
        .mockResolvedValueOnce(new Response('   ', { status: 200 }));

      await act(async () => {
        fireEvent.click(txtBtn);
      });
      expect(
        await screen.findByText('Plain text for this title is currently unavailable in archive storage.')
      ).toBeInTheDocument();

      await act(async () => {
        fireEvent.click(txtBtn);
      });
      expect(
        await screen.findByText('Received empty text from archive storage.')
      ).toBeInTheDocument();

      // Unsupported export environment when createObjectURL is absent
      queryClient.setQueryData(['book-content', undefined, mockBooks[0].id], 'Valid export text');
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: undefined });
      rerender(
        <QueryClientProvider client={queryClient}>
          <DownloadDrawer book={mockBooks[0]} isOpen={true} onClose={() => {}} />
        </QueryClientProvider>
      );
      await act(async () => {
        fireEvent.click(txtBtn);
      });
      expect(
        await screen.findByText('File export is not supported in this browser environment.')
      ).toBeInTheDocument();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      fetchSpy.mockRestore();
    }
  });

  it('exports standalone Web HTML (.html) with fetched PNG cover artwork and Bookarium closing colophon', async () => {
    const sampleBookText = [
      '*** START OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      '',
      'CHAPTER I.',
      '',
      'It is a _truth_ universally acknowledged across town. '.repeat(14),
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      'Project Gutenberg License text.',
    ].join('\n');
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('type=cover')) {
        return new Response(pngBytes, {
          status: 200,
          headers: { 'Content-Type': 'image/png' },
        });
      }
      return new Response(sampleBookText, { status: 200 });
    });

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    const originalAppendChild = document.body.appendChild.bind(document.body);

    const blobCapture: { current: Blob | null } = { current: null };
    let appendedFilename = '';
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      blobCapture.current = blob instanceof Blob ? blob : null;
      return 'blob:https://bookarium.app/mock-html';
    });
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        appendedFilename = node.download;
      }
      return originalAppendChild(node);
    });

    try {
      render(<DownloadDrawer book={mockBooks[0]} isOpen={true} onClose={() => {}} />);

      const htmlBtn = screen.getByRole('button', {
        name: `Download ${mockBooks[0].title} as Web HTML (.html)`,
      });

      await act(async () => {
        fireEvent.click(htmlBtn);
      });

      await waitFor(() => {
        expect(screen.getByTestId('download-export-success')).toHaveTextContent(
          'Web HTML (.html) edition download started.'
        );
      }, ASYNC_EXPORT_WAIT_OPTIONS);

      expect(appendedFilename).toBe('pride-and-prejudice-pg1342.html');
      const htmlBlob = blobCapture.current;
      expect(htmlBlob).not.toBeNull();
      expect(htmlBlob?.type).toBe('text/html;charset=utf-8');
      const htmlText = await new Response(htmlBlob!).text();
      expect(htmlText).toContain('<meta name="generator" content="Bookarium" />');
      expect(htmlText).toContain('data:image/png;base64,');
      expect(htmlText).toContain('<em>truth</em>');
      expect(htmlText).toContain('About This Bookarium Edition');
      expect(htmlText).toContain('id="bookarium-theme-light" value="light" checked="checked"');
      expect(htmlText).not.toContain('prefers-color-scheme: dark');

      // Switching Bookarium to Cozy Coffee Sepia exports .html seeded directly into Sepia
      await act(async () => {
        useThemeStore.setState({ theme: 'sepia' });
      });
      blobCapture.current = null;

      await act(async () => {
        fireEvent.click(htmlBtn);
      });

      await waitFor(() => {
        expect(blobCapture.current).not.toBeNull();
      }, ASYNC_EXPORT_WAIT_OPTIONS);
      const sepiaBlob = blobCapture.current;
      expect(sepiaBlob).not.toBeNull();
      const sepiaText = await new Response(sepiaBlob!).text();
      expect(sepiaText).toContain('id="bookarium-theme-sepia" value="sepia" checked="checked"');
      expect(sepiaText).not.toContain('id="bookarium-theme-light" value="light" checked="checked"');
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: originalRevokeObjectURL,
      });
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      appendSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('exports valid EPUB 3 archive online when cover returns 404 and uses IndexedDB cached cover when offline', async () => {
    const sampleBookText = [
      '*** START OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      '',
      'CHAPTER I.',
      '',
      'Mr. Bennet was among the _earliest_ visitors in the parish. '.repeat(14),
      '',
      '*** END OF THE PROJECT GUTENBERG EBOOK PRIDE ***',
      'Project Gutenberg License text.',
    ].join('\n');

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('type=cover')) {
        return new Response('Not Found', { status: 404 });
      }
      return new Response(sampleBookText, { status: 200 });
    });

    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    const originalAppendChild = document.body.appendChild.bind(document.body);

    const blobCapture: { current: Blob | null } = { current: null };
    let appendedFilename = '';
    URL.createObjectURL = vi.fn((blob: Blob | MediaSource) => {
      blobCapture.current = blob instanceof Blob ? blob : null;
      return 'blob:https://bookarium.app/mock-epub';
    });
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();
    const appendSpy = vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      if (node instanceof HTMLAnchorElement) {
        appendedFilename = node.download;
      }
      return originalAppendChild(node);
    });

    try {
      const { unmount } = render(
        <DownloadDrawer book={mockBooks[0]} isOpen={true} onClose={() => {}} />
      );

      const epubBtn = screen.getByRole('button', {
        name: `Download ${mockBooks[0].title} as EPUB (.epub)`,
      });

      await act(async () => {
        fireEvent.click(epubBtn);
      });

      await waitFor(() => {
        expect(screen.getByTestId('download-export-success')).toHaveTextContent(
          'EPUB (.epub) e-book download started.'
        );
      }, ASYNC_EXPORT_WAIT_OPTIONS);

      expect(appendedFilename).toBe('pride-and-prejudice-pg1342.epub');
      const onlineBlob = blobCapture.current;
      expect(onlineBlob).not.toBeNull();
      const onlineBytes = new Uint8Array(await new Response(onlineBlob!).arrayBuffer());
      const onlineEntries = unzipSync(onlineBytes);
      expect(strFromU8(onlineEntries['mimetype'])).toBe('application/epub+zip');
      expect(onlineEntries['OEBPS/cover.jpg']).toBeUndefined();
      expect(strFromU8(onlineEntries['OEBPS/bookarium-colophon.xhtml'])).toContain(
        'About This Bookarium Edition'
      );

      // Now simulate offline cached volume + IndexedDB cover blob without network calls
      unmount();
      blobCapture.current = null;
      fetchSpy.mockClear();

      const storage = await import('@/lib/offline-storage');
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);
      vi.mocked(storage.getOfflineBookIds).mockResolvedValue([mockBooks[0].id]);
      vi.mocked(storage.getOfflineBook).mockResolvedValue(sampleBookText);
      vi.mocked(storage.getOfflineBookCover).mockResolvedValue(
        new Blob([jpegBytes], { type: 'image/jpeg' })
      );

      const networkModule = await import('@/hooks/useNetworkStatus');
      const networkSpy = vi.spyOn(networkModule, 'useNetworkStatus').mockReturnValue({
        isOnline: false,
        isOffline: true,
      });

      render(<DownloadDrawer book={mockBooks[0]} isOpen={true} onClose={() => {}} />);

      const offlineEpubBtn = await screen.findByRole('button', {
        name: `Download ${mockBooks[0].title} as EPUB (.epub)`,
      });
      await act(async () => {
        fireEvent.click(offlineEpubBtn);
      });

      await waitFor(() => {
        expect(screen.getByTestId('download-export-success')).toHaveTextContent(
          'EPUB (.epub) e-book download started.'
        );
      }, ASYNC_EXPORT_WAIT_OPTIONS);
      expect(fetchSpy).not.toHaveBeenCalled();

      const offlineBlob = blobCapture.current;
      expect(offlineBlob).not.toBeNull();
      const offlineBytes = new Uint8Array(await new Response(offlineBlob!).arrayBuffer());
      const offlineEntries = unzipSync(offlineBytes);
      expect(offlineEntries['OEBPS/cover.jpg']).toEqual(jpegBytes);
      networkSpy.mockRestore();
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: originalRevokeObjectURL,
      });
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      appendSpy.mockRestore();
      fetchSpy.mockRestore();
    }
  });

  it('serves direct EPUB archive downloads, enables client HTML cross-conversion & Save Offline on epub books, and disables Save Offline on none books', async () => {
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const originalAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = vi.fn(() => 'blob:direct-epub');
    URL.revokeObjectURL = vi.fn();
    HTMLAnchorElement.prototype.click = vi.fn();

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2]), {
          status: 200,
          headers: { 'Content-Type': 'application/epub+zip' },
        })
      );

    try {
      const epubBook = {
        ...mockBooks[0],
        id: 99001,
        content_format: 'epub' as const,
      };
      const { rerender } = render(
        <DownloadDrawer book={epubBook} isOpen={true} onClose={() => {}} />
      );

      // Save Offline enabled for epub in Phase 2
      const offlineBtn = screen.getByRole('button', {
        name: `Save ${epubBook.title} for offline reading`,
      });
      expect(offlineBtn).not.toBeDisabled();
      expect(offlineBtn).toHaveTextContent('Save Offline');

      // .txt shows Unavailable, .mobi shows Coming Soon, while .epub & .html are both active
      expect(screen.getByTestId('download-format-row-.txt')).toHaveTextContent('Unavailable');
      expect(screen.getByTestId('download-format-row-.mobi')).toHaveTextContent('Coming Soon');
      expect(screen.getByRole('button', { name: /Web HTML \(\.html\)/i })).not.toBeDisabled();

      // Clicking EPUB download fetches ?id=...&type=epub directly
      const epubDownloadBtn = screen.getByRole('button', { name: /EPUB \(\.epub\)/i });
      fireEvent.click(epubDownloadBtn);

      await waitFor(() => {
        expect(screen.getByTestId('download-export-success')).toHaveTextContent(
          'EPUB (.epub) e-book download started.'
        );
      });
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/books/content?id=${epubBook.id}&type=epub`)
      );

      // 'none' format disables Save Offline
      rerender(
        <DownloadDrawer
          book={{ ...epubBook, content_format: 'none' as const }}
          isOpen={true}
          onClose={() => {}}
        />
      );
      const disabledOfflineBtn = screen.getByRole('button', {
        name: `Save ${epubBook.title} for offline reading`,
      });
      expect(disabledOfflineBtn).toBeDisabled();
      expect(disabledOfflineBtn).toHaveTextContent('Unavailable');
    } finally {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: originalCreateObjectURL,
      });
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: originalRevokeObjectURL,
      });
      HTMLAnchorElement.prototype.click = originalAnchorClick;
      fetchSpy.mockRestore();
    }
  });
});
