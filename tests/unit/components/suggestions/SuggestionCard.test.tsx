/**
 * Tests for SuggestionCard component
 *
 * Tests rendering, actions, and accessibility.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SuggestionCard } from '../../../../src/renderer/src/components/suggestions/SuggestionCard';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

// Mock suggestion data
const createMockSuggestion = (
  overrides: Partial<Suggestion> = {}
): Suggestion => ({
  id: 'suggestion-1',
  suggestionType: 'contact',
  payload: {
    first_name: 'John',
    last_name: 'Doe',
    job_title: 'Software Engineer',
  },
  confidence: 0.85,
  status: 'pending',
  sourceContext: 'gmail_import',
  createdAt: '2026-02-08T10:00:00Z',
  updatedAt: '2026-02-08T10:00:00Z',
  ...overrides,
});

describe('SuggestionCard', () => {
  const mockOnApprove = vi.fn();
  const mockOnDismiss = vi.fn();
  const mockOnDefer = vi.fn();
  const mockOnSelect = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('rendering', () => {
    it('should render contact suggestion correctly', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
      expect(screen.getByText('suggestions.source: gmail_import')).toBeInTheDocument();
      expect(screen.getByText('Contact')).toBeInTheDocument();
    });

    it('should render company suggestion correctly', () => {
      const suggestion = createMockSuggestion({
        suggestionType: 'company',
        payload: {
          company_name: 'Acme Inc',
          industry: 'Technology',
        },
      });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('Acme Inc')).toBeInTheDocument();
      expect(screen.getByText('Technology')).toBeInTheDocument();
      expect(screen.getByText('Company')).toBeInTheDocument();
    });

    it('should render email suggestion correctly', () => {
      const suggestion = createMockSuggestion({
        suggestionType: 'email',
        payload: {
          address: 'john@example.com',
          type: 'work',
        },
      });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('john@example.com')).toBeInTheDocument();
      expect(screen.getByText('Email')).toBeInTheDocument();
    });

    it('should render phone suggestion correctly', () => {
      const suggestion = createMockSuggestion({
        suggestionType: 'phone',
        payload: {
          number: '+1 555-123-4567',
          type: 'mobile',
        },
      });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('+1 555-123-4567')).toBeInTheDocument();
      expect(screen.getByText('Phone')).toBeInTheDocument();
    });
  });

  describe('confidence display', () => {
    it('should display confidence badge', () => {
      const suggestion = createMockSuggestion({ confidence: 0.85 });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      // ConfidenceBadge should show "High"
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('should apply low confidence styling', () => {
      const suggestion = createMockSuggestion({ confidence: 0.45 });

      const { container } = render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      // Card should have warning border for low confidence
      const card = container.querySelector('[class*="border-yellow"]');
      expect(card).toBeInTheDocument();
    });
  });

  describe('action buttons', () => {
    it('should call onApprove when Approve button is clicked', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      const approveButton = screen.getByRole('button', { name: /approve/i });
      fireEvent.click(approveButton);

      expect(mockOnApprove).toHaveBeenCalledWith('suggestion-1');
    });

    it('should call onDismiss when Dismiss button is clicked', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      const dismissButton = screen.getByRole('button', { name: /dismiss/i });
      fireEvent.click(dismissButton);

      expect(mockOnDismiss).toHaveBeenCalledWith('suggestion-1');
    });

    it('should call onDefer when defer button is clicked', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      // Find the defer button (the one with the clock icon)
      const buttons = screen.getAllByRole('button');
      const deferButton = buttons[buttons.length - 1]; // Last button
      fireEvent.click(deferButton);

      expect(mockOnDefer).toHaveBeenCalledWith('suggestion-1');
    });

    it('should disable buttons when isProcessing is true', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          isProcessing={true}
        />
      );

      const approveButton = screen.getByRole('button', { name: /approve/i });
      const dismissButton = screen.getByRole('button', { name: /dismiss/i });

      expect(approveButton).toBeDisabled();
      expect(dismissButton).toBeDisabled();
    });
  });

  describe('selection', () => {
    it('should show checkbox when onSelect is provided', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          onSelect={mockOnSelect}
        />
      );

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toBeInTheDocument();
    });

    it('should not show checkbox when onSelect is not provided', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      const checkbox = screen.queryByRole('checkbox');
      expect(checkbox).not.toBeInTheDocument();
    });

    it('should call onSelect when checkbox is toggled', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          onSelect={mockOnSelect}
        />
      );

      const checkbox = screen.getByRole('checkbox');
      fireEvent.click(checkbox);

      expect(mockOnSelect).toHaveBeenCalledWith('suggestion-1');
    });

    it('should show checked state when isSelected is true', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          onSelect={mockOnSelect}
          isSelected={true}
        />
      );

      const checkbox = screen.getByRole('checkbox');
      expect(checkbox).toBeChecked();
    });
  });

  describe('accessibility', () => {
    it('should have accessible checkbox label', () => {
      const suggestion = createMockSuggestion();

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          onSelect={mockOnSelect}
        />
      );

      const checkbox = screen.getByLabelText(/select john doe/i);
      expect(checkbox).toBeInTheDocument();
    });
  });

  describe('fallback values', () => {
    it('should handle missing first_name gracefully', () => {
      const suggestion = createMockSuggestion({
        payload: { last_name: 'Doe' },
      });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('Doe')).toBeInTheDocument();
    });

    it('should show fallback for empty payload', () => {
      const suggestion = createMockSuggestion({
        payload: {},
      });

      render(
        <SuggestionCard
          suggestion={suggestion}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );

      expect(screen.getByText('suggestions.unknownContact')).toBeInTheDocument();
    });
  });
});
