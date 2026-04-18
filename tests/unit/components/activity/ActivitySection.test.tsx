import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ActivitySection } from '../../../../src/renderer/src/components/activity/ActivitySection';
import type { ActivityItem } from '../../../../src/renderer/src/hooks/activity/useActivityCenter';

function makeActivity(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 'act-1',
    workflowType: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    currentStage: 'Scanning',
    totalStages: 3,
    completedStages: 1,
    progressPercent: 33,
    itemsTotal: 1500,
    itemsProcessed: 500,
    startedAt: '2026-02-18T10:00:00Z',
    completedAt: null,
    estimatedRemainingSeconds: 120,
    errorMessage: null,
    retryCount: 0,
    context: null,
    ...overrides,
  };
}

describe('ActivitySection', () => {
  const onCancel = vi.fn();
  const onNavigate = vi.fn();

  beforeEach(() => {
    onCancel.mockReset();
    onNavigate.mockReset();
  });

  it('renders nothing when activities array is empty', () => {
    const { container } = render(
      <ActivitySection
        activities={[]}
        activeCount={0}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    expect(container.innerHTML).toBe('');
  });

  it('renders section with aria-label', () => {
    render(
      <ActivitySection
        activities={[makeActivity()]}
        activeCount={1}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    const section = screen.getByRole('region', { name: 'Activity' });
    expect(section).toBeInTheDocument();
  });

  it('shows header with activity title', () => {
    render(
      <ActivitySection
        activities={[makeActivity()]}
        activeCount={1}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    expect(screen.getByText('Activity')).toBeInTheDocument();
  });

  it('shows active count badge when activeCount > 0', () => {
    render(
      <ActivitySection
        activities={[makeActivity(), makeActivity({ id: 'act-2' })]}
        activeCount={2}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    const badge = screen.getByText('2');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute('aria-label');
  });

  it('does not show active count badge when activeCount is 0', () => {
    render(
      <ActivitySection
        activities={[makeActivity({ status: 'completed' })]}
        activeCount={0}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    // The badge should not be present
    const badges = screen.queryAllByText(/^\d+$/);
    // There should be no standalone number badge
    expect(
      badges.filter((b) => b.classList.contains('bg-info-600'))
    ).toHaveLength(0);
  });

  it('renders up to 3 activity cards', () => {
    const activities = [
      makeActivity({ id: 'a1' }),
      makeActivity({ id: 'a2' }),
      makeActivity({ id: 'a3' }),
    ];

    render(
      <ActivitySection
        activities={activities}
        activeCount={3}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
  });

  it('shows "View all" link when more than 3 activities', () => {
    const activities = [
      makeActivity({ id: 'a1' }),
      makeActivity({ id: 'a2' }),
      makeActivity({ id: 'a3' }),
      makeActivity({ id: 'a4' }),
    ];

    render(
      <ActivitySection
        activities={activities}
        activeCount={4}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    expect(screen.getByText('View all activity')).toBeInTheDocument();
  });

  it('does not show "View all" link when 3 or fewer activities', () => {
    render(
      <ActivitySection
        activities={[makeActivity()]}
        activeCount={1}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    expect(screen.queryByText('View all activity')).not.toBeInTheDocument();
  });

  it('navigates to /activity when "View all" is clicked', () => {
    const activities = [
      makeActivity({ id: 'a1' }),
      makeActivity({ id: 'a2' }),
      makeActivity({ id: 'a3' }),
      makeActivity({ id: 'a4' }),
    ];

    render(
      <ActivitySection
        activities={activities}
        activeCount={4}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    fireEvent.click(screen.getByText('View all activity'));
    expect(onNavigate).toHaveBeenCalledWith('/activity');
  });

  it('has aria-live polite region for screen readers', () => {
    const { container } = render(
      <ActivitySection
        activities={[makeActivity()]}
        activeCount={1}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    const liveRegion = container.querySelector('[aria-live="polite"]');
    expect(liveRegion).toBeInTheDocument();
  });

  it('renders activity cards inside a ul element', () => {
    render(
      <ActivitySection
        activities={[makeActivity()]}
        activeCount={1}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  it('only shows first 3 activities even when more exist', () => {
    const activities = [
      makeActivity({ id: 'a1', title: 'Activity 1' }),
      makeActivity({ id: 'a2', title: 'Activity 2' }),
      makeActivity({ id: 'a3', title: 'Activity 3' }),
      makeActivity({ id: 'a4', title: 'Activity 4' }),
      makeActivity({ id: 'a5', title: 'Activity 5' }),
    ];

    render(
      <ActivitySection
        activities={activities}
        activeCount={5}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(screen.getByText('Activity 1')).toBeInTheDocument();
    expect(screen.getByText('Activity 2')).toBeInTheDocument();
    expect(screen.getByText('Activity 3')).toBeInTheDocument();
    expect(screen.queryByText('Activity 4')).not.toBeInTheDocument();
  });
});
