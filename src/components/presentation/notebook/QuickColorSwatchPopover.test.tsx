import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { QuickColorSwatchPopover } from './QuickColorSwatchPopover';

describe('QuickColorSwatchPopover', () => {
  it('toggles color picker popover and invokes onSelectColor when a swatch is chosen', async () => {
    const onSelectColor = vi.fn();

    render(
      <QuickColorSwatchPopover
        annotationId="ann-1"
        activeColor="yellow"
        savedColor="yellow"
        isEditing={false}
        onSelectColor={onSelectColor}
      />
    );

    const trigger = screen.getByTestId('color-badge-btn-ann-1');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveAttribute('aria-haspopup', 'true');

    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(trigger).toHaveAttribute('aria-controls', 'quick-color-popover-ann-1');
    const radiogroup = screen.getByRole('radiogroup', { name: 'Highlight color' });
    expect(radiogroup).toBeInTheDocument();
    expect(screen.getByTestId('quick-color-popover-ann-1')).toBe(radiogroup);
    const yellowRadio = screen.getByTestId('quick-color-btn-ann-1-yellow');
    expect(yellowRadio).toHaveAttribute('role', 'radio');
    expect(yellowRadio).toHaveAttribute('aria-checked', 'true');
    expect(yellowRadio).toHaveFocus();
    expect(screen.getByTestId('quick-color-btn-ann-1-indigo')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('quick-color-btn-ann-1-sky')).toBeInTheDocument();
    expect(screen.getByTestId('quick-color-btn-ann-1-lavender')).toBeInTheDocument();
    expect(screen.getByTestId('quick-color-btn-ann-1-indigo')).toBeInTheDocument();

    await act(async () => {
      fireEvent.keyDown(yellowRadio, { key: 'ArrowRight' });
    });
    expect(onSelectColor).toHaveBeenCalled();

    const swatches = Array.from(radiogroup.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    await act(async () => {
      fireEvent.keyDown(swatches[1], { key: 'ArrowDown' });
      fireEvent.keyDown(swatches[2], { key: 'ArrowLeft' });
      fireEvent.keyDown(swatches[1], { key: 'ArrowUp' });
      fireEvent.keyDown(swatches[0], { key: 'End' });
      fireEvent.keyDown(swatches[swatches.length - 1], { key: 'Home' });
      fireEvent.keyDown(swatches[0], { key: 'Tab' });
    });

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('quick-color-popover-ann-1')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    await act(async () => {
      fireEvent.click(screen.getByTestId('quick-color-btn-ann-1-indigo'));
    });
    expect(onSelectColor).toHaveBeenCalledWith('ann-1', 'indigo');
    expect(screen.queryByTestId('quick-color-popover-ann-1')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });
});
