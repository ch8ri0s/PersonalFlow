import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { DuplicateWarningModal } from '../../../../src/renderer/src/components/DuplicateManagement/DuplicateWarningModal';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import type {
  DuplicateMatch,
  DuplicateCheckResult,
} from '../../../../src/types/contactModal';

// Helper to create mock matches
const createMockMatch = (
  overrides: Partial<DuplicateMatch> = {}
): DuplicateMatch => ({
  id: 'match-1',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john@example.com',
  phone: '555-1234',
  company: 'Acme Corp',
  matchType: 'similar',
  matchReasons: ['Same email'],
  confidence: 0.85,
  ...overrides,
});

// Helper to create mock duplicate result
const createMockDuplicateResult = (
  overrides: Partial<DuplicateCheckResult> = {}
): DuplicateCheckResult => ({
  isDuplicate: true,
  confidence: 0.85,
  matches: [createMockMatch()],
  suggestedAction: 'merge',
  ...overrides,
});

describe('DuplicateWarningModal', () => {
  const defaultProps = {
    open: true,
    duplicateResult: createMockDuplicateResult(),
    onSelectMatch: vi.fn(),
    onCreateAnyway: vi.fn(),
    onMergeWithExisting: vi.fn(),
    onCancel: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('should render when open is true and duplicateResult exists', () => {
      render(<DuplicateWarningModal {...defaultProps} />);

      expect(screen.getByTestId('duplicate-warning-modal')).toBeInTheDocument();
      expect(
        screen.getByText('Potential Duplicates Found')
      ).toBeInTheDocument();
    });

    it('should not render when open is false', () => {
      render(<DuplicateWarningModal {...defaultProps} open={false} />);

      expect(
        screen.queryByTestId('duplicate-warning-modal')
      ).not.toBeInTheDocument();
    });

    it('should not render when duplicateResult is null', () => {
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={null} />
      );

      expect(
        screen.queryByTestId('duplicate-warning-modal')
      ).not.toBeInTheDocument();
    });

    it('should not render when isDuplicate is false', () => {
      const result = createMockDuplicateResult({ isDuplicate: false });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(
        screen.queryByTestId('duplicate-warning-modal')
      ).not.toBeInTheDocument();
    });

    it('should display overall confidence percentage', () => {
      const result = createMockDuplicateResult({ confidence: 0.92 });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Overall confidence: 92%')).toBeInTheDocument();
    });

    it('should display warning message for single match', () => {
      render(<DuplicateWarningModal {...defaultProps} />);

      expect(
        screen.getByText(
          'We found an existing contact that appears to be the same person.'
        )
      ).toBeInTheDocument();
    });

    it('should display warning message for multiple matches', () => {
      const result = createMockDuplicateResult({
        matches: [
          createMockMatch({ id: '1' }),
          createMockMatch({ id: '2' }),
          createMockMatch({ id: '3' }),
        ],
      });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(
        screen.getByText(
          'We found 3 existing contacts that may be the same person.'
        )
      ).toBeInTheDocument();
    });

    it('should display merge recommendation when suggestedAction is merge', () => {
      const result = createMockDuplicateResult({ suggestedAction: 'merge' });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(
        screen.getByText(
          'We recommend merging with the existing contact to avoid duplicates.'
        )
      ).toBeInTheDocument();
    });

    it('should display review message when suggestedAction is not merge', () => {
      const result = createMockDuplicateResult({
        suggestedAction: 'create_new',
      });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(
        screen.getByText(
          'Please review the matches below and decide how to proceed.'
        )
      ).toBeInTheDocument();
    });
  });

  describe('match cards', () => {
    it('should render match cards for each duplicate', () => {
      const matches = [
        createMockMatch({ id: '1', firstName: 'John' }),
        createMockMatch({ id: '2', firstName: 'Jane' }),
      ];
      const result = createMockDuplicateResult({ matches });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(
        screen.getByTestId('duplicate-warning-match-1')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('duplicate-warning-match-2')
      ).toBeInTheDocument();
    });

    it('should display match full name', () => {
      const match = createMockMatch({ firstName: 'John', lastName: 'Smith' });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('John Smith')).toBeInTheDocument();
    });

    it('should display "Unnamed Contact" when name is empty', () => {
      const match = createMockMatch({ firstName: '', lastName: '' });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Unnamed Contact')).toBeInTheDocument();
    });

    it('should display match email when provided', () => {
      const match = createMockMatch({ email: 'test@example.com' });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('test@example.com')).toBeInTheDocument();
    });

    it('should display match phone when provided', () => {
      const match = createMockMatch({ phone: '555-9999' });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('555-9999')).toBeInTheDocument();
    });

    it('should display match company when provided', () => {
      const match = createMockMatch({ company: 'Tech Corp' });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Tech Corp')).toBeInTheDocument();
    });

    it('should display match reasons as badges', () => {
      const match = createMockMatch({
        matchReasons: ['Same email', 'Similar name'],
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Same email')).toBeInTheDocument();
      expect(screen.getByText('Similar name')).toBeInTheDocument();
    });

    it('should not display match reasons section when empty', () => {
      const match = createMockMatch({ matchReasons: [] });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      // Check that no reason badges are rendered
      expect(screen.queryByText('Same email')).not.toBeInTheDocument();
    });
  });

  describe('confidence indicator', () => {
    it('should display exact match label', () => {
      const match = createMockMatch({ matchType: 'exact', confidence: 0.95 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Exact (95%)')).toBeInTheDocument();
    });

    it('should display similar match label', () => {
      const match = createMockMatch({ matchType: 'similar', confidence: 0.75 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Similar (75%)')).toBeInTheDocument();
    });

    it('should display possible match label', () => {
      const match = createMockMatch({
        matchType: 'possible',
        confidence: 0.55,
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Possible (55%)')).toBeInTheDocument();
    });

    it('should apply red color for high confidence (>=90%)', () => {
      const match = createMockMatch({ matchType: 'exact', confidence: 0.95 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      const indicator = screen.getByText('Exact (95%)');
      expect(indicator.className).toContain('text-error-600');
      expect(indicator.className).toContain('bg-error-100');
    });

    it('should apply yellow color for medium confidence (70-89%)', () => {
      const match = createMockMatch({ matchType: 'similar', confidence: 0.75 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      const indicator = screen.getByText('Similar (75%)');
      expect(indicator.className).toContain('text-warning-600');
      expect(indicator.className).toContain('bg-warning-100');
    });

    it('should apply blue color for low confidence (<70%)', () => {
      const match = createMockMatch({
        matchType: 'possible',
        confidence: 0.55,
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      const indicator = screen.getByText('Possible (55%)');
      expect(indicator.className).toContain('text-info-600');
      expect(indicator.className).toContain('bg-info-100');
    });
  });

  describe('selection', () => {
    it('should call onSelectMatch when clicking a match card', () => {
      const onSelectMatch = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          onSelectMatch={onSelectMatch}
        />
      );

      fireEvent.click(screen.getByTestId('duplicate-warning-match-match-1'));

      expect(onSelectMatch).toHaveBeenCalledWith('match-1');
    });

    it('should call onSelectMatch when pressing Enter on a match card', () => {
      const onSelectMatch = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          onSelectMatch={onSelectMatch}
        />
      );

      fireEvent.keyDown(screen.getByTestId('duplicate-warning-match-match-1'), {
        key: 'Enter',
      });

      expect(onSelectMatch).toHaveBeenCalledWith('match-1');
    });

    it('should call onSelectMatch when pressing Space on a match card', () => {
      const onSelectMatch = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          onSelectMatch={onSelectMatch}
        />
      );

      fireEvent.keyDown(screen.getByTestId('duplicate-warning-match-match-1'), {
        key: ' ',
      });

      expect(onSelectMatch).toHaveBeenCalledWith('match-1');
    });

    it('should not call onSelectMatch for other key presses', () => {
      const onSelectMatch = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          onSelectMatch={onSelectMatch}
        />
      );

      fireEvent.keyDown(screen.getByTestId('duplicate-warning-match-match-1'), {
        key: 'Tab',
      });

      expect(onSelectMatch).not.toHaveBeenCalled();
    });

    it('should highlight selected match card', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId="match-1" />
      );

      const matchCard = screen.getByTestId('duplicate-warning-match-match-1');
      expect(matchCard.className).toContain('border-primary');
      expect(matchCard.className).toContain('ring-2');
    });

    it('should show check icon on selected match', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId="match-1" />
      );

      // The check icon should be visible when selected
      const matchCard = screen.getByTestId('duplicate-warning-match-match-1');
      expect(matchCard.querySelector('svg')).toBeInTheDocument();
    });

    it('should display selected match preview', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId="match-1" />
      );

      expect(screen.getByText('Selected: John Doe')).toBeInTheDocument();
      expect(
        screen.getByText(
          'Click "Merge with Existing" to combine these contacts.'
        )
      ).toBeInTheDocument();
    });

    it('should not display selected match preview when no match is selected', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId={undefined} />
      );

      expect(screen.queryByText(/Selected:/)).not.toBeInTheDocument();
    });
  });

  describe('actions', () => {
    it('should call onCancel when clicking Cancel button', () => {
      const onCancel = vi.fn();
      render(<DuplicateWarningModal {...defaultProps} onCancel={onCancel} />);

      fireEvent.click(screen.getByTestId('duplicate-warning-cancel'));

      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('should call onCancel when clicking close button', () => {
      const onCancel = vi.fn();
      render(<DuplicateWarningModal {...defaultProps} onCancel={onCancel} />);

      fireEvent.click(screen.getByTestId('duplicate-warning-close'));

      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    it('should call onCreateAnyway when clicking Create Anyway button', () => {
      const onCreateAnyway = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          onCreateAnyway={onCreateAnyway}
        />
      );

      fireEvent.click(screen.getByTestId('duplicate-warning-create-anyway'));

      expect(onCreateAnyway).toHaveBeenCalledTimes(1);
    });

    it('should call onMergeWithExisting when clicking Merge button with selection', () => {
      const onMergeWithExisting = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          selectedMatchId="match-1"
          onMergeWithExisting={onMergeWithExisting}
        />
      );

      fireEvent.click(screen.getByTestId('duplicate-warning-merge'));

      expect(onMergeWithExisting).toHaveBeenCalledWith('match-1');
    });

    it('should not call onMergeWithExisting when no match is selected', () => {
      const onMergeWithExisting = vi.fn();
      render(
        <DuplicateWarningModal
          {...defaultProps}
          selectedMatchId={undefined}
          onMergeWithExisting={onMergeWithExisting}
        />
      );

      fireEvent.click(screen.getByTestId('duplicate-warning-merge'));

      expect(onMergeWithExisting).not.toHaveBeenCalled();
    });

    it('should disable Merge button when no match is selected', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId={undefined} />
      );

      expect(screen.getByTestId('duplicate-warning-merge')).toBeDisabled();
    });

    it('should enable Merge button when a match is selected', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId="match-1" />
      );

      expect(screen.getByTestId('duplicate-warning-merge')).not.toBeDisabled();
    });
  });

  describe('loading state', () => {
    it('should disable all buttons when isMerging is true', () => {
      render(
        <DuplicateWarningModal
          {...defaultProps}
          isMerging={true}
          selectedMatchId="match-1"
        />
      );

      expect(screen.getByTestId('duplicate-warning-close')).toBeDisabled();
      expect(screen.getByTestId('duplicate-warning-cancel')).toBeDisabled();
      expect(
        screen.getByTestId('duplicate-warning-create-anyway')
      ).toBeDisabled();
      expect(screen.getByTestId('duplicate-warning-merge')).toBeDisabled();
    });

    it('should show loading spinner on Merge button when isMerging', () => {
      render(
        <DuplicateWarningModal
          {...defaultProps}
          isMerging={true}
          selectedMatchId="match-1"
        />
      );

      expect(screen.getByText('Merging...')).toBeInTheDocument();
    });

    it('should show normal button text when not merging', () => {
      render(
        <DuplicateWarningModal
          {...defaultProps}
          isMerging={false}
          selectedMatchId="match-1"
        />
      );

      expect(screen.getByText('Merge with Existing')).toBeInTheDocument();
      expect(screen.queryByText('Merging...')).not.toBeInTheDocument();
    });
  });

  describe('accessibility', () => {
    it('should have role="button" on match cards', () => {
      render(<DuplicateWarningModal {...defaultProps} />);

      const matchCard = screen.getByTestId('duplicate-warning-match-match-1');
      expect(matchCard).toHaveAttribute('role', 'button');
    });

    it('should have tabIndex on match cards', () => {
      render(<DuplicateWarningModal {...defaultProps} />);

      const matchCard = screen.getByTestId('duplicate-warning-match-match-1');
      expect(matchCard).toHaveAttribute('tabIndex', '0');
    });

    it('should have proper test IDs for all interactive elements', () => {
      render(
        <DuplicateWarningModal {...defaultProps} selectedMatchId="match-1" />
      );

      expect(screen.getByTestId('duplicate-warning-modal')).toBeInTheDocument();
      expect(screen.getByTestId('duplicate-warning-close')).toBeInTheDocument();
      expect(screen.getByTestId('duplicate-matches-list')).toBeInTheDocument();
      expect(
        screen.getByTestId('duplicate-warning-cancel')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('duplicate-warning-create-anyway')
      ).toBeInTheDocument();
      expect(screen.getByTestId('duplicate-warning-merge')).toBeInTheDocument();
    });
  });

  describe('edge cases', () => {
    it('should handle empty matches array', () => {
      const result = createMockDuplicateResult({
        matches: [],
        isDuplicate: true,
      });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      // Modal should still render but without match list
      expect(screen.getByTestId('duplicate-warning-modal')).toBeInTheDocument();
      expect(
        screen.queryByTestId('duplicate-matches-list')
      ).not.toBeInTheDocument();
    });

    it('should handle match without optional fields', () => {
      const match = createMockMatch({
        email: undefined,
        phone: undefined,
        company: undefined,
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      // Should render name but not email/phone/company
      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.queryByText('john@example.com')).not.toBeInTheDocument();
    });

    it('should handle confidence at exactly 90%', () => {
      const match = createMockMatch({ matchType: 'exact', confidence: 0.9 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      const indicator = screen.getByText('Exact (90%)');
      expect(indicator.className).toContain('text-error-600');
    });

    it('should handle confidence at exactly 70%', () => {
      const match = createMockMatch({ matchType: 'similar', confidence: 0.7 });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      const indicator = screen.getByText('Similar (70%)');
      expect(indicator.className).toContain('text-warning-600');
    });

    it('should handle unknown matchType gracefully', () => {
      const match = createMockMatch({
        matchType: 'custom' as any,
        confidence: 0.5,
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      // Should display the matchType as-is when unknown
      expect(screen.getByText('custom (50%)')).toBeInTheDocument();
    });

    it('should round confidence percentages correctly', () => {
      const match = createMockMatch({
        matchType: 'similar',
        confidence: 0.777,
      });
      const result = createMockDuplicateResult({ matches: [match] });
      render(
        <DuplicateWarningModal {...defaultProps} duplicateResult={result} />
      );

      expect(screen.getByText('Similar (78%)')).toBeInTheDocument();
    });
  });

  // Story 86.2: counted as a modal exactly while it renders
  describe('modal presence', () => {
    const modalCount = () => useUIStore.getState().modalCount;

    beforeEach(() => {
      useUIStore.setState({ modalCount: 0, layerCount: 0 });
    });

    it('counts while shown and releases on close and unmount', () => {
      const { rerender, unmount } = render(
        <DuplicateWarningModal {...defaultProps} />
      );
      expect(screen.getByTestId('duplicate-warning-modal')).toBeInTheDocument();
      expect(modalCount()).toBe(1);

      rerender(<DuplicateWarningModal {...defaultProps} open={false} />);
      expect(modalCount()).toBe(0);

      rerender(<DuplicateWarningModal {...defaultProps} />);
      expect(modalCount()).toBe(1);

      unmount();
      expect(modalCount()).toBe(0);
    });

    it('does not count while open but not a duplicate (nothing renders)', () => {
      render(
        <DuplicateWarningModal
          {...defaultProps}
          duplicateResult={createMockDuplicateResult({ isDuplicate: false })}
        />
      );

      expect(
        screen.queryByTestId('duplicate-warning-modal')
      ).not.toBeInTheDocument();
      expect(modalCount()).toBe(0);
    });
  });
});
