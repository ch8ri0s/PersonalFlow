import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivityCompletionSummary } from '../../../../src/renderer/src/components/activity/ActivityCompletionSummary';
import type { ActivityItem } from '../../../../src/renderer/src/hooks/activity/useActivityCenter';

function makeActivity(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 'act-1',
    workflowType: 'gmail_scan',
    status: 'completed',
    title: 'Gmail Scan',
    currentStage: null,
    totalStages: 3,
    completedStages: 3,
    progressPercent: 100,
    itemsTotal: 1500,
    itemsProcessed: 1500,
    startedAt: '2026-02-18T10:00:00Z',
    completedAt: '2026-02-18T10:02:34Z',
    estimatedRemainingSeconds: null,
    errorMessage: null,
    retryCount: 0,
    context: null,
    ...overrides,
  };
}

describe('ActivityCompletionSummary', () => {
  describe('Duration formatting', () => {
    it('shows duration in seconds when under 1 minute', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({
            startedAt: '2026-02-18T10:00:00Z',
            completedAt: '2026-02-18T10:00:45Z',
          })}
        />
      );

      expect(screen.getByText('Completed in 45s')).toBeInTheDocument();
    });

    it('shows duration in minutes when exact minutes', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({
            startedAt: '2026-02-18T10:00:00Z',
            completedAt: '2026-02-18T10:03:00Z',
          })}
        />
      );

      expect(screen.getByText('Completed in 3m')).toBeInTheDocument();
    });

    it('shows duration in minutes and seconds', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({
            startedAt: '2026-02-18T10:00:00Z',
            completedAt: '2026-02-18T10:02:34Z',
          })}
        />
      );

      expect(screen.getByText('Completed in 2m 34s')).toBeInTheDocument();
    });
  });

  describe('Items count', () => {
    it('shows items processed count', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({ itemsTotal: 1500, itemsProcessed: 1500 })}
        />
      );

      expect(screen.getByText('1500 items processed')).toBeInTheDocument();
    });

    it('does not show items when total is 0', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({ itemsTotal: 0, itemsProcessed: 0 })}
        />
      );

      expect(screen.queryByText(/items processed/)).not.toBeInTheDocument();
    });
  });

  describe('Result context', () => {
    it('shows suggestions count from context', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({ context: { suggestionsCreated: 47 } })}
        />
      );

      expect(screen.getByText('Created 47 suggestions')).toBeInTheDocument();
    });

    it('shows contacts count from context', () => {
      render(
        <ActivityCompletionSummary
          activity={makeActivity({
            workflowType: 'bulk_import',
            context: { contactsCreated: 123 },
          })}
        />
      );

      expect(screen.getByText('Created 123 contacts')).toBeInTheDocument();
    });
  });

  describe('Non-completed activities', () => {
    it('returns null for running activities', () => {
      const { container } = render(
        <ActivityCompletionSummary activity={makeActivity({ status: 'running' })} />
      );

      expect(container.innerHTML).toBe('');
    });
  });
});
