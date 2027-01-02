import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Filter } from 'lucide-react';
import {
  BottomSheetDrawerShell,
  splitCsvTokens,
  toggleCsvToken,
} from './BottomSheetDrawerShell';

describe('BottomSheetDrawerShell & CSV token helpers', () => {
  it('splits and toggles CSV filter tokens accurately', () => {
    expect(splitCsvTokens('fiction, philosophy , poetry')).toEqual([
      'fiction',
      'philosophy',
      'poetry',
    ]);
    expect(toggleCsvToken('fiction,poetry', 'philosophy')).toBe(
      'fiction,poetry,philosophy'
    );
    expect(toggleCsvToken('fiction,poetry', 'fiction')).toBe('poetry');
    expect(toggleCsvToken('fiction,poetry', '')).toBe('');
  });

  it('renders nothing when closed and handles Escape, backdrop click, reset, and apply actions when open', () => {
    const onClose = vi.fn();
    const onResetAll = vi.fn();
    const onApply = vi.fn();

    const { rerender } = render(
      <BottomSheetDrawerShell
        isOpen={false}
        onClose={onClose}
        titleId="test-drawer-title"
        title="Advanced Filters"
        subtitle="Refine catalog"
        icon={<Filter className="w-4 h-4" />}
        dialogTestId="drawer-dialog"
        backdropTestId="drawer-backdrop"
        resetBtnTestId="drawer-reset"
        applyBtnTestId="drawer-apply"
        onResetAll={onResetAll}
        onApply={onApply}
      >
        <div>Body Content</div>
      </BottomSheetDrawerShell>
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(
      <BottomSheetDrawerShell
        isOpen={true}
        onClose={onClose}
        titleId="test-drawer-title"
        title="Advanced Filters"
        subtitle="Refine catalog"
        icon={<Filter className="w-4 h-4" />}
        dialogTestId="drawer-dialog"
        backdropTestId="drawer-backdrop"
        closeBtnTestId="drawer-close"
        resetBtnTestId="drawer-reset"
        applyBtnTestId="drawer-apply"
        activeCount={3}
        onResetAll={onResetAll}
        onApply={onApply}
      >
        <div>Body Content</div>
      </BottomSheetDrawerShell>
    );

    expect(
      screen.getByRole('dialog', { name: 'Advanced Filters' })
    ).toBeInTheDocument();
    expect(screen.getByText('Body Content')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('drawer-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId('drawer-reset'));
    expect(onResetAll).toHaveBeenCalledTimes(1);

    const applyBtn = screen.getByTestId('drawer-apply');
    expect(applyBtn).toHaveTextContent('Show Results (3)');
    fireEvent.click(applyBtn);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('portals into document.body at z-[10010], focuses the dialog container without highlighting Close, and traps Tab navigation', () => {
    vi.useFakeTimers();
    const trigger = document.createElement('button');
    trigger.textContent = 'Trigger Filters';
    document.body.appendChild(trigger);
    trigger.focus();

    const { container } = render(
      <BottomSheetDrawerShell
        isOpen={true}
        onClose={vi.fn()}
        titleId="trap-drawer-title"
        title="Filter Bookshelf"
        subtitle="Narrow shelf"
        icon={<Filter className="w-4 h-4" />}
        dialogTestId="trap-drawer-dialog"
        backdropTestId="trap-drawer-backdrop"
        closeBtnTestId="trap-drawer-close"
        resetBtnTestId="trap-drawer-reset"
        applyBtnTestId="trap-drawer-apply"
        onResetAll={vi.fn()}
        onApply={vi.fn()}
      >
        <div>Body Content</div>
      </BottomSheetDrawerShell>
    );

    const dialog = screen.getByTestId('trap-drawer-dialog');
    expect(dialog).toHaveClass('z-[10010]');
    expect(screen.getByRole('heading', { level: 2, name: 'Filter Bookshelf' })).toBeInTheDocument();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.body.contains(dialog)).toBe(true);

    act(() => {
      vi.runAllTimers();
    });

    // Moves focus into the dialog container itself instead of flashing the Close button
    expect(document.activeElement).toBe(dialog);

    const closeBtn = screen.getByTestId('trap-drawer-close');
    const applyBtn = screen.getByTestId('trap-drawer-apply');

    closeBtn.focus();
    fireEvent.keyDown(window, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(applyBtn);

    fireEvent.keyDown(window, { key: 'Tab', shiftKey: false });
    expect(document.activeElement).toBe(closeBtn);

    document.body.removeChild(trigger);
    vi.useRealTimers();
  });
});
