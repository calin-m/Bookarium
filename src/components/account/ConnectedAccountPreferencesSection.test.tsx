import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConnectedAccountPreferencesSection } from './ConnectedAccountPreferencesSection';
import { useThemeStore } from '@/stores/useThemeStore';
import { usePreferencesStore } from '@/stores/usePreferencesStore';
import { useReaderStore } from '@/stores/useReaderStore';
import { useAnnotationStore } from '@/stores/useAnnotationStore';
import * as preferencesSync from '@/lib/preferences-sync';

describe('ConnectedAccountPreferencesSection', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useThemeStore.setState({ theme: 'light' });
    usePreferencesStore.setState({
      stickyScrollEnabled: true,
      speechRate: 1,
      speechVoiceURI: null,
      speechAutoPageAdvance: false,
      speechHighlightEnabled: true,
      exitBookmarkReminderEnabled: true,
      customDefaults: null,
    });
    useReaderStore.setState({
      fontFamily: 'serif',
      fontSize: 18,
      isFontSizeCustomized: false,
      lineHeight: 1.6,
      brightness: 100,
      readingMode: 'paginated',
      columnWidth: 'wide',
      pageTransition: '3d',
      isPageTransitionCustomized: false,
      theme: 'light',
    });
    useAnnotationStore.setState({ spoilerShieldEnabled: true });
  });

  it('connects store state to AccountPreferencesSection and propagates updates and cloud sync', () => {
    const syncSpy = vi
      .spyOn(preferencesSync, 'schedulePreferencesCloudSync')
      .mockImplementation(() => {});
    const onThemeChange = vi.fn();

    const { rerender } = render(
      <ConnectedAccountPreferencesSection onThemeChange={onThemeChange} />
    );

    fireEvent.click(screen.getByRole('button', { name: /Sepia/i }));
    expect(onThemeChange).toHaveBeenCalledWith('sepia');

    // Without custom onThemeChange, updates both theme & reader stores directly and schedules sync
    rerender(<ConnectedAccountPreferencesSection />);
    fireEvent.click(screen.getByRole('button', { name: /Dark/i }));
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useReaderStore.getState().theme).toBe('dark');
    expect(syncSpy).toHaveBeenCalledWith(0);

    // Sticky scroll toggle updates store and triggers debounced cloud sync
    const stickyToggle = screen.getByRole('button', { name: /Always Fixed/i });
    fireEvent.click(stickyToggle);
    expect(usePreferencesStore.getState().stickyScrollEnabled).toBe(false);
    expect(syncSpy).toHaveBeenCalled();

    // Renders offline storage limit panel with default 250 MB and updates local store
    expect(screen.getByTestId('offline-storage-limit-panel')).toHaveTextContent(
      '0.0 MB / 250 MB (0 volumes)'
    );
    fireEvent.click(screen.getByTestId('offline-limit-preset-1024'));
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(1024);
  });
});
