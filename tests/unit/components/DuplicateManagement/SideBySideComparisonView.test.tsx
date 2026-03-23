/**
 * SideBySideComparisonView Tests
 *
 * Tests the side-by-side comparison view for duplicate pairs (AC #2, #3).
 * Verifies:
 * - Two contacts displayed side-by-side
 * - Differences highlighted visually
 * - Confidence score and match reason shown
 * - Field selection for merge preview
 * - Action buttons (Merge, Not a Duplicate, Skip)
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SideBySideComparisonView } from '../../../../src/renderer/src/components/DuplicateManagement/SideBySideComparisonView';
import type { DuplicateGroup } from '../../../../src/contracts/dedup/duplicate-detection.contract';

// Mock logger
vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

const createMockEntity = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  type: 'Contact' as const,
  name: `Contact ${id}`,
  properties: {
    first_name: `First${id}`,
    last_name: `Last${id}`,
    ...overrides,
  },
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
  is_current: true,
});

const createMockGroup = (overrides: Partial<DuplicateGroup> = {}): DuplicateGroup => ({
  id: 'group-1',
  entity_type: 'Contact',
  confidence_score: 0.92,
  detection_method: 'hybrid',
  status: 'pending',
  created_at: '2026-01-15T10:00:00Z',
  updated_at: '2026-01-15T10:00:00Z',
  member_count: 2,
  match_type: 'fuzzy',
  members: [
    {
      entity_id: 'entity-1',
      role: 'primary',
      added_at: '2026-01-15T10:00:00Z',
      entity: createMockEntity('1', {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      }),
    },
    {
      entity_id: 'entity-2',
      role: 'duplicate',
      added_at: '2026-01-15T10:00:00Z',
      entity: createMockEntity('2', {
        first_name: 'Jon',
        last_name: 'Doe',
        email: 'john@example.com',
      }),
    },
  ],
  ...overrides,
});

describe('SideBySideComparisonView', () => {
  const defaultProps = {
    group: createMockGroup(),
    onBack: vi.fn(),
    onDismiss: vi.fn(),
    onMerge: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderComponent = (props = {}) =>
    render(
      <MemoryRouter>
        <SideBySideComparisonView {...defaultProps} {...props} />
      </MemoryRouter>
    );

  describe('Rendering (AC #2)', () => {
    it('should render the comparison container', () => {
      renderComponent();
      expect(screen.getByTestId('duplicates-comparison-container')).toBeInTheDocument();
    });

    it('should show confidence score', () => {
      renderComponent();
      // 0.92 * 100 = 92%
      expect(screen.getByText(/92%/)).toBeInTheDocument();
    });

    it('should show back button when onBack provided', () => {
      renderComponent();
      const backButton = screen.getByTestId('duplicates-comparison-back-button');
      expect(backButton).toBeInTheDocument();
    });

    it('should call onBack when back button clicked', () => {
      const onBack = vi.fn();
      renderComponent({ onBack });
      fireEvent.click(screen.getByTestId('duplicates-comparison-back-button'));
      expect(onBack).toHaveBeenCalledTimes(1);
    });

    it('should display warning when group has fewer than 2 entities', () => {
      const group = createMockGroup({ members: [] });
      renderComponent({ group });
      expect(screen.queryByTestId('duplicates-comparison-container')).not.toBeInTheDocument();
    });
  });

  describe('Action Buttons (AC #2, #4)', () => {
    it('should render dismiss button', () => {
      renderComponent();
      const dismissButton = screen.getByTestId('duplicates-comparison-dismiss-button');
      expect(dismissButton).toBeInTheDocument();
    });

    it('should call onDismiss when dismiss button clicked', () => {
      const onDismiss = vi.fn();
      renderComponent({ onDismiss });
      fireEvent.click(screen.getByTestId('duplicates-comparison-dismiss-button'));
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it('should render merge button', () => {
      renderComponent();
      const mergeButton = screen.getByTestId('duplicates-comparison-merge-button');
      expect(mergeButton).toBeInTheDocument();
    });

    it('should disable merge button when isMerging is true', () => {
      renderComponent({ isMerging: true });
      const mergeButton = screen.getByTestId('duplicates-comparison-merge-button');
      expect(mergeButton).toBeDisabled();
    });
  });

  describe('Merge Preview (AC #3)', () => {
    it('should show merge preview when merge button clicked', async () => {
      renderComponent();
      fireEvent.click(screen.getByTestId('duplicates-comparison-merge-button'));
      await waitFor(() => {
        expect(screen.getByTestId('merge-preview-panel')).toBeInTheDocument();
      });
    });
  });
});
