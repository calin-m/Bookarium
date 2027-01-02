import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import GlobalError from './global-error';

describe('GlobalError Component', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      const message = args.map(String).join(' ');
      if (
        message.includes('cannot be a child of') ||
        message.includes('hydration error') ||
        message.includes('[AppRouter:RootLayoutFault]')
      ) {
        return;
      }
      console.warn(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it('renders critical error message and reset button', () => {
    const resetMock = vi.fn();
    const testError = new Error('Root layout catastrophic failure');

    render(<GlobalError error={testError} reset={resetMock} />);

    expect(screen.getByRole('alert')).toHaveAttribute('id', 'main-content');
    expect(screen.getByRole('heading', { name: /critical library error/i })).toBeInTheDocument();
    expect(screen.getByText(/critical system fault at the root level/i)).toBeInTheDocument();
    expect(consoleErrorSpy).toHaveBeenCalledWith('[AppRouter:RootLayoutFault]', testError);

    const reloadButton = screen.getByRole('button', { name: /reload sanctuary/i });
    expect(reloadButton).toBeInTheDocument();
    expect(reloadButton).toHaveAttribute('type', 'button');

    fireEvent.click(reloadButton);
    expect(resetMock).toHaveBeenCalledTimes(1);
  });

  it('displays error digest when available', () => {
    const resetMock = vi.fn();
    const testError = Object.assign(new Error('Root error'), { digest: 'global-digest-99' });

    render(<GlobalError error={testError} reset={resetMock} />);

    expect(screen.getByText(/digest: global-digest-99/i)).toBeInTheDocument();
    expect(consoleErrorSpy).toHaveBeenCalledWith('[AppRouter:RootLayoutFault]', testError);
  });

  it('includes inline fallback styles and handles ChunkLoadError copy', () => {
    const chunkError = Object.assign(new Error('Loading chunk 77 failed'), {
      name: 'ChunkLoadError',
    });
    const { container } = render(<GlobalError error={chunkError} reset={vi.fn()} />);

    expect(screen.getByRole('heading', { name: /updated edition available/i })).toBeInTheDocument();
    expect(container.querySelector('[style]')).not.toBeNull();
  });
});

