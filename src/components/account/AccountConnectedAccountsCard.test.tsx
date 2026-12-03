import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountConnectedAccountsCard } from './AccountConnectedAccountsCard';

describe('AccountConnectedAccountsCard', () => {
  it('renders Connect Google when unlinked and invokes onLinkGoogle', () => {
    const onLinkGoogle = vi.fn();
    render(
      <AccountConnectedAccountsCard
        isOffline={false}
        hasGoogleIdentity={false}
        onLinkGoogle={onLinkGoogle}
        onRequestDisconnect={vi.fn()}
      />
    );

    expect(screen.getByText('Not Connected')).toBeInTheDocument();
    expect(screen.getByText('Link your Google account for 1-click sign-in')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('connect-google-button'));
    expect(onLinkGoogle).toHaveBeenCalledTimes(1);
  });

  it('renders Google Connected status, lockout warning when no password, and disconnect action', () => {
    const onRequestDisconnect = vi.fn();
    const { rerender } = render(
      <AccountConnectedAccountsCard
        isOffline={false}
        hasGoogleIdentity={true}
        canUnlinkGoogle={false}
        googleIdentityEmail="reader@gmail.com"
        onRequestDisconnect={onRequestDisconnect}
      />
    );

    expect(screen.getByText('Google Connected')).toBeInTheDocument();
    expect(screen.getByText('reader@gmail.com')).toBeInTheDocument();
    expect(screen.getByTestId('google-unlink-lockout-hint')).toBeInTheDocument();
    expect(screen.getByTestId('disconnect-google-button')).toBeDisabled();

    rerender(
      <AccountConnectedAccountsCard
        isOffline={false}
        hasGoogleIdentity={true}
        canUnlinkGoogle={true}
        userEmail="fallback@bookarium.test"
        identitySuccess="Google disconnected"
        identityError="Retry warning"
        onRequestDisconnect={onRequestDisconnect}
      />
    );

    expect(screen.getByText('fallback@bookarium.test')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Google disconnected');
    expect(screen.getByText('Retry warning')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('disconnect-google-button'));
    expect(onRequestDisconnect).toHaveBeenCalledTimes(1);
  });
});
