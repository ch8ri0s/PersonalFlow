/**
 * Tests for SuggestionsInbox component
 *
 * Tests filtering, bulk operations, and suggestion display.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { SuggestionsInbox } from '../../../../src/renderer/src/components/suggestions/SuggestionsInbox';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

// Mock useSuggestions hook
const mockFetchSuggestions = vi.fn();
const mockApproveSuggestion = vi.fn();
const mockDismissSuggestion = vi.fn();
const mockDeferSuggestion = vi.fn();
const mockBulkApprove = vi.fn();
const mockBulkDismiss = vi.fn();
const mockRefresh = vi.fn();

const createMockSuggestions = (count: number): Suggestion[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `suggestion-${i + 1}`,
    suggestionType: i % 2 === 0 ? 'contact' : 'company',
    payload:
      i % 2 === 0
        ? { first_name: `John${i}`, last_name: `Doe${i}` }
        : { company_name: `Company ${i}` },
    confidence: 0.8 - i * 0.1,
    status: 'pending',
    sourceContext: 'test_import',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));

vi.mock('../../../../src/renderer/src/hooks/ai/useSuggestions', () => ({
  useSuggestions: vi.fn(() => ({
    suggestions: [],
    counts: { pending: 0, approved: 0, dismissed: 0, deferred: 0, total: 0 },
    isLoading: false,
    error: null,
    fetchSuggestions: mockFetchSuggestions,
    approveSuggestion: mockApproveSuggestion,
    dismissSuggestion: mockDismissSuggestion,
    deferSuggestion: mockDeferSuggestion,
    bulkApprove: mockBulkApprove,
    bulkDismiss: mockBulkDismiss,
    refresh: mockRefresh,
  })),
}));

// Import after mock
import { useSuggestions } from '../../../../src/renderer/src/hooks/ai/useSuggestions';
const mockUseSuggestions = useSuggestions as ReturnType<typeof vi.fn>;

describe('SuggestionsInbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSuggestions.mockReturnValue({
      suggestions: [],
      counts: { pending: 0, approved: 0, dismissed: 0, deferred: 0, total: 0 },
      isLoading: false,
      error: null,
      fetchSuggestions: mockFetchSuggestions,
      approveSuggestion: mockApproveSuggestion,
      dismissSuggestion: mockDismissSuggestion,
      deferSuggestion: mockDeferSuggestion,
      bulkApprove: mockBulkApprove,
      bulkDismiss: mockBulkDismiss,
      refresh: mockRefresh,
    });
  });

  describe('rendering', () => {
    it('should render empty state when no suggestions', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('Suggestions Inbox')).toBeInTheDocument();
      expect(screen.getByText('No pending suggestions')).toBeInTheDocument();
    });

    it('should render suggestions list when suggestions exist', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: createMockSuggestions(3),
        counts: {
          pending: 3,
          approved: 0,
          dismissed: 0,
          deferred: 0,
          total: 3,
        },
        isLoading: false,
        error: null,
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });

      render(<SuggestionsInbox />);

      expect(screen.getByText('3 pending')).toBeInTheDocument();
      expect(screen.getByText('John0 Doe0')).toBeInTheDocument();
    });

    it('should show loading spinner when loading', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: [],
        counts: null,
        isLoading: true,
        error: null,
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });

      const { container } = render(<SuggestionsInbox />);

      // Should show spinner
      expect(container.querySelector('.animate-spin')).toBeInTheDocument();
    });

    it('should show error state when error occurs', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: [],
        counts: null,
        isLoading: false,
        error: 'Failed to fetch suggestions',
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });

      render(<SuggestionsInbox />);

      expect(
        screen.getByText('Failed to fetch suggestions')
      ).toBeInTheDocument();
      expect(screen.getByText('Try again')).toBeInTheDocument();
    });
  });

  describe('filtering', () => {
    it('should have status filter select', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('Pending')).toBeInTheDocument();
    });

    it('should have type filter select', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('All Types')).toBeInTheDocument();
    });

    it('should have confidence filter select', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('All Confidence')).toBeInTheDocument();
    });

    it('should have sort order select', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('Confidence')).toBeInTheDocument();
    });
  });

  describe('bulk operations', () => {
    beforeEach(() => {
      mockUseSuggestions.mockReturnValue({
        suggestions: createMockSuggestions(3),
        counts: {
          pending: 3,
          approved: 0,
          dismissed: 0,
          deferred: 0,
          total: 3,
        },
        isLoading: false,
        error: null,
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });
    });

    it('should show Select All button when suggestions exist', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('Select All')).toBeInTheDocument();
    });

    it('should toggle to Deselect All when all selected', async () => {
      render(<SuggestionsInbox />);

      const selectAllButton = screen.getByText('Select All');
      fireEvent.click(selectAllButton);

      await waitFor(() => {
        expect(screen.getByText('Deselect All')).toBeInTheDocument();
      });
    });

    it('should show selection count when items selected', async () => {
      render(<SuggestionsInbox />);

      const selectAllButton = screen.getByText('Select All');
      fireEvent.click(selectAllButton);

      await waitFor(() => {
        expect(screen.getByText('3 selected')).toBeInTheDocument();
      });
    });

    it('should show bulk action buttons when items selected', async () => {
      render(<SuggestionsInbox />);

      const selectAllButton = screen.getByText('Select All');
      fireEvent.click(selectAllButton);

      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });
    });

    it('should open confirmation dialog when Approve Selected clicked', async () => {
      render(<SuggestionsInbox />);

      // Select all
      fireEvent.click(screen.getByText('Select All'));

      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
      });

      // Click approve - should open confirmation dialog
      fireEvent.click(screen.getByText('Approve Selected'));

      // Verify confirmation dialog appears (title format: "Approve 3 Suggestions?")
      await waitFor(() => {
        expect(
          screen.getByText(/Approve \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });
    });

    it('should call bulkApprove after confirming in dialog', async () => {
      render(<SuggestionsInbox />);

      // Select all
      fireEvent.click(screen.getByText('Select All'));

      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
      });

      // Click approve to open dialog
      fireEvent.click(screen.getByText('Approve Selected'));

      // Wait for dialog (title format: "Approve 3 Suggestions?")
      await waitFor(() => {
        expect(
          screen.getByText(/Approve \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });

      // Click the confirm button in the dialog (text: "Yes, approve all")
      const confirmButton = screen.getByRole('button', {
        name: /Yes, approve all/i,
      });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockBulkApprove).toHaveBeenCalledWith([
          'suggestion-1',
          'suggestion-2',
          'suggestion-3',
        ]);
      });
    });

    it('should open confirmation dialog when Dismiss Selected clicked', async () => {
      render(<SuggestionsInbox />);

      // Select all
      fireEvent.click(screen.getByText('Select All'));

      await waitFor(() => {
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });

      // Click dismiss - should open confirmation dialog
      fireEvent.click(screen.getByText('Dismiss Selected'));

      // Verify confirmation dialog appears (title format: "Dismiss 3 Suggestions?")
      await waitFor(() => {
        expect(
          screen.getByText(/Dismiss \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });
    });

    it('should call bulkDismiss after confirming in dialog', async () => {
      render(<SuggestionsInbox />);

      // Select all
      fireEvent.click(screen.getByText('Select All'));

      await waitFor(() => {
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });

      // Click dismiss to open dialog
      fireEvent.click(screen.getByText('Dismiss Selected'));

      // Wait for dialog (title format: "Dismiss 3 Suggestions?")
      await waitFor(() => {
        expect(
          screen.getByText(/Dismiss \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });

      // Click the confirm button in the dialog (text: "Yes, dismiss all")
      const confirmButton = screen.getByRole('button', {
        name: /Yes, dismiss all/i,
      });
      fireEvent.click(confirmButton);

      await waitFor(() => {
        expect(mockBulkDismiss).toHaveBeenCalledWith([
          'suggestion-1',
          'suggestion-2',
          'suggestion-3',
        ]);
      });
    });
  });

  describe('individual actions', () => {
    beforeEach(() => {
      mockUseSuggestions.mockReturnValue({
        suggestions: createMockSuggestions(1),
        counts: {
          pending: 1,
          approved: 0,
          dismissed: 0,
          deferred: 0,
          total: 1,
        },
        isLoading: false,
        error: null,
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });
    });

    it('should call approveSuggestion when approve clicked', async () => {
      render(<SuggestionsInbox />);

      const approveButton = screen.getByRole('button', { name: /approve/i });
      fireEvent.click(approveButton);

      await waitFor(() => {
        expect(mockApproveSuggestion).toHaveBeenCalledWith('suggestion-1');
      });
    });

    it('should call dismissSuggestion when dismiss clicked', async () => {
      render(<SuggestionsInbox />);

      const dismissButton = screen.getByRole('button', { name: /dismiss/i });
      fireEvent.click(dismissButton);

      await waitFor(() => {
        expect(mockDismissSuggestion).toHaveBeenCalledWith('suggestion-1');
      });
    });
  });

  describe('refresh', () => {
    it('should call refresh when refresh button clicked', () => {
      render(<SuggestionsInbox />);

      const refreshButton = screen.getByText('Refresh');
      fireEvent.click(refreshButton);

      expect(mockRefresh).toHaveBeenCalled();
    });

    it('should disable refresh button while loading', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: [],
        counts: null,
        isLoading: true,
        error: null,
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });

      render(<SuggestionsInbox />);

      const refreshButton = screen.getByText('Refresh');
      expect(refreshButton).toBeDisabled();
    });
  });

  describe('empty states', () => {
    it('should show correct message for pending status', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('No pending suggestions')).toBeInTheDocument();
      expect(
        screen.getByText(
          'AI suggestions will appear here when you import data or extract entities.'
        )
      ).toBeInTheDocument();
    });
  });
});
