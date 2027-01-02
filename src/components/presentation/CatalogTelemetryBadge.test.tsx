import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  CatalogTelemetryBadge,
  formatApiLatency,
} from './CatalogTelemetryBadge';

describe('CatalogTelemetryBadge', () => {
  it('formats API latency across millisecond and second thresholds', () => {
    expect(formatApiLatency(undefined)).toBe('...');
    expect(formatApiLatency(42)).toBe('42ms');
    expect(formatApiLatency(1250)).toBe('1.25s');
  });

  it('displays pending, fetching, numeric latency, cache, and offline states cleanly inside the compact popover', () => {
    const { rerender } = render(
      <CatalogTelemetryBadge
        page={2}
        activeFetching={true}
        latencyMs={42}
        catalogSource="supabase"
        isError={false}
      />
    );

    expect(screen.getByTestId('archive-fetching-badge')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Loading Page');
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Page 2');

    // Pending measurement state when numeric latency is not yet available
    rerender(
      <CatalogTelemetryBadge
        page={1}
        activeFetching={false}
        latencyMs={undefined}
        catalogSource="supabase"
        isError={false}
      />
    );

    const badge = screen.getByTestId('api-status-badge');
    expect(badge.tagName).toBe('BUTTON');
    expect(badge).not.toHaveAttribute('role', 'status');
    expect(screen.getByTestId('api-latency-loading')).toHaveTextContent('•••');
    expect(badge).toHaveAttribute('aria-label', 'Catalog status: Measuring response time');
    expect(screen.getByTestId('catalog-telemetry-popover')).not.toHaveTextContent(
      /Supabase PostgreSQL/i
    );

    // Live or cached Supabase latency
    rerender(
      <CatalogTelemetryBadge
        page={2}
        activeFetching={false}
        latencyMs={42}
        catalogSource="supabase"
        isError={false}
      />
    );

    expect(screen.getByTestId('api-latency-badge')).toHaveTextContent('42ms');
    expect(badge).toHaveAttribute('data-expanded', 'false');

    fireEvent.click(badge);
    expect(badge).toHaveAttribute('data-expanded', 'true');
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Bookarium DB');
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Online · 42ms');

    fireEvent.keyDown(badge, { key: 'Escape' });
    expect(badge).toHaveAttribute('data-expanded', 'false');

    // Mode-0 curated archive cache state
    rerender(
      <CatalogTelemetryBadge
        page={1}
        activeFetching={false}
        latencyMs={85}
        catalogSource="cache"
        isError={false}
      />
    );
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Archive Cache');
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Active · 85ms');
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Standby');

    // Offline / disconnected state
    rerender(
      <CatalogTelemetryBadge
        page={1}
        activeFetching={false}
        catalogSource="supabase"
        isError={true}
      />
    );
    expect(screen.getByTestId('catalog-telemetry-popover')).toHaveTextContent('Catalog Offline');
  });
});
