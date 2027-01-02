import React from 'react';
import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { ThemeIcon } from './ThemeIcon';

describe('ThemeIcon', () => {
  it('renders Sun, Coffee, and Moon icons with contrast tones and optional aria-hidden', () => {
    const { container, rerender } = render(
      <ThemeIcon theme="light" tone="cycle" ariaHidden className="w-5 h-5" />
    );

    let svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveClass('w-5', 'h-5', 'text-amber-600', 'dark:text-amber-400', 'sepia:text-amber-400');

    rerender(<ThemeIcon theme="sepia" tone="surface" />);
    svg = container.querySelector('svg');
    expect(svg).toBeInTheDocument();
    expect(svg).toHaveClass('text-amber-700', 'dark:text-amber-500', 'sepia:text-amber-400');

    rerender(<ThemeIcon theme="sepia" tone="surface-light" />);
    svg = container.querySelector('svg');
    expect(svg).toHaveClass('text-amber-700');

    rerender(<ThemeIcon theme="dark" tone="cycle" />);
    svg = container.querySelector('svg');
    expect(svg).toHaveClass('text-indigo-600', 'dark:text-indigo-400', 'sepia:text-indigo-300');

    rerender(<ThemeIcon theme="sepia" tone="monochrome" />);
    svg = container.querySelector('svg');
    expect(svg).not.toHaveClass('text-amber-600', 'text-amber-700', 'text-indigo-600');
  });
});
