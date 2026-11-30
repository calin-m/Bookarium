/**
 * @module src/components/ui/AmbientSanctuaryGlow
 * @scope Shared decorative ambient corner-illumination primitive (`AmbientSanctuaryGlow`, `AmbientSanctuaryTone`, `AmbientSanctuaryScale`, `AMBIENT_GLOW_TONES`, `AMBIENT_GLOW_SCALES`) for standalone Bookarium focal cards and hero stages.
 * @invariant Render exclusively non-interactive (`aria-hidden="true"`, `pointer-events-none`) borderless radial `blur-3xl` glow layers derived from `AMBIENT_GLOW_TONES` and `AMBIENT_GLOW_SCALES`, clipped cleanly inside parent boundaries (`rounded-[inherit]`) without allocating timers, listeners, or runtime storage.
 * @rationale Consolidating diagonal corner glow washes into a single semantic component eliminates inline class duplication across hero and sanctuary containers while preserving flat, crisp surfaces for repeating grids and reader prose.
 * @adr ADR-033, ADR-080
 */

import React from 'react';
import { cn } from '@/lib/utils';

export type AmbientSanctuaryTone =
  | 'warm'
  | 'celebration'
  | 'calm'
  | 'alert'
  | 'neutral';

export type AmbientSanctuaryScale = 'hero' | 'card' | 'compact';

export const AMBIENT_GLOW_TONES: Record<
  AmbientSanctuaryTone,
  { topRight: string; bottomLeft: string }
> = {
  warm: {
    topRight: 'bg-primary/5',
    bottomLeft: 'bg-amber-500/5',
  },
  celebration: {
    topRight: 'bg-amber-500/[0.08]',
    bottomLeft: 'bg-emerald-500/[0.07]',
  },
  calm: {
    topRight: 'bg-sky-500/[0.05]',
    bottomLeft: 'bg-amber-500/[0.04]',
  },
  alert: {
    topRight: 'bg-destructive/[0.05]',
    bottomLeft: 'bg-amber-500/[0.05]',
  },
  neutral: {
    topRight: 'bg-muted/60',
    bottomLeft: 'bg-primary/[0.04]',
  },
};

export const AMBIENT_GLOW_SCALES: Record<AmbientSanctuaryScale, string> = {
  hero: 'w-80 h-80 sm:w-[28rem] sm:h-[28rem]',
  card: 'w-64 h-64',
  compact: 'w-32 h-32',
};

export interface AmbientSanctuaryGlowProps {
  tone?: AmbientSanctuaryTone;
  scale?: AmbientSanctuaryScale;
  className?: string;
  testId?: string;
}

export const AmbientSanctuaryGlow: React.FC<AmbientSanctuaryGlowProps> = ({
  tone = 'warm',
  scale = 'card',
  className,
  testId = 'ambient-sanctuary-glow',
}) => {
  const palette = AMBIENT_GLOW_TONES[tone];
  const sizeClass = AMBIENT_GLOW_SCALES[scale];

  return (
    <div
      aria-hidden="true"
      data-testid={testId}
      data-tone={tone}
      data-scale={scale}
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]',
        className
      )}
    >
      <div
        className={cn(
          'absolute top-0 right-0 rounded-full blur-3xl pointer-events-none',
          sizeClass,
          palette.topRight
        )}
      />
      <div
        className={cn(
          'absolute bottom-0 left-0 rounded-full blur-3xl pointer-events-none',
          sizeClass,
          palette.bottomLeft
        )}
      />
    </div>
  );
};
