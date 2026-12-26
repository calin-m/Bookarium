import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';
import {
  ConnectedAccountSecuritySection,
  type ConnectedAccountSecuritySectionHandle,
} from './ConnectedAccountSecuritySection';

const mockUser = {
  id: 'user-1',
  email: 'reader@example.com',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: {},
  aud: 'authenticated',
  created_at: '2025-01-01T00:00:00Z',
  identities: [{ provider: 'email', id: 'id-1', user_id: 'user-1', identity_id: 'iid-1', created_at: '', last_sign_in_at: '', updated_at: '' }],
} as unknown as User;

describe('ConnectedAccountSecuritySection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('wires AccountSecuritySection, exposes imperative refreshSessions handle, and bridges modal open state', async () => {
    const ref = React.createRef<ConnectedAccountSecuritySectionHandle>();
    const onModalOpenChange = vi.fn();
    const onRefreshingSessionsChange = vi.fn();

    const { rerender } = render(
      <ConnectedAccountSecuritySection
        ref={ref}
        user={mockUser}
        isRecoveryMode={false}
        onClearRecoveryParam={vi.fn()}
        activeTab="security"
        isOffline={true}
        isPreviewMode={true}
        onAfterSignOut={vi.fn()}
        onModalOpenChange={onModalOpenChange}
        onRefreshingSessionsChange={onRefreshingSessionsChange}
      />
    );

    expect(onModalOpenChange).toHaveBeenCalledWith(false);
    expect(ref.current).toBeTruthy();
    const initialHandle = ref.current;
    await ref.current?.refreshSessions();

    rerender(
      <ConnectedAccountSecuritySection
        ref={ref}
        user={mockUser}
        isRecoveryMode={false}
        onClearRecoveryParam={vi.fn()}
        activeTab="security"
        isOffline={true}
        isPreviewMode={true}
        onAfterSignOut={vi.fn()}
        onModalOpenChange={onModalOpenChange}
        onRefreshingSessionsChange={onRefreshingSessionsChange}
      />
    );
    expect(ref.current).toBe(initialHandle);

    const deleteBtn = screen.getByRole('button', { name: /Delete Account/i });
    fireEvent.click(deleteBtn);
    expect(onModalOpenChange).toHaveBeenLastCalledWith(true);
  });
});
