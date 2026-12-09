'use client';

/**
 * @module src/components/account/AccountActiveSessionsCard
 * @scope Account Security active session viewer listing parsed device labels, masked client IPs (`formatSessionIpAddress`), timestamps, and per-session / global / other-device sign-out triggers.
 * @invariant Render parsed session fingerprints purely via `parseSessionDevice` and `formatSessionIpAddress` without exposing unmasked raw IP strings, disable mutation/refresh triggers when `isOffline` is true, and gate remote revocation actions through parent `ConfirmActionModal` callbacks (`onRequestRevokeSession`, `onRequestSignOutOthers`, `onRequestSignOutAll`).
 * @rationale Separating session presentation from remote RPC revocation orchestration keeps security audit state deterministic while preventing accidental single-click session invalidation.
 * @adr ADR-005, ADR-072, ADR-086
 */

import React from 'react';
import { Globe, LogOut, Monitor, RefreshCw, Smartphone, Tablet } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  formatSessionIpAddress,
  formatSessionTimestamp,
  parseSessionDevice,
  type ActiveUserSession,
  type SessionDeviceType,
} from '@/lib/session-device-parser';

function renderDeviceIcon(deviceType: SessionDeviceType) {
  switch (deviceType) {
    case 'mobile':
      return <Smartphone className="w-4 h-4 text-primary shrink-0" />;
    case 'tablet':
      return <Tablet className="w-4 h-4 text-primary shrink-0" />;
    case 'desktop':
      return <Monitor className="w-4 h-4 text-primary shrink-0" />;
    default:
      return <Globe className="w-4 h-4 text-muted-foreground shrink-0" />;
  }
}

export interface RevokeSessionRequest {
  session: ActiveUserSession;
  deviceLabel: string;
  maskedIp: string | null;
  lastActive: string;
}

export interface AccountActiveSessionsCardProps {
  userEmail?: string;
  sessions: ActiveUserSession[];
  isLoadingSessions: boolean;
  hasLoadedSessions: boolean;
  isSessionsRpcUnavailable: boolean;
  sessionsError: string | null;
  sessionsSuccess: string | null;
  revokingSessionId: string | null;
  isSigningOutScope: 'local' | 'others' | 'global' | null;
  isOffline: boolean;
  disableSignOutOthers: boolean;
  hasRevokeHandler: boolean;
  hasSignOutOtherDevicesHandler: boolean;
  hasSignOutAllDevicesHandler: boolean;
  onRefreshSessions?: () => Promise<void> | void;
  onRequestRevokeSession: (request: RevokeSessionRequest) => void;
  onRequestSignOutLocal: () => void;
  onRequestSignOutOthers: () => void;
  onRequestSignOutAll: () => void;
}

