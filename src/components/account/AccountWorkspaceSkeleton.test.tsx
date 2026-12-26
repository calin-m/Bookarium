import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AccountWorkspaceSkeleton } from './AccountWorkspaceSkeleton';

describe('AccountWorkspaceSkeleton', () => {
  it('renders body skeleton without chrome by default', () => {
    const { container } = render(<AccountWorkspaceSkeleton testId="account-dashboard-skeleton" />);
    expect(screen.getByTestId('account-dashboard-skeleton')).toBeInTheDocument();
    expect(container.querySelector('main')).toBeNull();
  });

  it('wraps skeleton inside outer page chrome when includeChrome is true', () => {
    const { container } = render(
      <AccountWorkspaceSkeleton includeChrome testId="account-suspense-skeleton" />
    );
    expect(screen.getByTestId('account-suspense-skeleton')).toBeInTheDocument();
    expect(container.querySelector('main')).not.toBeNull();
  });
});
