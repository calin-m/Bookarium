'use client';

import React from 'react';
import type { ReaderTheme } from '@/stores/useReaderStore';
import type { ReaderThemeConfig } from '@/config/reader-themes';
import { SegmentedControl } from '@/components/ui/SegmentedControl';

export interface ReaderSliderWithPresetsProps {
  theme: ReaderTheme;
  activeTheme: ReaderThemeConfig;
  label: string;
  sliderId?: string;
  labelIcon?: React.ReactNode;
  valueLabel: React.ReactNode;
  valueTestId?: string;
  min: number | string;
  max: number | string;
  step: number | string;
  value: number;
  ariaLabel: string;
  presets: readonly number[];
  formatPresetLabel?: (preset: number) => React.ReactNode;
  emitAriaPressed?: boolean;
  onChange: (value: number) => void;
}

/**
 * Reusable themed range slider paired with preset quick-select buttons for `ReaderControls`
 * (Page Brightness, Font Size, and Line Spacing).
 */
export const ReaderSliderWithPresets: React.FC<ReaderSliderWithPresetsProps> = ({
  theme,
  activeTheme,
  label,
  sliderId,
  labelIcon,
  valueLabel,
  valueTestId,
  min,
  max,
  step,
  value,
  ariaLabel,
  presets,
  formatPresetLabel,
  emitAriaPressed = true,
  onChange,
}) => {
  const minNum = typeof min === 'number' ? min : Number(min);
  const maxNum = typeof max === 'number' ? max : Number(max);

  return (
    <div>
      <div className="flex justify-between items-center mb-1.5">
        {sliderId ? (
          <label
            htmlFor={sliderId}
            className={`flex items-center gap-1 text-[10px] uppercase font-bold tracking-wider ${activeTheme.textMuted}`}
          >
            {labelIcon}
            {label}
          </label>
        ) : (
          <span className={`text-[10px] uppercase font-bold tracking-wider ${activeTheme.textMuted}`}>
            {label}
          </span>
        )}
        <span
          data-testid={valueTestId}
          className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${activeTheme.border} ${activeTheme.pill}`}
        >
          {valueLabel}
        </span>
      </div>
      <input
        id={sliderId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={ariaLabel}
        aria-valuemin={minNum}
        aria-valuemax={maxNum}
        aria-valuenow={value}
        className={`w-full cursor-pointer h-1.5 rounded-lg ${
          theme === 'sepia'
            ? 'accent-amber-500 bg-[#462e22]'
            : 'accent-primary-600 bg-stone-200 dark:bg-stone-700'
        }`}
      />
      <SegmentedControl<number>
        value={value}
        onChange={onChange}
        emitAriaPressed={emitAriaPressed}
        className="grid grid-cols-3 gap-1 mt-1.5"
        optionClassName="min-h-6 py-1 rounded text-[9px] font-mono border transition-colors"
        activeClassName={`${activeTheme.activePill} ${
          theme === 'sepia' ? 'border-[#f59e0b]' : 'border-primary-600'
        } font-bold`}
        inactiveClassName={`${activeTheme.pill} ${activeTheme.inactivePill}`}
        options={presets.map((preset) => ({
          value: preset,
          label: formatPresetLabel ? formatPresetLabel(preset) : preset,
        }))}
      />
    </div>
  );
};
