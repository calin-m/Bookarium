import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DiscoveryHubCoverImage } from './DiscoveryHubCoverImage';

describe('DiscoveryHubCoverImage', () => {
  it('renders lazy root-relative cover asset, degrades cleanly on error, and resets when bookId changes', () => {
    const { rerender } = render(<DiscoveryHubCoverImage bookId={84} title="Frankenstein" />);

    const img = screen.getByAltText('Frankenstein cover');
    expect(img).toHaveAttribute('src', '/covers/84.jpg');
    expect(img).toHaveAttribute('loading', 'lazy');

    fireEvent.error(img);
    expect(screen.queryByAltText('Frankenstein cover')).not.toBeInTheDocument();
    expect(screen.getByText('Frankenstein')).toBeInTheDocument();

    rerender(<DiscoveryHubCoverImage bookId={1342} title="Pride and Prejudice" />);
    const nextImg = screen.getByAltText('Pride and Prejudice cover');
    expect(nextImg).toHaveAttribute('src', '/covers/1342.jpg');
  });
});
