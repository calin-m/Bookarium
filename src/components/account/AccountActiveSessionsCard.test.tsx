import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { AccountActiveSessionsCard } from './AccountActiveSessionsCard';
import type { ActiveUserSession } from '@/lib/session-device-parser';

describe('AccountActiveSessionsCard', () => {
  const sessions: ActiveUserSession[] = [
    {
      id: 's-cur',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
      ipAddress: '203.0.113.x',
      createdAt: '2026-11-01T10:00:00Z',
      updatedAt: '2026-11-02T10:00:00Z',
      refreshedAt: '2026-11-03T10:00:00Z',
      notAfter: null,
      isCurrent: true,
    },
    {
      id: 's-mob',
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1',
      ipAddress: '198.51.100.x',
      createdAt: '2026-11-01T08:00:00Z',
      updatedAt: '2026-11-01T09:00:00Z',
      refreshedAt: null,
      notAfter: null,
      isCurrent: false,
    },
    {
      id: 's-tab',
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Safari/604.1',
      ipAddress: '198.51.100.x',
      createdAt: '2026-11-01T07:00:00Z',
      updatedAt: '2026-11-01T07:30:00Z',
      refreshedAt: null,
      notAfter: null,
      isCurrent: false,
    },
    {
      id: 's-unk',
      userAgent: '',
      ipAddress: '',
      createdAt: '2026-11-01T06:00:00Z',
      updatedAt: '2026-11-01T06:10:00Z',
      refreshedAt: null,
      notAfter: null,
      isCurrent: false,
    },
  ];

  const baseProps = {
    userEmail: 'scholar@bookarium.test',
    sessions,
    isLoadingSessions: false,
    hasLoadedSessions: true,
    isSessionsRpcUnavailable: false,
    sessionsError: null,
    sessionsSuccess: null,
    revokingSessionId: null,
    isSigningOutScope: null,
    isOffline: false,
    disableSignOutOthers: false,
    hasRevokeHandler: true,
    hasSignOutOtherDevicesHandler: true,
    hasSignOutAllDevicesHandler: true,
    onRefreshSessions: vi.fn(),
    onRequestRevokeSession: vi.fn(),
    onRequestSignOutLocal: vi.fn(),
    onRequestSignOutOthers: vi.fn(),
    onRequestSignOutAll: vi.fn(),
  };

  it('renders session rows, masked IPs, duplicate fingerprint hints, and action triggers', () => {
    const duplicateSessions = [
      sessions[0]!,
      { ...sessions[0]!, id: 's-dup', isCurrent: false },
    ];
    render(<AccountActiveSessionsCard {...baseProps} sessions={duplicateSessions} />);

    expect(screen.getByTestId('current-session-badge')).toHaveTextContent('This device');
    expect(screen.getByTestId('session-ip-s-cur')).toHaveTextContent('203.0.113.x');
    expect(screen.getByTestId('sessions-duplicate-hint')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh active device sessions' }));
    expect(baseProps.onRefreshSessions).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Revoke session on/i }));
    expect(baseProps.onRequestRevokeSession).toHaveBeenCalledWith(
      expect.objectContaining({ session: expect.objectContaining({ id: 's-dup' }) })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out This Browser' }));
    expect(baseProps.onRequestSignOutLocal).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out Other Devices' }));
    expect(baseProps.onRequestSignOutOthers).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out All Devices' }));
    expect(baseProps.onRequestSignOutAll).toHaveBeenCalledTimes(1);
  });

  it('renders offline, RPC-unavailable, loading, error/success, and empty states cleanly', () => {
    const { rerender } = render(
      <AccountActiveSessionsCard
        {...baseProps}
        sessions={[]}
        hasLoadedSessions={false}
        isLoadingSessions={true}
        sessionsError="RPC error"
        sessionsSuccess="Signed out"
      />
    );

    expect(screen.getByTestId('sessions-error-banner')).toHaveTextContent('RPC error');
    expect(screen.getByTestId('sessions-success-banner')).toHaveTextContent('Signed out');
    const loadingIndicator = screen.getByTestId('sessions-loading-indicator');
    expect(loadingIndicator).toBeInTheDocument();
    expect(loadingIndicator).toHaveAttribute('role', 'status');

    rerender(
      <AccountActiveSessionsCard
        {...baseProps}
        sessions={[]}
        hasLoadedSessions={true}
        isLoadingSessions={false}
        sessionsError={null}
      />
    );
    expect(screen.getByTestId('sessions-empty-indicator')).toBeInTheDocument();

    rerender(
      <AccountActiveSessionsCard
        {...baseProps}
        isOffline={false}
        isSessionsRpcUnavailable={true}
      />
    );
    expect(screen.getByTestId('sessions-rpc-unavailable-banner')).toBeInTheDocument();

    rerender(<AccountActiveSessionsCard {...baseProps} isOffline={true} />);
    expect(screen.getByTestId('sessions-offline-banner')).toBeInTheDocument();

    rerender(<AccountActiveSessionsCard {...baseProps} revokingSessionId="s-mob" />);
    expect(screen.getByText('Revoking...')).toBeInTheDocument();
  });
});
