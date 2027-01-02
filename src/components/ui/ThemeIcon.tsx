'use client';

/**
 * @module src/components/ui/ThemeIcon
 * @scope Pure theme-mode icon primitive (`ThemeIcon`) mapping `'light'`, `'sepia'`, and `'dark'` to Day/Coffee/Moon Lucide icons with contrast-tuned tones (`'cycle'`, `'surface'`, `'surface-light'`, `'monochrome'`).
 * @invariant Render tone-specific contrast classes (omitting color accents in `'monochrome'` mode) and forward optional `ariaHidden` without owning or mutating theme store state.
 * @rationale Decoupling theme iconography and contrast rules prevents visual drift across navbar toggles, monochrome share pills, and reader appearance controls.
 * @adr ADR-055, ADR-080
 */

import React from 'react';
import { Sun, Coffee, Moon } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ThemeIconMode = 'light' | 'sepia' | 'dark';
export type ThemeIconTone = 'cycle' | 'surface' | 'surface-light' | 'monochrome';

export interface ThemeIconProps {
  theme: ThemeIconMode;
  className?: string;
  tone?: ThemeIconTone;
  ariaHidden?: boolean;
}

/**
 * Pure presentation icon for `light` (Day), `sepia` (Coffee), and `dark` (Moon) themes with
 * contrast-preserving tones across cycle buttons, option surfaces, and monochrome share pills.
 */
export const ThemeIcon: React.FC<ThemeIconProps> = ({
  theme,
  className = 'w-4 h-4',
  tone = 'cycle',
  ariaHidden,
}) => {
  const sepiaClass =
    tone === 'monochrome'
      ? ''
      : tone === 'surface'
        ? 'text-amber-700 dark:text-amber-500 sepia:text-amber-400'
        : tone === 'surface-light'
          ? 'text-amber-700'
          : 'text-amber-600 dark:text-amber-400 sepia:text-amber-400';

  if (theme === 'light') {
    return (
      <Sun
        className={cn(
          className,
          tone === 'monochrome' ? undefined : 'text-amber-600 dark:text-amber-400 sepia:text-amber-400'
        )}
        aria-hidden={ariaHidden}
      />
    );
  }
  if (theme === 'sepia') {
    return <Coffee className={cn(className, sepiaClass)} aria-hidden={ariaHidden} />;
  }
  return (
    <Moon
      className={cn(
        className,
        tone === 'monochrome' ? undefined : 'text-indigo-600 dark:text-indigo-400 sepia:text-indigo-300'
      )}
      aria-hidden={ariaHidden}
    />
  );
};
