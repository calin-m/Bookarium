import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { getReaderTheme } from '@/config/reader-themes';
import { ReaderSliderWithPresets } from './ReaderSliderWithPresets';

describe('ReaderSliderWithPresets', () => {
  it('renders labeled slider with ARIA bounds, displays value badge, and delegates range and preset changes', () => {
    const onChange = vi.fn();
    const activeTheme = getReaderTheme('light');

    render(
      <ReaderSliderWithPresets
        theme="light"
        activeTheme={activeTheme}
        label="Text Size"
        sliderId="text-size-range"
        valueLabel="18px"
        valueTestId="text-size-badge"
        min={14}
        max={28}
        step={1}
        value={18}
        ariaLabel="Text Size"
        presets={[16, 18, 22]}
        formatPresetLabel={(p) => `${p}px`}
        onChange={onChange}
      />
    );

    expect(screen.getByTestId('text-size-badge')).toHaveTextContent('18px');

    const slider = screen.getByRole('slider', { name: 'Text Size' });
    expect(slider).toHaveAttribute('id', 'text-size-range');
    expect(slider).toHaveAttribute('aria-valuemin', '14');
    expect(slider).toHaveAttribute('aria-valuemax', '28');
    expect(slider).toHaveAttribute('aria-valuenow', '18');

    fireEvent.change(slider, { target: { value: '24' } });
    expect(onChange).toHaveBeenCalledWith(24);

    const presetBtn = screen.getByRole('button', { name: '22px' });
    expect(presetBtn).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '18px' })).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(presetBtn);
    expect(onChange).toHaveBeenCalledWith(22);
  });

  it('supports label-free span heading and suppresses aria-pressed when emitAriaPressed is false', () => {
    const activeTheme = getReaderTheme('sepia');
    render(
      <ReaderSliderWithPresets
        theme="sepia"
        activeTheme={activeTheme}
        label="Line Spacing"
        valueLabel="1.6"
        min="1.3"
        max="2.2"
        step="0.1"
        value={1.6}
        ariaLabel="Line spacing slider"
        presets={[1.4, 1.6, 1.9]}
        emitAriaPressed={false}
        onChange={vi.fn()}
      />
    );

    expect(screen.getByText('Line Spacing').tagName).toBe('SPAN');
    expect(screen.getByRole('button', { name: '1.6' })).not.toHaveAttribute('aria-pressed');
  });
});
