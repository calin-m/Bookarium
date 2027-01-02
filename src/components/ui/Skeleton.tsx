import React from 'react';
import { cn } from '@/lib/utils';

/**
 * @module src/components/ui/Skeleton
 * @scope Accessible, theme-aware placeholder loading primitive (`Skeleton`, `SkeletonProps`) respecting `prefers-reduced-motion`.
 * @invariant Render pure presentational markup (`aria-hidden="true"` by default) with zero store, hook, or feature imports, pairing Light/Sepia/Dark muted surfaces with `animate-pulse motion-reduce:animate-none`.
 * @rationale Centralizing skeleton pulse styling and reduced-motion suppression eliminates duplicated shimmer utility drift across workspace, sanctuary, and reader loading states.
 * @adr ADR-080
 */

export type SkeletonVariant = 'default' | 'circle' | 'pill';

export interface SkeletonProps extends React.HTMLAttributes<HTMLElement> {
  variant?: SkeletonVariant;
  as?: 'div' | 'span';
}

const VARIANT_CLASSES: Record<SkeletonVariant, string> = {
  default: 'rounded-lg',
  circle: 'rounded-full',
  pill: 'rounded-full',
};

export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'default',
  as = 'div',
  className,
  ...props
}) => {
  const Component = as;
  return (
    <Component
      aria-hidden="true"
      className={cn(
        'bg-muted/75 dark:bg-muted/50 sepia:bg-muted/50 animate-pulse motion-reduce:animate-none',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
};
