/**
 * MergeReviewPanel Tests (Story 52.6)
 *
 * Verifies the merge-review panel:
 * - Renders the per-field "why flagged" breakdown with both records'
 *   values and an icon+text agreement indicator (never color alone)
 * - Lets the user star-pick a primary value for multi-value fields
 *   (keyboard and mouse activation, `aria-pressed` toggling)
 * - Confirm runs the merge execute, then pins each starred value
 * - Dismiss writes keep_separate via `duplicateDirectClient.dismiss`
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MergeReviewPanel } from '../../../../src/renderer/src/components/DuplicateManagement/MergeReviewPanel';
import type { DuplicateGroup } from '../../../../src/contracts/dedup/duplicate-detection.contract';

// Mock the logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock IPC clients (production code imports these from ipc/clients)
const mockMergeApi = vi.hoisted(() => ({
  execute: vi.fn(),
}));
const mockDuplicateDirectApi = vi.hoisted(() => ({
  dismiss: vi.fn(),
  markReviewed: vi.fn(),
}));
const mockDuplicatePinApi = vi.hoisted(() => ({
  pinField: vi.fn(),
  unpinField: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  mergeDirectClient: mockMergeApi,
  duplicateDirectClient: mockDuplicateDirectApi,
  duplicatePinClient: mockDuplicatePinApi,
}));

const createMockEntity = (
  id: string,
  overrides: Record<string, unknown> = {}
) => ({
  id,
  type: 'Contact' as const,
  name: `Contact ${id}`,
  properties: {
    first_name: `First${id}`,
    last_name: 'Doe',
    ...overrides,
  },
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  is_current: true,
});

const leftEmail = {
  address: 'john@example.com',
  type: 'work',
  is_primary: true,
};
const rightEmail = { address: 'jon@work.com', type: 'work', is_primary: true };

const createMockGroup = (
  overrides: Partial<DuplicateGroup> = {}
): DuplicateGroup =>
  ({
    id: 'group-1',
    entity_type: 'Contact',
    confidence_score: 0.87,
    detection_method: 'hybrid',
    status: 'pending',
    created_at: '2026-01-15T10:00:00Z',
    updated_at: '2026-01-15T10:00:00Z',
    match_type: 'fuzzy',
    members: [
      {
        entity_id: 'entity-1',
        field_scores: { first_name: 0.8, company: 0.2 },
        entity: createMockEntity('entity-1', {
          first_name: 'John',
          company: 'Acme Corp',
          job_title: 'Engineer',
          emails: [leftEmail],
        }),
      },
      {
        entity_id: 'entity-2',
        field_scores: { first_name: 0.8, company: 0.2 },
        entity: createMockEntity('entity-2', {
          first_name: 'Jon',
          company: 'Widget Inc',
          job_title: '',
          emails: [rightEmail],
        }),
      },
    ],
    ...overrides,
  }) as DuplicateGroup;

describe('MergeReviewPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockMergeApi.execute.mockResolvedValue({
      success: true,
      data: {
        merged_entity: {},
        merge_history_id: 'merge-1',
        snapshot_ids: [],
        deleted_entity_ids: ['entity-2'],
        relationships_transferred: 0,
      },
    });
    mockDuplicateDirectApi.dismiss.mockResolvedValue({
      success: true,
      data: { groupId: 'group-1', dismissed: true },
    });
    mockDuplicateDirectApi.markReviewed.mockResolvedValue({
      success: true,
      data: { groupId: 'group-1', status: 'reviewed' },
    });
    mockDuplicatePinApi.pinField.mockResolvedValue({
      success: true,
      data: { entityId: 'entity-1', field: 'emails' },
    });
  });

  const renderPanel = (props = {}) => {
    const defaultProps = {
      group: createMockGroup(),
      onConfirmed: vi.fn(),
      onDismissed: vi.fn(),
    };
    const merged = { ...defaultProps, ...props };
    render(<MergeReviewPanel {...merged} />);
    return merged;
  };

  describe('Why-flagged breakdown (AC1/AC2)', () => {
    it('renders the panel with both records values for a differing field', () => {
      renderPanel();
      const row = screen.getByTestId('merge-review-field-company');
      expect(row).toHaveTextContent('Acme Corp');
      expect(row).toHaveTextContent('Widget Inc');
    });

    it('shows an icon+text "differs" indicator for a low-similarity field', () => {
      renderPanel();
      const row = screen.getByTestId('merge-review-field-company');
      expect(row).toHaveTextContent('Differs');
      // Icon presence — DiffBadge renders an svg icon for 'modified'
      expect(row.querySelector('svg')).toBeInTheDocument();
    });

    it('shows an icon+text "agrees" indicator for a same-value field', () => {
      renderPanel();
      const row = screen.getByTestId('merge-review-field-last_name');
      expect(row).toHaveTextContent('Agrees');
    });

    it('shows a "missing" indicator when one side has an empty value', () => {
      renderPanel();
      const row = screen.getByTestId('merge-review-field-job_title');
      expect(row).toHaveTextContent('Missing');
    });

    it('shows the group confidence and match type', () => {
      renderPanel();
      expect(screen.getByTestId('merge-review-summary')).toHaveTextContent(
        '87%'
      );
      expect(screen.getByTestId('merge-review-match-type')).toBeInTheDocument();
    });
  });

  describe('Star-pick (AC3)', () => {
    it('renders a star button with an accessible label for each multi-value item', () => {
      renderPanel();
      const buttons = screen.getAllByRole('button', {
        name: /Mark ".*" as primary/,
      });
      expect(buttons.length).toBeGreaterThanOrEqual(2);
    });

    it('toggles aria-pressed on click', () => {
      renderPanel();
      const star = screen.getByTestId(
        'merge-review-star-emails-left-john@example.com (work, primary)'
      );
      expect(star).toHaveAttribute('aria-pressed', 'false');
      fireEvent.click(star);
      expect(star).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(star);
      expect(star).toHaveAttribute('aria-pressed', 'false');
    });

    it('toggles via keyboard Enter/Space', () => {
      renderPanel();
      const star = screen.getByTestId(
        'merge-review-star-emails-right-jon@work.com (work, primary)'
      );
      expect(star).toHaveAttribute('aria-pressed', 'false');
      fireEvent.keyDown(star, { key: 'Enter' });
      expect(star).toHaveAttribute('aria-pressed', 'true');
      fireEvent.keyDown(star, { key: ' ' });
      expect(star).toHaveAttribute('aria-pressed', 'false');
    });

    it('star state is side-aware: starring one side does not mark an identical value on the other side (52.6 review)', () => {
      const sharedEmail = {
        address: 'same@example.com',
        type: 'work',
        is_primary: true,
      };
      renderPanel({
        group: createMockGroup({
          members: [
            {
              entity_id: 'entity-1',
              field_scores: {},
              entity: createMockEntity('entity-1', { emails: [sharedEmail] }),
            },
            {
              entity_id: 'entity-2',
              field_scores: {},
              entity: createMockEntity('entity-2', { emails: [sharedEmail] }),
            },
          ],
        } as Partial<DuplicateGroup>),
      });

      const leftStar = screen.getByTestId(
        'merge-review-star-emails-left-same@example.com (work, primary)'
      );
      const rightStar = screen.getByTestId(
        'merge-review-star-emails-right-same@example.com (work, primary)'
      );

      fireEvent.click(leftStar);

      expect(leftStar).toHaveAttribute('aria-pressed', 'true');
      // The identical value on the right must NOT show as starred.
      expect(rightStar).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('Confirm (AC4)', () => {
    it('executes the merge and pins each starred value', async () => {
      const onConfirmed = vi.fn();
      renderPanel({ onConfirmed });

      const star = screen.getByTestId(
        'merge-review-star-emails-left-john@example.com (work, primary)'
      );
      fireEvent.click(star);

      fireEvent.click(screen.getByTestId('merge-review-confirm-button'));

      await waitFor(() => {
        expect(mockMergeApi.execute).toHaveBeenCalledWith(
          expect.objectContaining({
            primaryEntityId: 'entity-1',
            duplicateEntityIds: ['entity-2'],
            // Star-pick drives the merge selection: the starred left value
            // makes the emails field resolve to the left entity (52.6 review).
            fieldSelections: expect.objectContaining({ emails: 'entity-1' }),
          })
        );
      });

      await waitFor(() => {
        // The pin is the whole array with the starred item promoted, not the
        // bare item (52.6 review — avoids corrupting the multi-value field).
        expect(mockDuplicatePinApi.pinField).toHaveBeenCalledWith({
          entityId: 'entity-1',
          field: 'emails',
          value: [leftEmail],
        });
      });

      await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
    });

    it('marks the merged group reviewed so its card leaves the pending list', async () => {
      const onConfirmed = vi.fn();
      renderPanel({ onConfirmed });

      fireEvent.click(screen.getByTestId('merge-review-confirm-button'));

      await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
      expect(mockDuplicateDirectApi.markReviewed).toHaveBeenCalledTimes(1);
      expect(mockDuplicateDirectApi.markReviewed).toHaveBeenCalledWith(
        'group-1',
        'merge'
      );
    });

    it('still confirms when marking the group reviewed fails (merge already done)', async () => {
      mockDuplicateDirectApi.markReviewed.mockResolvedValue({
        success: false,
        error: 'db locked',
      });
      const onConfirmed = vi.fn();
      renderPanel({ onConfirmed });

      fireEvent.click(screen.getByTestId('merge-review-confirm-button'));

      await waitFor(() => expect(onConfirmed).toHaveBeenCalledTimes(1));
      expect(mockDuplicateDirectApi.markReviewed).toHaveBeenCalledWith(
        'group-1',
        'merge'
      );
      expect(screen.queryByTestId('merge-review-error')).toBeNull();
    });

    it('does not mark the group reviewed when the merge fails', async () => {
      mockMergeApi.execute.mockResolvedValue({ success: false, error: 'boom' });
      renderPanel();

      fireEvent.click(screen.getByTestId('merge-review-confirm-button'));

      await waitFor(() => {
        expect(screen.getByTestId('merge-review-error')).toBeInTheDocument();
      });
      expect(mockDuplicateDirectApi.markReviewed).not.toHaveBeenCalled();
    });

    it('does not call onConfirmed when the merge fails', async () => {
      mockMergeApi.execute.mockResolvedValue({
        success: false,
        error: 'boom',
      });
      const onConfirmed = vi.fn();
      renderPanel({ onConfirmed });

      fireEvent.click(screen.getByTestId('merge-review-confirm-button'));

      await waitFor(() => {
        expect(screen.getByTestId('merge-review-error')).toBeInTheDocument();
      });
      expect(onConfirmed).not.toHaveBeenCalled();
    });
  });

  describe('Dismiss (AC5)', () => {
    it('calls dismiss and onDismissed', async () => {
      const onDismissed = vi.fn();
      renderPanel({ onDismissed });

      fireEvent.click(screen.getByTestId('merge-review-dismiss-button'));

      await waitFor(() => {
        expect(mockDuplicateDirectApi.dismiss).toHaveBeenCalledWith('group-1');
      });
      await waitFor(() => expect(onDismissed).toHaveBeenCalledTimes(1));
    });
  });
});
