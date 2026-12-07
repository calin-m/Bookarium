/**
 * @module src/components/ui/Select
 * @scope Accessible forwarded-ref native `<select>` UI primitive (`Select`) with optional decorative icon/chevron slots.
 * @invariant Return a bare `<select>` node with zero wrapper `<div>` elements whenever `leftIcon`, `rightChevron`, and `wrapperClassName` are omitted, forwarding `ref` and native HTML select attributes directly.
 * @rationale Avoiding unrequested wrapper elements preserves exact flex-item and inline layout geometry in tight toolbars while still allowing icon-adorned selects where explicitly requested.
 * @adr ADR-080
 */

import React from 'react';
import { cn } from '@/lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  /** Optional leading decorative icon rendered inside a relative wrapper. */
  leftIcon?: React.ReactNode;
  /** Optional trailing chevron element rendered inside a relative wrapper. */
  rightChevron?: React.ReactNode;
  /** Wrapper class applied when `leftIcon`, `rightChevron`, or `wrapperClassName` is provided. */
  wrapperClassName?: string;
}

/**
 * Forwarded-ref native `<select>` primitive. Renders a bare `<select>` with zero extra
 * wrapper elements when no `leftIcon`, `rightChevron`, or `wrapperClassName` is specified
 * so direct-flex-child layouts preserve identical sizing.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, leftIcon, rightChevron, wrapperClassName, children, ...props }, ref) => {
    const selectNode = (
      <select
        ref={ref}
        className={cn(
          'cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 disabled:cursor-not-allowed',
          className
        )}
        {...props}
      >
        {children}
      </select>
    );

    if (!leftIcon && !rightChevron && !wrapperClassName) {
      return selectNode;
    }

    return (
      <div className={cn('relative', wrapperClassName)}>
        {leftIcon}
        {selectNode}
        {rightChevron}
      </div>
    );
  }
);

Select.displayName = 'Select';