export const AccountActiveSessionsCard: React.FC<AccountActiveSessionsCardProps> = ({
  userEmail,
  sessions,
  isLoadingSessions,
  hasLoadedSessions,
  isSessionsRpcUnavailable,
  sessionsError,
  sessionsSuccess,
  revokingSessionId,
  isSigningOutScope,
  isOffline,
  disableSignOutOthers,
  hasRevokeHandler,
  hasSignOutOtherDevicesHandler,
  hasSignOutAllDevicesHandler,
  onRefreshSessions,
  onRequestRevokeSession,
  onRequestSignOutLocal,
  onRequestSignOutOthers,
  onRequestSignOutAll,
}) => {
  const parsedSessions = React.useMemo(() => {
    return sessions.map((session) => ({
      session,
      device: parseSessionDevice(session.userAgent),
      maskedIp: formatSessionIpAddress(session.ipAddress),
      lastActive: formatSessionTimestamp(
        session.refreshedAt ?? session.updatedAt ?? session.createdAt
      ),
      signedIn: formatSessionTimestamp(session.createdAt),
    }));
  }, [sessions]);

  const hasDuplicateDeviceFingerprint = React.useMemo(() => {
    if (parsedSessions.length < 2) return false;
    const seen = new Set<string>();
    for (const entry of parsedSessions) {
      const key = `${entry.device.label}::${entry.maskedIp ?? ''}`;
      if (seen.has(key)) return true;
      seen.add(key);
    }
    return false;
  }, [parsedSessions]);

  return (
    <div id="security-sessions-card" className="p-5 rounded-xl border border-border bg-muted/20 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-mono font-bold text-foreground uppercase tracking-wider">
          Active Device Sessions
        </p>
        <div className="flex items-center gap-2 min-w-0">
          {userEmail && (
            <span
              className="text-[11px] font-mono text-muted-foreground truncate max-w-[170px]"
              title={userEmail}
            >
              {userEmail}
            </span>
          )}
          {onRefreshSessions && (
            <button
              type="button"
              onClick={() => void onRefreshSessions()}
              disabled={isOffline || isLoadingSessions}
              aria-label="Refresh active device sessions"
              className="p-1.5 rounded-lg border border-border bg-background/80 text-muted-foreground hover:text-foreground disabled:opacity-50 cursor-pointer transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoadingSessions ? 'animate-spin motion-reduce:animate-none' : ''}`}
              />
            </button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground font-sans leading-relaxed">
        Sign out from this browser without ending your sessions elsewhere. Your synced bookshelves, bookmarks, and notes remain safely stored in your cloud account while local session data is cleared from this device.
      </p>

      {sessionsError && (
        <Alert variant="error" data-testid="sessions-error-banner" className="rounded-xl text-xs">
          {sessionsError}
        </Alert>
      )}

      {sessionsSuccess && (
        <Alert variant="success" data-testid="sessions-success-banner" className="rounded-xl text-xs">
          {sessionsSuccess}
        </Alert>
      )}

      {isOffline && (
        <Alert variant="info" data-testid="sessions-offline-banner" className="rounded-xl text-xs">
          You are offline. Viewing active devices and ending remote sessions requires an internet connection, though you can still sign out from this browser locally.
        </Alert>
      )}

      {!isOffline && isSessionsRpcUnavailable && (
        <Alert
          variant="info"
          data-testid="sessions-rpc-unavailable-banner"
          className="rounded-xl text-xs"
        >
          Per-device session listing is awaiting database RPC provisioning. You can still sign out other browsers or all devices below.
        </Alert>
      )}

      {!isOffline && !isSessionsRpcUnavailable && isLoadingSessions && sessions.length === 0 && (
        <div
          role="status"
          aria-label="Loading active device sessions"
          className="space-y-2.5"
          data-testid="sessions-loading-indicator"
        >
          <span className="sr-only">Loading active device sessions...</span>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-border bg-muted/20 p-3 flex items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                <Skeleton className="w-8 h-8 shrink-0" />
                <div className="space-y-1.5 flex-1 max-w-xs">
                  <Skeleton className="h-3.5 w-40" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
              <Skeleton className="h-7 w-20 shrink-0" />
            </div>
          ))}
        </div>
      )}

      {!isOffline &&
        !isSessionsRpcUnavailable &&
        hasLoadedSessions &&
        !isLoadingSessions &&
        sessions.length === 0 &&
        !sessionsError && (
          <p
            className="text-xs font-mono text-muted-foreground py-1"
            data-testid="sessions-empty-indicator"
          >
            No active remote device records found.
          </p>
        )}

      {!isOffline && !isSessionsRpcUnavailable && sessions.length > 0 && (
        <>
          <ul className="space-y-2" aria-label="Active device sessions">
            {parsedSessions.map(({ session, device, maskedIp, lastActive, signedIn }) => {
              const isRevokingThis = revokingSessionId === session.id;

              return (
                <li
                  key={session.id}
                  data-testid={`active-session-row-${session.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-border bg-background/70"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-1.5 rounded-lg bg-muted/70 border border-border mt-0.5 shrink-0">
                      {renderDeviceIcon(device.deviceType)}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-foreground truncate">
                          {device.label}
                        </span>
                        {session.isCurrent && (
                          <span
                            data-testid="current-session-badge"
                            className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
                          >
                            This device
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-muted-foreground">
                        {maskedIp && (
                          <span data-testid={`session-ip-${session.id}`}>IP: {maskedIp}</span>
                        )}
                        <span>Last active: {lastActive}</span>
                        <span>Signed in: {signedIn}</span>
                      </div>
                    </div>
                  </div>

                  {!session.isCurrent && hasRevokeHandler && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        onRequestRevokeSession({
                          session,
                          deviceLabel: device.label,
                          maskedIp,
                          lastActive,
                        })
                      }
                      disabled={
                        isOffline || isRevokingThis || Boolean(isSigningOutScope)
                      }
                      aria-label={`Revoke session on ${device.label}`}
                      className="shrink-0 font-mono text-[11px] text-muted-foreground hover:text-destructive hover:border-destructive/50 cursor-pointer"
                    >
                      {isRevokingThis ? 'Revoking...' : 'Revoke'}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          {hasDuplicateDeviceFingerprint && (
            <p
              className="text-[11px] text-muted-foreground font-sans leading-relaxed"
              data-testid="sessions-duplicate-hint"
            >
              Similar sessions with matching labels and IPs can come from separate browser profiles, incognito windows, different origins, or multiple devices sharing the same network. Check timestamps and the &quot;This device&quot; badge before revoking.
            </p>
          )}
        </>
      )}

      <div className="pt-1 space-y-2">
        <Button
          variant="outline"
          size="chip"
          onClick={onRequestSignOutLocal}
          disabled={Boolean(isSigningOutScope)}
          className="w-full justify-center text-muted-foreground hover:text-foreground font-mono text-xs cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>
            {isSigningOutScope === 'local' ? 'Signing out...' : 'Sign Out This Browser'}
          </span>
        </Button>

        {(hasSignOutOtherDevicesHandler || hasSignOutAllDevicesHandler) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {hasSignOutOtherDevicesHandler && (
              <Button
                variant="outline"
                size="chip"
                onClick={onRequestSignOutOthers}
                disabled={disableSignOutOthers}
                className="w-full justify-center text-muted-foreground hover:text-foreground font-mono text-xs cursor-pointer"
              >
                <span>
                  {isSigningOutScope === 'others'
                    ? 'Signing out others...'
                    : 'Sign Out Other Devices'}
                </span>
              </Button>
            )}

            {hasSignOutAllDevicesHandler && (
              <Button
                variant="outline"
                size="chip"
                onClick={onRequestSignOutAll}
                disabled={isOffline || Boolean(isSigningOutScope)}
                className="w-full justify-center border-destructive/40 text-destructive hover:bg-destructive/10 font-mono text-xs cursor-pointer"
              >
                <span>
                  {isSigningOutScope === 'global'
                    ? 'Signing out all devices...'
                    : 'Sign Out All Devices'}
                </span>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
