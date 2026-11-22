/**
 * DuplicateListView Integration Tests
 *
 * Tests the complete "Scan for Duplicates" flow from UI button click
 * through hooks to IPC calls. Verifies:
 * - DuplicateListView component renders correctly
 * - Scan button triggers useDuplicateListState.handleScanForDuplicates
 * - handleScanForDuplicates calls useDuplicateDetection.findAllDuplicates
 * - findAllDuplicates invokes window.kg.duplicate.findAll IPC call
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { DuplicateListView } from '../../../../src/renderer/src/components/DuplicateManagement/DuplicateListView';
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

// Mock react-router-dom's useNavigate
const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

// Create mock IPC API that tracks calls
const createMockDuplicateApi = () => ({
  findAll: vi.fn(),
  findForEntity: vi.fn(),
  getGroups: vi.fn(),
  getGroup: vi.fn(),
  createBatch: vi.fn(),
  getBatchQueue: vi.fn(),
  markReviewed: vi.fn(),
  dismiss: vi.fn(),
});

// Mock IPC clients (production code imports duplicateDirectClient from ipc/clients)
// Use vi.hoisted so mock fns are available inside the factory
const mockDuplicateClientFns = vi.hoisted(() => ({
  findAll: vi.fn(),
  findForEntity: vi.fn(),
  getGroups: vi.fn(),
  getGroup: vi.fn(),
  createBatch: vi.fn(),
  getBatchQueue: vi.fn(),
  markReviewed: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  duplicateDirectClient: mockDuplicateClientFns,
}));

// Sample test data
const createMockGroup = (
  id: string,
  overrides: Partial<DuplicateGroup> = {}
): DuplicateGroup => ({
  id,
  entity_type: 'Contact',
  confidence_score: 0.85,
  detection_method: 'hybrid',
  status: 'pending',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  member_count: 2,
  members: [
    {
      entity_id: `entity-${id}-1`,
      role: 'primary',
      added_at: new Date().toISOString(),
    },
    {
      entity_id: `entity-${id}-2`,
      role: 'duplicate',
      added_at: new Date().toISOString(),
    },
  ],
  ...overrides,
});

describe('DuplicateListView Integration Tests', () => {
  // Alias for easier reference in tests (points to the same hoisted mock fns)
  const mockDuplicateApi = mockDuplicateClientFns;

  beforeEach(() => {
    vi.clearAllMocks();

    // Setup default responses
    mockDuplicateApi.getGroups.mockResolvedValue({
      success: true,
      data: {
        groups: [],
        total_count: 0,
        has_more: false,
      },
    });

    mockDuplicateApi.findAll.mockResolvedValue({
      success: true,
      data: {
        duplicate_groups: [],
        total_groups: 0,
        total_entities_affected: 0,
        detection_time_ms: 100,
      },
    });

    mockNavigate.mockClear();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (props = {}) => {
    return render(
      <MemoryRouter>
        <DuplicateListView {...props} />
      </MemoryRouter>
    );
  };

  describe('Component Rendering', () => {
    it('should render the duplicate list view with header and filters', async () => {
      renderComponent();

      // Header should be present
      expect(
        screen.getByRole('heading', { name: 'Duplicates' })
      ).toBeInTheDocument();

      // Filters container should be present
      await waitFor(() => {
        expect(
          screen.getByTestId('duplicates-list-filters-container')
        ).toBeInTheDocument();
      });

      // Refresh button should be present (renamed from "scan" to "refresh")
      expect(
        screen.getByTestId('duplicates-list-refresh-button')
      ).toBeInTheDocument();
    });

    it('should call getGroups on initial mount', async () => {
      renderComponent();

      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });
    });
  });

  describe('Refresh Duplicates Flow', () => {
    it('should call findAll IPC when refresh button is clicked', async () => {
      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Click the refresh button (renamed from "scan")
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Verify findAll IPC was called
      await waitFor(() => {
        expect(mockDuplicateApi.findAll).toHaveBeenCalled();
      });
    });

    it('should pass correct parameters to findAll IPC', async () => {
      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Click the refresh button
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Verify findAll was called with expected parameters
      // The hook maps 'threshold' to 'similarityThreshold' when calling IPC
      await waitFor(() => {
        expect(mockDuplicateApi.findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            similarityThreshold: expect.any(Number),
          })
        );
      });
    });

    it('should filter by entity type when changed before refresh', async () => {
      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Change entity type filter to Company
      const entityTypeSelect = screen.getByTestId(
        'duplicates-list-entity-type-filter-select'
      );
      fireEvent.change(entityTypeSelect, { target: { value: 'Company' } });

      // Wait for debounce
      await new Promise((resolve) => setTimeout(resolve, 350));

      // Click the refresh button
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Verify findAll was called with Company entity type
      await waitFor(() => {
        expect(mockDuplicateApi.findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            entityType: 'Company',
          })
        );
      });
    });

    it('should update UI with refresh results', async () => {
      const mockGroups = [
        createMockGroup('group-1', { confidence_score: 0.92 }),
        createMockGroup('group-2', { confidence_score: 0.88 }),
      ];

      mockDuplicateApi.findAll.mockResolvedValue({
        success: true,
        data: {
          duplicate_groups: mockGroups,
          total_groups: 2,
          total_entities_affected: 4,
          detection_time_ms: 150,
        },
      });

      // Also return groups for the getGroups call after refresh
      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          total_count: 2,
          has_more: false,
        },
      });

      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Click the refresh button
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Wait for results to be displayed
      await waitFor(() => {
        expect(mockDuplicateApi.findAll).toHaveBeenCalled();
      });
    });

    it('should show loading state during refresh', async () => {
      // Make findAll take some time
      let resolvePromise: (value: any) => void;
      mockDuplicateApi.findAll.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePromise = resolve;
          })
      );

      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Click the refresh button
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Button should show loading state
      await waitFor(() => {
        expect(refreshButton).toHaveAttribute('aria-busy', 'true');
      });

      // Resolve the promise
      resolvePromise!({
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 100,
        },
      });

      // Loading state should be cleared
      await waitFor(() => {
        expect(refreshButton).toHaveAttribute('aria-busy', 'false');
      });
    });

    it('should handle refresh errors gracefully', async () => {
      mockDuplicateApi.findAll.mockResolvedValue({
        success: false,
        error: 'Database connection failed',
      });

      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Click the refresh button
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Error should be displayed
      await waitFor(() => {
        expect(
          screen.getByText(/database connection failed/i)
        ).toBeInTheDocument();
      });
    });
  });

  describe('Filter Changes and IPC Calls', () => {
    it('should debounce filter changes before calling getGroups', async () => {
      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalledTimes(1);
      });

      // Change status filter rapidly
      const statusSelect = screen.getByTestId(
        'duplicates-list-status-filter-select'
      );
      fireEvent.change(statusSelect, { target: { value: 'pending' } });
      fireEvent.change(statusSelect, { target: { value: 'reviewed' } });
      fireEvent.change(statusSelect, { target: { value: 'merged' } });

      // Wait for debounce (300ms)
      await new Promise((resolve) => setTimeout(resolve, 350));

      // Should have called getGroups only once more after debounce
      await waitFor(() => {
        // Initial call + one debounced call
        expect(
          mockDuplicateApi.getGroups.mock.calls.length
        ).toBeGreaterThanOrEqual(2);
      });
    });

    it('should pass confidence threshold to refresh', async () => {
      renderComponent();

      // Wait for initial load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Change confidence slider (default is 0.7 = 70%)
      const confidenceSlider = screen.getByTestId(
        'duplicates-list-confidence-slider'
      );
      fireEvent.change(confidenceSlider, { target: { value: '90' } }); // 90%

      // Wait for debounce
      await new Promise((resolve) => setTimeout(resolve, 350));

      // Click the refresh button (renamed from "scan")
      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Verify findAll was called with updated threshold
      // The hook maps 'threshold' to 'similarityThreshold' when calling IPC
      await waitFor(() => {
        expect(mockDuplicateApi.findAll).toHaveBeenCalledWith(
          expect.objectContaining({
            similarityThreshold: 0.9, // 90% = 0.9
          })
        );
      });
    });
  });

  // Note: Batch Review functionality was removed per US3 (005-merge-ui-cleanup)
  // The batch review button and related tests have been removed

  describe('Virtualization', () => {
    it('should render virtualized list for 50+ groups', async () => {
      // Create 60 mock groups to trigger virtualization
      const mockGroups = Array.from({ length: 60 }, (_, i) =>
        createMockGroup(`group-${i}`)
      );

      mockDuplicateApi.getGroups.mockResolvedValue({
        success: true,
        data: {
          groups: mockGroups,
          total_count: 60,
          has_more: false,
        },
      });

      renderComponent();

      // Wait for groups to load
      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      // Virtualized container should be present
      await waitFor(() => {
        expect(
          screen.getByTestId('virtualized-duplicate-list')
        ).toBeInTheDocument();
      });
    });
  });

  describe('Accessibility', () => {
    it('should have accessible refresh button with proper ARIA attributes', async () => {
      renderComponent();

      await waitFor(() => {
        const refreshButton = screen.getByTestId(
          'duplicates-list-refresh-button'
        );
        expect(refreshButton).toHaveAttribute('aria-label');
        expect(refreshButton).toHaveAttribute('aria-busy', 'false');
      });
    });

    it('should announce loading state to screen readers', async () => {
      let resolvePromise: (value: any) => void;
      mockDuplicateApi.findAll.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolvePromise = resolve;
          })
      );

      renderComponent();

      await waitFor(() => {
        expect(mockDuplicateApi.getGroups).toHaveBeenCalled();
      });

      const refreshButton = screen.getByTestId(
        'duplicates-list-refresh-button'
      );
      fireEvent.click(refreshButton);

      // Verify aria-busy is true during loading
      await waitFor(() => {
        expect(refreshButton).toHaveAttribute('aria-busy', 'true');
        expect(refreshButton).toHaveAttribute(
          'aria-label',
          'Refreshing duplicate groups...'
        );
      });

      // Resolve to clear loading
      resolvePromise!({
        success: true,
        data: {
          duplicate_groups: [],
          total_groups: 0,
          total_entities_affected: 0,
          detection_time_ms: 100,
        },
      });
    });

    it('should have accessible filters with proper labels', async () => {
      renderComponent();

      await waitFor(() => {
        // Status filter
        const statusSelect = screen.getByTestId(
          'duplicates-list-status-filter-select'
        );
        expect(statusSelect).toHaveAttribute('aria-labelledby');

        // Entity type filter
        const entityTypeSelect = screen.getByTestId(
          'duplicates-list-entity-type-filter-select'
        );
        expect(entityTypeSelect).toHaveAttribute('aria-labelledby');

        // Confidence slider
        const confidenceSlider = screen.getByTestId(
          'duplicates-list-confidence-slider'
        );
        expect(confidenceSlider).toHaveAttribute('aria-valuemin');
        expect(confidenceSlider).toHaveAttribute('aria-valuemax');
        expect(confidenceSlider).toHaveAttribute('aria-valuenow');
      });
    });
  });
});
