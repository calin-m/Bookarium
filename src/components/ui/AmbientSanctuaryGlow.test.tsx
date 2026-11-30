import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import {
  AmbientSanctuaryGlow,
  AMBIENT_GLOW_TONES,
  AMBIENT_GLOW_SCALES,
  type AmbientSanctuaryTone,
  type AmbientSanctuaryScale,
} from './AmbientSanctuaryGlow';

describe('AmbientSanctuaryGlow', () => {
  it('renders an aria-hidden pointer-events-none borderless container with warm/card defaults', () => {
    render(<AmbientSanctuaryGlow />);

    const container = screen.getByTestId('ambient-sanctuary-glow');
    expect(container).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveAttribute('data-tone', 'warm');
    expect(container).toHaveAttribute('data-scale', 'card');
    expect(container).toHaveClass(
      'pointer-events-none',
      'absolute',
      'inset-0',
      'overflow-hidden',
      'rounded-[inherit]'
    );

    const orbs = Array.from(container.children);
    expect(orbs).toHaveLength(2);
    expect(orbs[0]).toHaveClass('top-0', 'right-0', 'blur-3xl', 'pointer-events-none', 'w-64', 'h-64', 'bg-primary/5');
    expect(orbs[1]).toHaveClass('bottom-0', 'left-0', 'blur-3xl', 'pointer-events-none', 'w-64', 'h-64', 'bg-amber-500/5');
    expect(container.innerHTML).not.toContain('border-');
  });

  it.each(Object.keys(AMBIENT_GLOW_TONES) as AmbientSanctuaryTone[])(
    'applies the configured semantic corner glow classes for tone="%s"',
    (tone) => {
      render(<AmbientSanctuaryGlow tone={tone} testId={`glow-${tone}`} />);

      const container = screen.getByTestId(`glow-${tone}`);
      const orbs = Array.from(container.children);
      expect(container).toHaveAttribute('data-tone', tone);
      expect(orbs[0].className).toContain(AMBIENT_GLOW_TONES[tone].topRight);
      expect(orbs[1].className).toContain(AMBIENT_GLOW_TONES[tone].bottomLeft);
    }
  );

  it.each(Object.keys(AMBIENT_GLOW_SCALES) as AmbientSanctuaryScale[])(
    'applies the configured dimensions for scale="%s" and forwards className',
    (scale) => {
      render(
        <AmbientSanctuaryGlow
          scale={scale}
          className="opacity-75"
          testId={`glow-scale-${scale}`}
        />
      );

      const container = screen.getByTestId(`glow-scale-${scale}`);
      expect(container).toHaveAttribute('data-scale', scale);
      expect(container).toHaveClass('opacity-75');
      for (const orb of Array.from(container.children)) {
        for (const token of AMBIENT_GLOW_SCALES[scale].split(' ')) {
          expect(orb).toHaveClass(token);
        }
      }
    }
  );
});
