import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import PublicRouteError from './error';

describe('PublicRouteError', () => {
  it('displays error message, optional digest, and triggers reset on retry', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reset = vi.fn();
    const error = Object.assign(new Error('Hub failure'), { digest: 'PUB-42' });

    render(<PublicRouteError error={error} reset={reset} />);

    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('A Disturbance in the Library')).toBeInTheDocument();
    expect(screen.getByText(/PUB-42/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: /Return to Catalog/i })).toHaveAttribute('href', '/');

    consoleSpy.mockRestore();
  });
});
