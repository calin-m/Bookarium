import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ClearanceMetersCard,
  HorizontalMetricBarList,
  RankedPopularityBarList,
  SemanticDonutCard,
  StatsKpiCard,
  StatsScopeNotice,
} from './CompendiumChartPrimitives';

describe('CompendiumChartPrimitives', () => {
  it('renders KPI card and scope notice', () => {
    render(
      <>
        <StatsKpiCard label="Indexed Volumes" value="42" caption="Full catalog total" />
        <StatsScopeNotice testId="scope-notice" message="Weekly snapshot" />
      </>
    );
    expect(screen.getByText('Indexed Volumes')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();
    expect(screen.getByTestId('scope-notice')).toHaveTextContent('Weekly snapshot');
  });

  it('handles ranked popularity bar clicks and empty state', () => {
    const onSelectBar = vi.fn();
    const { rerender } = render(
      <RankedPopularityBarList
        bars={[{ id: 1342, title: 'Pride and Prejudice', downloadCount: 50000, percentOfMax: 100 }]}
        emptyMessage="No reads"
        barTestIdPrefix="pop"
        onSelectBar={onSelectBar}
      />
    );
    fireEvent.click(screen.getByTestId('pop-1342'));
    expect(onSelectBar).toHaveBeenCalledWith(expect.objectContaining({ id: 1342 }));

    rerender(
      <RankedPopularityBarList
        bars={[]}
        emptyMessage="No reads"
        barTestIdPrefix="pop"
        onSelectBar={onSelectBar}
      />
    );
    expect(screen.getByText('No reads')).toBeInTheDocument();
  });

  it('renders interactive and static horizontal metric bars', () => {
    const onClick = vi.fn();
    render(
      <HorizontalMetricBarList
        title="Shelves"
        items={[
          { label: 'Classics', count: 12, percentOfMax: 100, metaText: '500 reads' },
          { label: 'Static Shelf', count: 4, percentOfMax: 33 },
        ]}
        emptyMessage="Empty"
        barClassName="bg-primary"
        resolveItemAction={(item) =>
          item.label === 'Classics' ? { onClick, testId: 'shelf-classics' } : null
        }
      />
    );
    fireEvent.click(screen.getByTestId('shelf-classics'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Static Shelf')).toBeInTheDocument();
  });

  it('renders semantic donut card and clearance meters with accessible labels', () => {
    render(
      <>
        <SemanticDonutCard
          title="Formats"
          centerLabel="Works"
          centerValue="10"
          slices={[{ key: 'txt', label: 'Plain Text', count: 10, percent: 100 }]}
          testId="donut"
        />
        <ClearanceMetersCard
          title="Coverage"
          totalIndexedVolumes={10}
          catalogUsBadge="Catalog US: 10/10"
          testId="clearance"
          meters={[
            {
              rule: 'US_PUBLIC_DOMAIN',
              label: 'US',
              clearedCount: 8,
              restrictedCount: 2,
              totalCount: 10,
              percent: 80,
              restrictedPercent: 20,
            },
          ]}
        />
      </>
    );
    expect(screen.getByRole('img', { name: /Formats: Plain Text: 10/i })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /US: 8 cleared, 2 restricted/i })).toBeInTheDocument();
    expect(screen.getByText('Catalog US: 10/10')).toBeInTheDocument();
  });
});
