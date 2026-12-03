import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { OfflineToggleIconButton } from './OfflineToggleIconButton';

describe('OfflineToggleIconButton', () => {
  it('renders available, offline hover-swap, downloading, and unavailable states across variants', () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <OfflineToggleIconButton
        variant="bookmark-card"
        isOffline={false}
        isDownloading={false}
        isUnavailableOffline={false}
        onClick={onClick}
        ariaLabel="Save Pride for offline reading"
        title="Save for offline reading"
        dataTestId="offline-btn"
      />
    );

    const btn = screen.getByTestId('offline-btn');
    expect(btn).toHaveAttribute('aria-label', 'Save Pride for offline reading');
    expect(btn).toHaveAttribute('title', 'Save for offline reading');
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <OfflineToggleIconButton
        variant="bookmark-card"
        isOffline={true}
        isDownloading={false}
        isUnavailableOffline={false}
        onClick={onClick}
        ariaLabel="Remove offline copy of Pride"
        dataTestId="offline-btn"
      />
    );
    expect(screen.getByTestId('offline-btn')).toHaveClass(
      'border-emerald-500/40',
      'text-emerald-600',
      'hover:border-destructive/60',
      'hover:text-destructive'
    );

    rerender(
      <OfflineToggleIconButton
        variant="mobile-sheet"
        isOffline={false}
        isDownloading={true}
        isUnavailableOffline={false}
        ariaLabel="Downloading"
        dataTestId="offline-btn"
      />
    );
    expect(screen.getByTestId('offline-btn')).toBeDisabled();
    expect(screen.getByTestId('offline-btn')).toHaveClass('cursor-wait');

    rerender(
      <OfflineToggleIconButton
        variant="mobile-sheet"
        isOffline={false}
        isDownloading={false}
        isUnavailableOffline={true}
        ariaLabel="Unavailable offline"
        dataTestId="offline-btn"
      />
    );
    expect(screen.getByTestId('offline-btn')).toBeDisabled();
    expect(screen.getByTestId('offline-btn')).toHaveClass('cursor-not-allowed');
  });

  it('respects stopPropagation, hover handlers, omitted titles, and restricted modes', () => {
    const parentClick = vi.fn();
    const childClick = vi.fn();
    const onMouseEnter = vi.fn();
    const onMouseLeave = vi.fn();

    const { rerender } = render(
      <div onClick={parentClick}>
        <OfflineToggleIconButton
          variant="spine"
          isOffline={false}
          isDownloading={false}
          isUnavailableOffline={false}
          stopPropagation={true}
          onClick={childClick}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          ariaLabel="Download Emma for offline reading"
        />
      </div>
    );

    const spineBtn = screen.getByRole('button', { name: 'Download Emma for offline reading' });
    expect(spineBtn).not.toHaveAttribute('title');
    fireEvent.mouseEnter(spineBtn);
    expect(onMouseEnter).toHaveBeenCalledTimes(1);
    fireEvent.mouseLeave(spineBtn);
    expect(onMouseLeave).toHaveBeenCalledTimes(1);
    fireEvent.click(spineBtn);
    expect(childClick).toHaveBeenCalledTimes(1);
    expect(parentClick).not.toHaveBeenCalled();

    // Restricted visible disabled button
    rerender(
      <OfflineToggleIconButton
        variant="spine"
        isOffline={false}
        isDownloading={false}
        isUnavailableOffline={false}
        isRestricted={true}
        ariaLabel="Download Emma for offline reading"
        restrictedAriaLabel="Offline storage unavailable for Emma"
        restrictedTitle="Protected in UK"
      />
    );
    const restrictedBtn = screen.getByRole('button', {
      name: 'Offline storage unavailable for Emma',
    });
    expect(restrictedBtn).toBeDisabled();
    expect(restrictedBtn).toHaveAttribute('title', 'Protected in UK');

    // Restricted hidden button
    rerender(
      <OfflineToggleIconButton
        variant="bookmark-card"
        isOffline={false}
        isDownloading={false}
        isUnavailableOffline={false}
        isRestricted={true}
        hideWhenRestricted={true}
        ariaLabel="Hidden when restricted"
      />
    );
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
