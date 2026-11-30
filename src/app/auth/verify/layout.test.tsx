import { describe, it, expect } from 'vitest';
import AuthVerifyLayout, { metadata } from './layout';

describe('AuthVerifyLayout', () => {
  it('enforces noindex, nofollow robots metadata for email verification interstitials', () => {
    expect(metadata.title).toContain('Verify Authentication Link');
    expect(metadata.robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it('renders children transparently', () => {
    const child = 'verify-child';
    expect(AuthVerifyLayout({ children: child })).toBe(child);
  });
});
