import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { OfflineStorageLimitCard } from './OfflineStorageLimitCard';

describe('OfflineStorageLimitCard', () => {
  it('renders extended MB/GB/Browser Limit presets, usage formatting, and emits selected preset', () => {
    const onOfflineStorageLimitChange = vi.fn();
    render(
      <OfflineStorageLimitCard
        offlineStorageLimitMb={250}
        onOfflineStorageLimitChange={onOfflineStorageLimitChange}
        offlineUsageBytes={12 * 1024 * 1024}
        offlineBookCount={2}
      />
    );

    const panel = screen.getByTestId('offline-storage-limit-panel');
    expect(panel).toHaveTextContent('12.0 MB / 250 MB (2 volumes)');

    expect(screen.queryByTestId('offline-limit-preset-50')).not.toBeInTheDocument();
    expect(screen.getByTestId('offline-limit-preset-100')).toHaveTextContent('100 MB');
    expect(screen.getByTestId('offline-limit-preset-250')).toHaveTextContent('250 MB');
    expect(screen.getByTestId('offline-limit-preset-500')).toHaveTextContent('500 MB');
    expect(screen.getByTestId('offline-limit-preset-1024')).toHaveTextContent('1 GB');
    expect(screen.getByTestId('offline-limit-preset-2048')).toHaveTextContent('2 GB');
    expect(screen.getByTestId('offline-limit-preset-unlimited')).toHaveTextContent('Browser Limit');

    fireEvent.click(screen.getByTestId('offline-limit-preset-1024'));
    expect(onOfflineStorageLimitChange).toHaveBeenCalledWith(1024);
    fireEvent.click(screen.getByTestId('offline-limit-preset-2048'));
    expect(onOfflineStorageLimitChange).toHaveBeenCalledWith(2048);
    fireEvent.click(screen.getByTestId('offline-limit-preset-unlimited'));
    expect(onOfflineStorageLimitChange).toHaveBeenCalledWith(null);
  });

  it('preserves legacy 50 MB selection, formats GB usage, shows cover-cache delta, and handles persistence badge/request', async () => {
    const onRequestPersistentStorage = vi.fn().mockResolvedValue(true);
    const { rerender } = render(
      <OfflineStorageLimitCard
        offlineStorageLimitMb={50}
        onOfflineStorageLimitChange={vi.fn()}
        offlineUsageBytes={1536 * 1024 * 1024}
        offlineBookCount={1}
        browserUsageBytes={1536 * 1024 * 1024 + 5 * 1024 * 1024}
        isStoragePersisted={false}
        onRequestPersistentStorage={onRequestPersistentStorage}
      />
    );

    expect(screen.getByTestId('offline-limit-preset-50')).toHaveTextContent('50 MB');
    expect(screen.getByTestId('offline-storage-limit-panel')).toHaveTextContent(
      '1.50 GB / 50 MB (1 volume)'
    );
    expect(screen.getByTestId('offline-browser-cache-delta')).toHaveTextContent('+5.0 MB');
    expect(screen.getByTestId('best-effort-storage-notice')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('request-persistent-storage-btn'));
    await waitFor(() => {
      expect(onRequestPersistentStorage).toHaveBeenCalledTimes(1);
    });

    rerender(
      <OfflineStorageLimitCard
        offlineStorageLimitMb={1024}
        onOfflineStorageLimitChange={vi.fn()}
        offlineUsageBytes={100 * 1024 * 1024}
        offlineBookCount={3}
        browserUsageBytes={100 * 1024 * 1024}
        isStoragePersisted={true}
      />
    );

    expect(screen.getByTestId('persistent-storage-badge')).toHaveTextContent(
      /Protected from browser auto-eviction/i
    );
    expect(screen.queryByTestId('offline-browser-cache-delta')).not.toBeInTheDocument();
  });

  it('renders an accessible progress bar for numeric limits and shows denial feedback when persist() returns false', async () => {
    const onDenied = vi.fn().mockResolvedValue(false);
    const { rerender } = render(
      <OfflineStorageLimitCard
        offlineStorageLimitMb={100}
        onOfflineStorageLimitChange={vi.fn()}
        offlineUsageBytes={85 * 1024 * 1024}
        offlineBookCount={4}
        isStoragePersisted={false}
        onRequestPersistentStorage={onDenied}
      />
    );

    expect(
      screen.getByRole('heading', { level: 3, name: 'Offline Storage Limit (This Device)' })
    ).toBeInTheDocument();
    const bar = screen.getByTestId('offline-storage-progress-bar');
    expect(bar).toHaveAttribute('role', 'progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '85');
    expect(bar.firstElementChild).toHaveClass('bg-warning');

    fireEvent.click(screen.getByTestId('request-persistent-storage-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('persistent-storage-denied-notice')).toHaveAttribute(
        'role',
        'status'
      );
    });

    // Unlimited preset hides numeric progress bar
    rerender(
      <OfflineStorageLimitCard
        offlineStorageLimitMb={null}
        onOfflineStorageLimitChange={vi.fn()}
        offlineUsageBytes={85 * 1024 * 1024}
        offlineBookCount={4}
        isStoragePersisted={true}
      />
    );
    expect(screen.queryByTestId('offline-storage-progress-bar')).not.toBeInTheDocument();
    expect(screen.queryByTestId('persistent-storage-denied-notice')).not.toBeInTheDocument();
  });
});
