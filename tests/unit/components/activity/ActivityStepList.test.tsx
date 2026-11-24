import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ActivityStepList } from '../../../../src/renderer/src/components/activity/ActivityStepList';
import type { ActivityItem } from '../../../../src/renderer/src/hooks/activity/useActivityCenter';
import en from '../../../../src/renderer/src/i18n/locales/en.json';
import type { StageTimestamp } from '../../../../src/renderer/src/components/activity/ActivityStepList';

function makeActivity(overrides: Partial<ActivityItem> = {}): ActivityItem {
  return {
    id: 'act-1',
    workflowType: 'gmail_scan',
    status: 'running',
    title: 'Gmail Scan',
    currentStage: 'Extract',
    totalStages: 3,
    completedStages: 1,
    progressPercent: 33,
    itemsTotal: 1500,
    itemsProcessed: 500,
    startedAt: '2026-02-18T10:00:00Z',
    completedAt: null,
    estimatedRemainingSeconds: 120,
    errorMessage: null,
    errorCode: null,
    retryCount: 0,
    context: null,
    ...overrides,
  };
}

describe('ActivityStepList', () => {
  describe('Running state', () => {
    it('renders completed, running, and pending step icons', () => {
      render(
        <ActivityStepList
          activity={makeActivity({ completedStages: 1, totalStages: 3 })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(3);

      // Stage 1: completed
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Completed');
      // Stage 2: running
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Running');
      // Stage 3: pending
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Pending');
    });

    it('highlights the current running stage name', () => {
      render(
        <ActivityStepList
          activity={makeActivity({ completedStages: 1 })}
          stageTimestamps={[]}
        />
      );

      const extractSpan = screen.getByText('Extract');
      expect(extractSpan.className).toContain('text-info-600');
    });
  });

  describe('Completed state', () => {
    it('shows all steps as completed with check marks', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'completed',
            completedStages: 3,
            totalStages: 3,
          })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Completed');
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Completed');
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Completed');
    });

    it('shows all steps completed even when completedStages < totalStages', () => {
      // Bug regression: when activity.status is 'completed' but completedStages
      // hasn't caught up (e.g. final event only set status without incrementing),
      // ALL stages must still display as completed.
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'completed',
            completedStages: 1,
            totalStages: 3,
          })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(3);
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Completed');
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Completed');
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Completed');
    });

    it('displays stage durations when timestamps are available', () => {
      const timestamps: StageTimestamp[] = [
        { stageIndex: 0, completedAt: '2026-02-18T10:01:00Z' },
        { stageIndex: 1, completedAt: '2026-02-18T10:02:30Z' },
        { stageIndex: 2, completedAt: '2026-02-18T10:03:00Z' },
      ];

      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'completed',
            completedStages: 3,
            totalStages: 3,
            startedAt: '2026-02-18T10:00:00Z',
            completedAt: '2026-02-18T10:03:00Z',
          })}
          stageTimestamps={timestamps}
        />
      );

      // Stage 0: 10:00 → 10:01 = 1m
      expect(screen.getByText('1m')).toBeInTheDocument();
      // Stage 1: 10:01 → 10:02:30 = 1m 30s
      expect(screen.getByText('1m 30s')).toBeInTheDocument();
      // Stage 2: 10:02:30 → 10:03 = 30s
      expect(screen.getByText('30s')).toBeInTheDocument();
    });
  });

  describe('Failed state', () => {
    it('shows completed + failed + skipped steps', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'failed',
            completedStages: 1,
            totalStages: 3,
            errorMessage: 'Connection timeout',
          })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      // 3 stages + 1 error message li
      expect(items.length).toBeGreaterThanOrEqual(3);

      // Stage 1: completed
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Completed');
      // Stage 2: failed
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Failed');
      // Stage 3: skipped
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Skipped');

      // Error message displayed
      expect(screen.getByText('Connection timeout')).toBeInTheDocument();
    });

    // DW-280 — the consent copy replaces the backend English under the step.
    it('shows the translated consent copy for a consent code', () => {
      const backend = 'Consent for Gmail is missing or has been withdrawn';
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'failed',
            completedStages: 1,
            totalStages: 3,
            errorMessage: backend,
            errorCode: 'CONSENT_REQUIRED',
          })}
          stageTimestamps={[]}
        />
      );

      const copy = en.settings.integrations.consentInactiveMessage;
      expect(screen.getByText(copy)).toBeInTheDocument();
      expect(screen.getByLabelText(copy)).toBeInTheDocument();
      expect(screen.queryByText(backend)).toBeNull();
    });

    it('shows the consent copy even when the activity has no error message', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'failed',
            completedStages: 1,
            totalStages: 3,
            errorMessage: null,
            errorCode: 'CONSENT_UNAVAILABLE',
          })}
          stageTimestamps={[]}
        />
      );

      expect(
        screen.getByText(en.settings.integrations.consentUnavailableMessage)
      ).toBeInTheDocument();
    });

    it('shows no error line for a failure with neither code nor message', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'failed',
            completedStages: 1,
            totalStages: 3,
            errorMessage: null,
          })}
          stageTimestamps={[]}
        />
      );

      expect(screen.getAllByRole('listitem')).toHaveLength(3);
    });
  });

  describe('Cancelled state', () => {
    it('shows completed + cancelled + skipped steps', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            status: 'cancelled',
            completedStages: 2,
            totalStages: 3,
          })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      expect(items).toHaveLength(3);

      // Stage 1 & 2: completed
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Completed');
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Completed');
      // Stage 3: cancelled
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Cancelled');
    });
  });

  describe('Accessibility', () => {
    it('renders as ordered list (ol)', () => {
      const { container } = render(
        <ActivityStepList activity={makeActivity()} stageTimestamps={[]} />
      );

      expect(container.querySelector('ol')).toBeInTheDocument();
    });

    it('each step has descriptive aria-label with stage name and status', () => {
      render(
        <ActivityStepList
          activity={makeActivity({ completedStages: 0, totalStages: 3 })}
          stageTimestamps={[]}
        />
      );

      const items = screen.getAllByRole('listitem');
      expect(items[0]).toHaveAttribute('aria-label', 'Scanning - Running');
      expect(items[1]).toHaveAttribute('aria-label', 'Extract - Pending');
      expect(items[2]).toHaveAttribute('aria-label', 'Suggest - Pending');
    });
  });

  describe('Unknown workflow type', () => {
    it('uses generic "Stage N" names', () => {
      render(
        <ActivityStepList
          activity={makeActivity({
            workflowType: 'unknown_workflow',
            completedStages: 0,
            totalStages: 2,
          })}
          stageTimestamps={[]}
        />
      );

      expect(screen.getByText('Stage 1')).toBeInTheDocument();
      expect(screen.getByText('Stage 2')).toBeInTheDocument();
    });
  });
});
