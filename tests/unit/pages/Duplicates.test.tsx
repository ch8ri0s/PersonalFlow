/**
 * Duplicates Page Tests
 *
 * Tests the main Duplicates page which serves as the DuplicateReviewPage (AC #1).
 * Verifies:
 * - Page renders with tabs (Duplicates / Merge History)
 * - Duplicate list is displayed sorted by confidence
 * - Group selection opens comparison view
 * - Dismiss flow works end-to-end
 * - Navigation between tabs works
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

// Mock logger first
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock merge notifications
vi.mock(
  '../../../src/renderer/src/components/DuplicateManagement/useMergeNotifications',
  () => ({
    useMergeNotifications: () => ({
      showMergeLoading: vi.fn(),
      showMergeSuccess: vi.fn(),
      showMergeError: vi.fn(),
      showDismissSuccess: vi.fn(),
      showDismissError: vi.fn(),
      showUndoSuccess: vi.fn(),
      showMergeInfo: vi.fn(),
      showMergeWarning: vi.fn(),
      dismissNotification: vi.fn(),
    }),
  })
);

import Duplicates from '../../../src/renderer/src/pages/Duplicates';
import type { DuplicateGroup } from '../../../src/contracts/dedup/duplicate-detection.contract';

const createMockGroup = (id: string, confidence: number): DuplicateGroup => ({
  id,
  entity_type: 'Contact',
  confidence_score: confidence,
  detection_method: 'hybrid',
  status: 'pending',
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
  member_count: 2,
  members: [
    {
      entity_id: `entity-${id}-1`,
      role: 'primary',
      added_at: '2026-01-15T10:00:00Z',
      entity: {
        id: `entity-${id}-1`,
        type: 'Contact',
        name: `Contact A ${id}`,
        properties: { first_name: 'John', last_name: 'Doe' },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        is_current: true,
      },
    },
    {
      entity_id: `entity-${id}-2`,
      role: 'duplicate',
      added_at: '2026-01-15T10:00:00Z',
      entity: {
        id: `entity-${id}-2`,
        type: 'Contact',
        name: `Contact B ${id}`,
        properties: { first_name: 'Jon', last_name: 'Doe' },
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        is_current: true,
      },
    },
  ],
});

describe('Duplicates Page', () => {
  let mockDuplicateApi: Record<string, ReturnType<typeof vi.fn>>;
  let mockMergeApi: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    mockDuplicateApi = {
      findAll: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            duplicate_groups: [],
            total_groups: 0,
            total_entities_affected: 0,
            detection_time_ms: 50,
          },
        }),
      findForEntity: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { has_duplicates: false, potential_duplicates: [] },
        }),
      getGroups: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { groups: [], total_count: 0, has_more: false },
        }),
      getGroup: vi.fn().mockResolvedValue({ success: true, data: null }),
      createBatch: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { batch_id: 'batch-1', group_count: 0 },
        }),
      getBatchQueue: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { groups: [], total_count: 0, current_index: 0 },
        }),
      markReviewed: vi.fn().mockResolvedValue({ success: true }),
      dismiss: vi.fn().mockResolvedValue({ success: true }),
    };

    mockMergeApi = {
      preview: vi.fn().mockResolvedValue({ success: true, data: {} }),
      execute: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { merge_history_id: 'mh-1' },
        }),
      validate: vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { is_valid: true, errors: [], warnings: [] },
        }),
      undo: vi
        .fn()
        .mockResolvedValue({ success: true, data: { restored_entities: [] } }),
      getHistory: vi
        .fn()
        .mockResolvedValue({ success: true, data: { items: [], total: 0 } }),
    };

    (window as any).kg = {
      duplicate: mockDuplicateApi,
      merge: mockMergeApi,
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
    delete (window as any).kg;
  });

  const renderPage = () =>
    render(
      <MemoryRouter initialEntries={['/duplicates']}>
        <Duplicates />
      </MemoryRouter>
    );

  describe('Page Rendering (AC #1)', () => {
    it('should render the page container', async () => {
      renderPage();
      expect(
        screen.getByTestId('duplicates-page-container')
      ).toBeInTheDocument();
    });

    it('should render duplicates tab', async () => {
      renderPage();
      const tabs = screen.getAllByRole('tab');
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      // First tab controls the duplicates panel
      expect(tabs[0]).toHaveAttribute('aria-controls', 'tabpanel-duplicates');
    });

    it('should render history tab', async () => {
      renderPage();
      const tabs = screen.getAllByRole('tab');
      expect(tabs.length).toBeGreaterThanOrEqual(2);
      // Second tab controls the history panel
      expect(tabs[1]).toHaveAttribute('aria-controls', 'tabpanel-history');
    });

    it('should show duplicates tab content by default', async () => {
      renderPage();
      const tabpanel = screen.getByRole('tabpanel');
      expect(tabpanel).toHaveAttribute('id', 'tabpanel-duplicates');
    });
  });

  describe('Duplicate List Display (AC #1)', () => {
    it('should load groups on mount', async () => {
      renderPage();
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });
    });

    it('should display groups when available', async () => {
      const groups = [createMockGroup('g1', 0.95), createMockGroup('g2', 0.82)];
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups, total_count: 2, has_more: false },
      });

      renderPage();
      await waitFor(() => {
        expect(screen.getByTestId('duplicate-card-g1')).toBeInTheDocument();
        expect(screen.getByTestId('duplicate-card-g2')).toBeInTheDocument();
      });
    });
  });

  describe('Tab Navigation', () => {
    it('should switch to history tab when clicked', async () => {
      renderPage();
      const tabs = screen.getAllByRole('tab');
      const historyTab = tabs[1]; // Second tab is history
      fireEvent.click(historyTab);
      await waitFor(() => {
        const tabpanel = screen.getByRole('tabpanel');
        expect(tabpanel).toHaveAttribute('id', 'tabpanel-history');
      });
    });
  });

  describe('Dismiss Flow (AC #4)', () => {
    it('should call dismiss IPC when dismiss action triggered', async () => {
      const groups = [createMockGroup('g1', 0.85)];
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: { groups, total_count: 1, has_more: false },
      });

      renderPage();

      // Wait for groups to load and click on a group
      await waitFor(() => {
        expect(screen.getByTestId('duplicate-card-g1')).toBeInTheDocument();
      });

      // Click group to open comparison
      fireEvent.click(screen.getByTestId('duplicate-card-g1'));

      // Now dismiss
      await waitFor(() => {
        const dismissButton = screen.getByTestId(
          'duplicates-comparison-dismiss-button'
        );
        fireEvent.click(dismissButton);
      });

      await waitFor(() => {
        expect(mockDuplicateApi.dismiss).toHaveBeenCalledWith('g1');
      });
    });
  });

  describe('Historical sweep cancel (PERF-02)', () => {
    it('offers a cancel button only while the sweep is running, and aborts it', async () => {
      let resolveSweep: ((value: unknown) => void) | undefined;
      mockDuplicateApi.runHistoricalSweep = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSweep = resolve;
          })
      );
      mockDuplicateApi.cancelScan = vi
        .fn()
        .mockResolvedValue({ success: true, data: { cancelled: true } });

      renderPage();

      expect(
        screen.queryByTestId('cancel-historical-sweep-button')
      ).not.toBeInTheDocument();

      fireEvent.click(screen.getByTestId('run-historical-sweep-button'));

      const cancelButton = await screen.findByTestId(
        'cancel-historical-sweep-button'
      );
      fireEvent.click(cancelButton);

      await waitFor(() => {
        expect(mockDuplicateApi.cancelScan).toHaveBeenCalledTimes(1);
      });

      resolveSweep?.({
        success: true,
        data: {
          scanned: 40,
          queued: 1,
          autoMerged: 0,
          skippedKeepSeparate: 0,
          truncatedCandidates: 0,
          cancelled: true,
        },
      });

      await waitFor(() => {
        expect(
          screen.queryByTestId('cancel-historical-sweep-button')
        ).not.toBeInTheDocument();
      });
    });
  });
});
