import React from 'react';
import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { GoogleBrandIcon } from './GoogleBrandIcon';

describe('GoogleBrandIcon', () => {
  it('renders an aria-hidden 4-path Google brand SVG and forwards custom className', () => {
    const { container } = render(<GoogleBrandIcon className="w-5 h-5 custom-google" />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg?.getAttribute('class')).toContain('custom-google');
    expect(svg?.querySelectorAll('path')).toHaveLength(4);
  });
});
