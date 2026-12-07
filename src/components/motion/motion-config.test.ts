import { describe, it, expect } from 'vitest';
import type { Variants } from 'framer-motion';
import {
  motionTokens,
  fadeInVariants,
  staggerContainerVariants,
  compactStaggerContainerVariants,
} from './motion-config';

describe('src/components/motion/motion-config', () => {
  it('defines spring physics, cubic-bezier easing arrays, and duration tokens', () => {
    expect(motionTokens.spring.snappy).toEqual({
      type: 'spring',
      stiffness: 400,
      damping: 30,
    });
    expect(motionTokens.spring.gentle.stiffness).toBe(200);
    expect(motionTokens.spring.bouncy.damping).toBe(15);
    expect(motionTokens.ease.smooth).toHaveLength(4);
    expect(motionTokens.ease.fade).toHaveLength(4);
    expect(motionTokens.duration.fast).toBeLessThan(motionTokens.duration.normal);
    expect(motionTokens.duration.normal).toBeLessThan(motionTokens.duration.slow);
  });

  it('defines fadeInVariants and staggerContainerVariants using motionTokens', () => {
    const typedFadeIn: Variants = fadeInVariants satisfies Variants;
    const typedStagger: Variants = staggerContainerVariants satisfies Variants;
    expect(typedFadeIn.hidden).toEqual({ opacity: 0, y: 12 });
    expect(typedStagger.hidden).toEqual({ opacity: 0 });
    expect(fadeInVariants.hidden).toEqual({ opacity: 0, y: 12 });
    expect(fadeInVariants.visible.opacity).toBe(1);
    expect(fadeInVariants.visible.y).toBe(0);
    expect(fadeInVariants.visible.transition.duration).toBe(motionTokens.duration.normal);
    expect(staggerContainerVariants.visible.transition.staggerChildren).toBe(0.06);
    expect(compactStaggerContainerVariants.visible.transition.staggerChildren).toBe(0.025);
    expect(compactStaggerContainerVariants.visible.transition.delayChildren).toBe(0.02);
  });
});

