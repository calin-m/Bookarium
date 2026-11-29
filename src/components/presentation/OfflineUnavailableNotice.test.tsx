import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OfflineUnavailableNotice } from './OfflineUnavailableNotice';

describe('OfflineUnavailableNotice', () => {
  it('renders compact banner with default title and copy', () => {
    render(
      <OfflineUnavailableNotice
        variant="compact"
        testId="mobile-offline-unavailable-notice"
      />
    );

    const banner = screen.getByTestId('mobile-offline-unavailable-notice');
    expect(banner).toHaveClass('p-3', 'rounded-xl', 'bg-amber-500/10');
    expect(banner).toHaveTextContent('Unavailable Offline');
    expect(banner).toHaveTextContent(
      /This volume has not been saved to your device/i
    );
  });

  it('renders dense hover-card banner variant cleanly', () => {
    render(
      <OfflineUnavailableNotice
        variant="dense"
        testId="spine-offline-unavailable-banner-1342"
      />
    );

    const banner = screen.getByTestId('spine-offline-unavailable-banner-1342');
    expect(banner).toHaveClass('p-2', 'rounded-lg', 'text-[10px]');
    expect(banner).toHaveTextContent('Unavailable Offline');
    expect(banner).toHaveTextContent(
      /Connect to the internet to read or download this volume\./i
    );
  });

  it('renders badge variant with cn()-merged className, title, ariaLabel, and custom label', () => {
    render(
      <OfflineUnavailableNotice
        variant="badge"
        label="Not Downloaded"
        title="Not downloaded for offline reading"
        ariaLabel="Not downloaded for offline reading"
        testId="badge-offline"
        className="px-1.5 rounded font-bold normal-case"
      />
    );

    const badge = screen.getByTestId('badge-offline');
    expect(badge).toHaveTextContent('Not Downloaded');
    expect(badge).toHaveAttribute('title', 'Not downloaded for offline reading');
    expect(badge).toHaveAttribute('aria-label', 'Not downloaded for offline reading');
    expect(badge).toHaveClass('px-1.5', 'rounded', 'font-bold', 'normal-case');
  });
});
