import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { PublicProfileTelemetrySection } from './PublicProfileTelemetrySection';
import type { PublicReadingHabits } from './PublicProfileView';

const habits: PublicReadingHabits = {
  current_streak: 14,
  longest_streak: 30,
  active_days: 42,
  annual_goal: 20,
  completed_books_count: 10,
};

describe('PublicProfileTelemetrySection', () => {
  it('returns null when habits are missing or both privacy toggles are disabled', () => {
    const { container: c1 } = render(
      <PublicProfileTelemetrySection showStreak={true} showChallenge={true} habits={null} />
    );
    expect(c1.firstChild).toBeNull();

    const { container: c2 } = render(
      <PublicProfileTelemetrySection showStreak={false} showChallenge={false} habits={habits} />
    );
    expect(c2.firstChild).toBeNull();
  });

  it('renders reading consistency and annual reading challenge cards according to toggles', () => {
    render(
      <PublicProfileTelemetrySection showStreak={true} showChallenge={true} habits={habits} />
    );

    expect(screen.getByText('Reading Consistency')).toBeInTheDocument();
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();
    expect(screen.getByText('42')).toBeInTheDocument();

    expect(screen.getByText('Annual Reading Challenge')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
    expect(screen.getByText('10 / 20')).toBeInTheDocument();
  });
});
