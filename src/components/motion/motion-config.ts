/**
 * @module src/components/motion/motion-config
 * @scope Shared Framer Motion timing curves, spring physics presets (`motionTokens`), and reusable reveal/stagger variants (`fadeInVariants`, `staggerContainerVariants`, `compactStaggerContainerVariants`).
 * @invariant Keep `motionTokens` deeply immutable via `as const` so `motionTokens.ease.smooth` and `motionTokens.ease.fade` infer 4-tuple `BezierDefinition` types across `framer-motion` transitions without widening to `number[]`, preserve `staggerContainerVariants` (`0.06s` cadence) untouched, and expose `compactStaggerContainerVariants` (`0.025s` cadence) for dense multi-card grids.
 * @rationale Centralizing physics tokens and `as const` easing tuples guarantees consistent editorial motion choreography across overlays and ribbons while preventing `motion-dom` type-widening build failures.
 * @adr ADR-047, ADR-080
 */

export const motionTokens = {
  spring: {
    snappy: { type: 'spring', stiffness: 400, damping: 30 },
    gentle: { type: 'spring', stiffness: 200, damping: 25 },
    bouncy: { type: 'spring', stiffness: 350, damping: 15 },
  },
  ease: {
    smooth: [0.16, 1, 0.3, 1],
    fade: [0.4, 0, 0.2, 1],
  },
  duration: {
    fast: 0.15,
    normal: 0.25,
    slow: 0.4,
  },
} as const;

export const fadeInVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: motionTokens.duration.normal,
      ease: motionTokens.ease.smooth,
    },
  },
};

export const staggerContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.06,
      delayChildren: 0.05,
    },
  },
};

export const compactStaggerContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.025,
      delayChildren: 0.02,
    },
  },
} as const;

