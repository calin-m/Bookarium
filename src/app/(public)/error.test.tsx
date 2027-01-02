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

    const alertMain = screen.getByRole('alert');
    expect(alertMain).toBeInTheDocument();
    expect(alertMain.tagName).toBe('MAIN');
    expect(alertMain).toHaveAttribute('id', 'main-content');
    expect(screen.getByText('A Disturbance in the Library')).toBeInTheDocument();
    expect(screen.getByText(/PUB-42/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(reset).toHaveBeenCalledTimes(1);
    const catalogLink = screen.getByRole('link', { name: /Return to Catalog/i });
    expect(catalogLink).toHaveAttribute('href', '/');
    expect(catalogLink.querySelector('button')).toBeNull();

    const reloadMock = vi.fn();
    const chunkErr = Object.assign(new Error('Loading chunk 55 failed'), {
      name: 'ChunkLoadError',
    });
    window.sessionStorage.clear();
    render(<PublicRouteError error={chunkErr} reset={vi.fn()} onReloadPage={reloadMock} />);
    expect(screen.getByRole('heading', { name: /Updated Edition Available/i })).toBeInTheDocument();
    expect(reloadMock).toHaveBeenCalledTimes(1);
    window.sessionStorage.clear();

    consoleSpy.mockRestore();
  });
});
