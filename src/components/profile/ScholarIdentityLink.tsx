'use client';

import React from 'react';
import Link from 'next/link';
import { ROUTES } from '@/config/routes';
import { isPlaceholderUsername } from '@/lib/fellowship-cloud-sync';

export interface ScholarIdentityLinkProps {
  username?: string | null;
  isPublic?: boolean;
  children: React.ReactNode;
  openInNewTab?: boolean;
  className?: string;
  linkClassName?: string;
  title?: string;
  testId?: string;
  onClick?: (e: React.MouseEvent<HTMLAnchorElement>) => void;
}

/**
 * Renders a fellow scholar's name or handle as a link to `/u/[username]` strictly when
 * `isPublic === true` and `username` is a non-placeholder handle. Private fellows stay
 * non-interactive text so private sanctuaries remain discoverable by invite without dead links.
 */
export const ScholarIdentityLink: React.FC<ScholarIdentityLinkProps> = ({
  username,
  isPublic = false,
  children,
  openInNewTab = false,
  className = '',
  linkClassName = 'hover:underline underline-offset-2 decoration-primary/50 hover:text-primary transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary rounded-xs',
  title,
  testId,
  onClick,
}) => {
  const cleanHandle = username?.trim().replace(/^@/, '') || '';
  const canLinkToSanctuary = Boolean(
    isPublic === true && cleanHandle && !isPlaceholderUsername(cleanHandle)
  );

  if (canLinkToSanctuary) {
    return (
      <Link
        href={ROUTES.PUBLIC_PROFILE(cleanHandle)}
        prefetch={false}
        target={openInNewTab ? '_blank' : undefined}
        rel={openInNewTab ? 'noopener noreferrer' : undefined}
        data-testid={testId}
        title={title || `View @${cleanHandle}'s public scholar sanctuary`}
        onClick={onClick}
        className={`${className} ${linkClassName}`.trim()}
      >
        {children}
      </Link>
    );
  }

  return (
    <span data-testid={testId} title={title} className={className || undefined}>
      {children}
    </span>
  );
};
