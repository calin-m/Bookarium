/**
 * @module src/components/ui/Button
 * @scope Polymorphic accessible button primitive (`Button`) and shared `buttonVariants` helper supporting `ButtonVariant` and `ButtonSize` design tokens alongside loading state disablement.
 * @invariant Export `buttonVariants` for non-button links (`isLink: true` using `hover:*` rather than `enabled:hover:*`), use semantic `bg-destructive text-destructive-foreground` for destructive actions, lock native `<button>` clicks via `disabled={disabled || isLoading}` (`disabled:cursor-not-allowed` + `enabled:hover:*` without `disabled:pointer-events-none`), map disabled polymorphic non-button elements to `aria-disabled` + `tabIndex={-1}` + prevented `onClick` without emitting invalid HTML `disabled`, suppress loading spinner motion under `motion-reduce:animate-none`, forward refs safely, and render deterministic Tailwind styling via `cn`.
 * @rationale Keeping button variants, focus-visible rings, and loading locks in one isolated `src/components/ui/` primitive guarantees uniform WCAG focus styling across forms, links, modals, and toolbars without coupling UI atoms to stores or app routes.
 * @adr ADR-079, ADR-080, ADR-081
 */

import React from 'react';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'sepia';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon' | 'chip';

export interface ButtonVariantsOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  isLink?: boolean;
}

const BUTTON_BASE_STYLES =
  'inline-flex items-center justify-center font-medium transition-all focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100 select-none active:scale-95';

const BUTTON_SIZES: Record<ButtonSize, string> = {
  chip: 'px-3 py-1 text-xs font-sans font-medium rounded gap-1.5',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-lg',
  lg: 'h-12 px-6 text-base gap-2.5 rounded-lg',
  icon: 'h-9 w-9 p-0 rounded-lg',
};

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border border-primary bg-primary text-primary-foreground enabled:hover:opacity-90 shadow-xs',
  secondary: 'bg-secondary text-secondary-foreground enabled:hover:bg-secondary/80 border border-transparent',
  outline: 'border border-border bg-card enabled:hover:bg-muted enabled:hover:border-primary text-foreground shadow-2xs',
  ghost: 'bg-transparent enabled:hover:bg-muted text-muted-foreground enabled:hover:text-foreground border border-transparent',
  destructive: 'bg-destructive text-destructive-foreground enabled:hover:bg-destructive/90 border border-transparent',
  sepia: 'bg-[#332219] text-[#fef6eb] border border-[#462e22] enabled:hover:bg-[#402a1d]',
};

const LINK_BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border border-primary bg-primary text-primary-foreground hover:opacity-90 shadow-xs',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-transparent',
  outline: 'border border-border bg-card hover:bg-muted hover:border-primary text-foreground shadow-2xs',
  ghost: 'bg-transparent hover:bg-muted text-muted-foreground hover:text-foreground border border-transparent',
  destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/90 border border-transparent',
  sepia: 'bg-[#332219] text-[#fef6eb] border border-[#462e22] hover:bg-[#402a1d]',
};

export function buttonVariants({
  variant = 'primary',
  size = 'md',
  className,
  isLink = false,
}: ButtonVariantsOptions = {}): string {
  const variantClasses = isLink ? LINK_BUTTON_VARIANTS[variant] : BUTTON_VARIANTS[variant];
  return cn(BUTTON_BASE_STYLES, variantClasses, BUTTON_SIZES[size], className);
}

export type ButtonProps<C extends React.ElementType = 'button'> = {
  as?: C;
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  disabled?: boolean;
  className?: string;
  children?: React.ReactNode;
} & Omit<React.ComponentPropsWithoutRef<C>, 'as' | 'variant' | 'size' | 'isLoading' | 'disabled'>;

export const Button = React.forwardRef(
  <C extends React.ElementType = 'button'>(
    {
      as,
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      children,
      disabled,
      onClick,
      tabIndex,
      ...props
    }: ButtonProps<C>,
    ref: React.ForwardedRef<unknown>
  ) => {
    const Component = as || 'button';
    const isNativeButton = Component === 'button';
    const isDisabled = Boolean(disabled || isLoading);

    const handleClick = (e: React.MouseEvent<HTMLElement>) => {
      if (!isNativeButton && isDisabled) {
        e.preventDefault();
        return;
      }
      if (typeof onClick === 'function') {
        (onClick as (event: React.MouseEvent<HTMLElement>) => void)(e);
      }
    };

    return (
      <Component
        ref={ref as React.ComponentPropsWithRef<C>['ref']}
        disabled={isNativeButton ? isDisabled : undefined}
        aria-disabled={!isNativeButton && isDisabled ? true : undefined}
        tabIndex={!isNativeButton && isDisabled ? -1 : tabIndex}
        onClick={onClick || (!isNativeButton && isDisabled) ? handleClick : undefined}
        className={buttonVariants({ variant, size, className, isLink: !isNativeButton })}
        {...props}
      >
        {isLoading ? (
          <span className="inline-block w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin motion-reduce:animate-none mr-2" />
        ) : null}
        {children}
      </Component>
    );
  }
) as <C extends React.ElementType = 'button'>(
  props: ButtonProps<C> & { ref?: React.Ref<unknown> }
) => React.ReactElement;

