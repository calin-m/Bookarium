import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { Skeleton } from './Skeleton';

describe('Skeleton component', () => {
  it('renders accessible aria-hidden placeholder with reduced-motion safeguard by default', () => {
    const { container } = render(<Skeleton className="h-5 w-32" data-testid="skel" />);
    const el = container.firstElementChild as HTMLElement;

    expect(el).toHaveAttribute('aria-hidden', 'true');
    expect(el).toHaveAttribute('data-testid', 'skel');
    expect(el).toHaveClass('rounded-lg', 'animate-pulse', 'motion-reduce:animate-none', 'h-5', 'w-32');
  });

  it('supports circular and pill variants alongside custom aria attributes', () => {
    const { rerender, container } = render(
      <Skeleton variant="circle" className="w-10 h-10" />
    );
    expect(container.firstElementChild).toHaveClass('rounded-full', 'w-10', 'h-10');

    rerender(<Skeleton variant="pill" as="span" aria-hidden={false} role="presentation" />);
    expect(container.firstElementChild?.tagName).toBe('SPAN');
    expect(container.firstElementChild).toHaveClass('rounded-full');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'false');
    expect(container.firstElementChild).toHaveAttribute('role', 'presentation');
  });
});
