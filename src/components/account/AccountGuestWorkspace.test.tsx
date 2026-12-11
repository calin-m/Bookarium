import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AccountGuestWorkspace } from './AccountGuestWorkspace';
import { usePreferencesStore } from '@/stores/usePreferencesStore';

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('@/components/account/ConnectedAccountPreferencesSection', () => ({
  ConnectedAccountPreferencesSection: () => (
    <div data-testid="connected-prefs-mock">Connected Prefs</div>
  ),
}));

vi.mock('@/components/account/AccountHabitsCard', () => ({
  AccountHabitsCard: ({ completedBooksCount }: { completedBooksCount: number }) => (
    <div data-testid="guest-habits-mock">Habits {completedBooksCount}</div>
  ),
}));

vi.mock('@/components/account/AccountAccoladesCard', () => ({
  AccountAccoladesCard: () => <div data-testid="guest-accolades-mock">Accolades</div>,
}));

describe('AccountGuestWorkspace', () => {
  beforeEach(() => {
    usePreferencesStore.getState().resetAllPreferencesStore();
  });

  const baseProps = {
    isOffline: false,
    guestOfflineTab: 'preferences' as const,
    onSelectGuestOfflineTab: vi.fn(),
    completedBooksCount: 4,
    accoladeCategory: 'all' as const,
    onAccoladeCategoryChange: vi.fn(),
    onThemeChange: vi.fn(),
    onOpenAuthModal: vi.fn(),
    onClearGuestDeviceData: vi.fn().mockResolvedValue(undefined),
  };

  it('renders guest sign-in CTA online and executes Clear All Local Data confirmation flow', async () => {
    const onClearGuestDeviceData = vi.fn().mockResolvedValue(undefined);
    render(
      <AccountGuestWorkspace {...baseProps} onClearGuestDeviceData={onClearGuestDeviceData} />
    );

    expect(screen.queryByTestId('guest-offline-workspace')).not.toBeInTheDocument();
    expect(screen.getByTestId('guest-signin-card')).toBeInTheDocument();
    expect(screen.getByTestId('offline-storage-limit-panel')).toHaveTextContent(
      '0.0 MB / 250 MB (0 volumes)'
    );
    fireEvent.click(screen.getByTestId('offline-limit-preset-2048'));
    expect(usePreferencesStore.getState().offlineStorageLimitMb).toBe(2048);

    fireEvent.click(screen.getByRole('button', { name: /Sign In \/ Sign Up/i }));
    expect(baseProps.onOpenAuthModal).toHaveBeenCalledWith('sign_in');

    fireEvent.click(screen.getByTestId('guest-clear-local-data-btn'));
    expect(screen.getByTestId('guest-clear-local-data-dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('confirm-guest-clear-local-data-btn'));
    await waitFor(() => {
      expect(onClearGuestDeviceData).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId('guest-local-data-cleared-notice')).toBeInTheDocument();
  });

  it('renders guest-offline-workspace strictly before guest-signin-card and switches offline tabs', () => {
    const onSelectGuestOfflineTab = vi.fn();
    const { rerender } = render(
      <AccountGuestWorkspace
        {...baseProps}
        isOffline={true}
        guestOfflineTab="preferences"
        onSelectGuestOfflineTab={onSelectGuestOfflineTab}
      />
    );

    const workspace = screen.getByTestId('guest-offline-workspace');
    const signInCard = screen.getByTestId('guest-signin-card');
    expect(
      Boolean(
        workspace.compareDocumentPosition(signInCard) & Node.DOCUMENT_POSITION_FOLLOWING
      )
    ).toBe(true);
    expect(screen.getByTestId('connected-prefs-mock')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In \/ Sign Up/i })).toBeDisabled();

    fireEvent.click(screen.getByRole('tab', { name: /Local Habits/i }));
    expect(onSelectGuestOfflineTab).toHaveBeenCalledWith('habits');

    rerender(
      <AccountGuestWorkspace
        {...baseProps}
        isOffline={true}
        guestOfflineTab="habits"
        onSelectGuestOfflineTab={onSelectGuestOfflineTab}
      />
    );
    expect(screen.getByTestId('guest-habits-mock')).toHaveTextContent('Habits 4');
    expect(screen.getByTestId('guest-accolades-mock')).toBeInTheDocument();
  });
});
