import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ScholarIdentityLink } from './ScholarIdentityLink';

describe('ScholarIdentityLink', () => {
  it('renders a clickable sanctuary link strictly when isPublic is true and username is valid', () => {
    render(
      <ScholarIdentityLink username="austen_scholar" isPublic={true} testId="scholar-link">
        Jane Austen (@austen_scholar)
      </ScholarIdentityLink>
    );

    const link = screen.getByTestId('scholar-link');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/u/austen_scholar');
    expect(link).not.toHaveAttribute('target');
    expect(link).toHaveTextContent('Jane Austen (@austen_scholar)');
  });

  it('adds target="_blank" and rel="noopener noreferrer" when openInNewTab is true', () => {
    render(
      <ScholarIdentityLink
        username="@bronte_fellow"
        isPublic={true}
        openInNewTab
        testId="reader-scholar-link"
      >
        Charlotte (@bronte_fellow)
      </ScholarIdentityLink>
    );

    const link = screen.getByTestId('reader-scholar-link');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('href', '/u/bronte_fellow');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('invokes custom onClick handlers when clicked on a public link', () => {
    const onClick = vi.fn();
    render(
      <ScholarIdentityLink
        username="shelley"
        isPublic={true}
        onClick={onClick}
        testId="click-scholar-link"
      >
        @shelley
      </ScholarIdentityLink>
    );

    fireEvent.click(screen.getByTestId('click-scholar-link'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders non-clickable span text when isPublic is false or omitted', () => {
    render(
      <ScholarIdentityLink username="private_scholar" isPublic={false} testId="private-span">
        Private Scholar (@private_scholar)
      </ScholarIdentityLink>
    );

    const el = screen.getByTestId('private-span');
    expect(el.tagName).toBe('SPAN');
    expect(el).not.toHaveAttribute('href');
    expect(el).toHaveTextContent('Private Scholar (@private_scholar)');
  });

  it('renders non-clickable span text when username is a placeholder even if isPublic is true', () => {
    render(
      <ScholarIdentityLink username="fellow_scholar" isPublic={true} testId="placeholder-span">
        Fellow Scholar
      </ScholarIdentityLink>
    );

    const el = screen.getByTestId('placeholder-span');
    expect(el.tagName).toBe('SPAN');
    expect(el).not.toHaveAttribute('href');
  });
});
