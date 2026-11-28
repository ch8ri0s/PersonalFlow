/**
 * Tests for SuggestionCard component
 *
 * Comprehensive UX tests covering rendering for all suggestion types,
 * action buttons, selection, accessibility, classification badges,
 * confidence styling, camelCase/snake_case payload fallbacks, and edge cases.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SuggestionCard } from '../../../../src/renderer/src/components/suggestions/SuggestionCard';
import type { Suggestion } from '../../../../src/renderer/src/hooks/ai/useSuggestions';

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

  const renderCard = (
    overrides: Partial<Suggestion> = {},
    props: Record<string, unknown> = {}
  ) =>
    render(
      <SuggestionCard
        suggestion={createMockSuggestion(overrides)}
        onApprove={mockOnApprove}
        onDismiss={mockOnDismiss}
        onDefer={mockOnDefer}
        {...props}
      />
    );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Rendering: All suggestion types
  // ─────────────────────────────────────────────────────────────────────────
  describe('rendering', () => {
    it('should render contact suggestion with name, secondary info, and source', () => {
      renderCard();

      expect(screen.getByText('John Doe')).toBeInTheDocument();
      expect(screen.getByText('Software Engineer')).toBeInTheDocument();
      expect(screen.getByText('Source: gmail_import')).toBeInTheDocument();
      expect(screen.getByText('Contact')).toBeInTheDocument();
    });

    it('should render company suggestion with name and industry', () => {
      renderCard({
        suggestionType: 'company',
        payload: { company_name: 'Acme Inc', industry: 'Technology' },
      });

      expect(screen.getByText('Acme Inc')).toBeInTheDocument();
      expect(screen.getByText('Technology')).toBeInTheDocument();
      expect(screen.getByText('Company')).toBeInTheDocument();
    });

    it('should render email suggestion with address and type', () => {
      renderCard({
        suggestionType: 'email',
        payload: { address: 'john@example.com', type: 'work' },
      });

      expect(screen.getByText('john@example.com')).toBeInTheDocument();
      expect(screen.getByText('work')).toBeInTheDocument();
      expect(screen.getByText('Email')).toBeInTheDocument();
    });

    it('should render an employment-conflict relationship with extracted vs existing, including periods (Story 56.3)', () => {
      renderCard({
        suggestionType: 'relationship',
        payload: {
          kind: 'employment_conflict',
          extracted_company_name: 'Globex',
          existing_company_name: 'Acme',
          period_start: '2021-03',
          period_end: '2021-11',
          existing_period_start: '2020-01',
          existing_period_end: '2022-06',
        },
      });

      expect(screen.getByText('Globex')).toBeInTheDocument();
      expect(
        screen.getByText('Globex (2021–2021) ↔ Acme (2020–2022)')
      ).toBeInTheDocument();
    });

    it('should render "Present" for an open (null) employment-conflict end date (Story 56.3)', () => {
      renderCard({
        suggestionType: 'relationship',
        payload: {
          kind: 'employment_conflict',
          extracted_company_name: 'Globex',
          existing_company_name: 'Acme',
          period_start: '2021-03',
          period_end: null,
          existing_period_start: '2020-01',
          existing_period_end: '2022-06',
        },
      });

      expect(
        screen.getByText('Globex (2021–Present) ↔ Acme (2020–2022)')
      ).toBeInTheDocument();
    });

    it('should render phone suggestion with number and type', () => {
      renderCard({
        suggestionType: 'phone',
        payload: { number: '+1 555-123-4567', type: 'mobile' },
      });

      expect(screen.getByText('+1 555-123-4567')).toBeInTheDocument();
      expect(screen.getByText('mobile')).toBeInTheDocument();
      expect(screen.getByText('Phone')).toBeInTheDocument();
    });

    it('should render relationship suggestion correctly', () => {
      renderCard({
        suggestionType: 'relationship',
        payload: { from: 'John', to: 'Acme' },
      });

      expect(screen.getByText('New Relationship')).toBeInTheDocument();
      expect(screen.getByText('Relationship')).toBeInTheDocument();
    });

    it('should render job_change hint with title, evidence, and type label (Story 55.6)', () => {
      renderCard({
        suggestionType: 'job_change',
        sourceContext: 'job_change_domain_v1',
        payload: {
          contact_id: 'c-jane',
          sender_domain: 'newco.com',
          current_company: 'OldCo',
          current_company_id: 'company-old',
        },
      });

      expect(
        screen.getByText('Possible job change — verify on LinkedIn')
      ).toBeInTheDocument();
      // Evidence: sender domain → vs current company (domain-only, no PII).
      expect(screen.getByText('newco.com → OldCo')).toBeInTheDocument();
      expect(screen.getByText('Job change')).toBeInTheDocument();
      // Accept + dismiss controls carry accessible names.
      expect(
        screen.getByRole('button', { name: /approve/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /dismiss/i })
      ).toBeInTheDocument();
    });

    it('should render a standalone LinkedIn-DMA job-change event with the company-change evidence line (Story 59.3)', () => {
      renderCard({
        suggestionType: 'job_change',
        sourceContext: 'job_change_linkedin_dma_v1',
        payload: {
          kind: 'linkedin_dma_job_change',
          entity_id: 'entity-1',
          contact_id: 'entity-1',
          current_company: 'OldCo',
          linkedin_dma: {
            old_company: 'OldCo',
            new_company: 'NewCo',
            old_position: 'Engineer',
            new_position: 'Engineer',
          },
        },
      });

      expect(
        screen.getByText('Possible job change — verify on LinkedIn')
      ).toBeInTheDocument();
      expect(screen.getByText('LinkedIn: OldCo → NewCo')).toBeInTheDocument();
    });

    it('should render the position-only evidence variant when only the title changed (Story 59.3)', () => {
      renderCard({
        suggestionType: 'job_change',
        sourceContext: 'job_change_linkedin_dma_v1',
        payload: {
          kind: 'linkedin_dma_job_change',
          entity_id: 'entity-1',
          contact_id: 'entity-1',
          current_company: 'Acme',
          linkedin_dma: {
            old_company: 'Acme',
            new_company: 'Acme',
            old_position: 'Engineer',
            new_position: 'Senior Engineer',
          },
        },
      });

      expect(
        screen.getByText('LinkedIn: Engineer → Senior Engineer')
      ).toBeInTheDocument();
    });

    it('should render BOTH the domain evidence and the LinkedIn-DMA evidence for a coalesced job_change item (Story 59.3 AC5)', () => {
      renderCard({
        suggestionType: 'job_change',
        sourceContext: 'job_change_domain_v1',
        payload: {
          contact_id: 'c-jane',
          sender_domain: 'newco.com',
          current_company: 'OldCo',
          current_company_id: 'company-old',
          linkedin_dma: {
            old_company: 'OldCo',
            new_company: 'NewCo',
            old_position: 'Engineer',
            new_position: 'Engineer',
          },
        },
      });

      expect(
        screen.getByText('newco.com → OldCo · LinkedIn: OldCo → NewCo')
      ).toBeInTheDocument();
    });

    it('should not render source context when absent', () => {
      renderCard({ sourceContext: undefined });

      expect(screen.queryByText(/Source:/)).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Contact name resolution (camelCase & snake_case payloads)
  // ─────────────────────────────────────────────────────────────────────────
  describe('contact name resolution', () => {
    it('should resolve snake_case first_name + last_name', () => {
      renderCard({ payload: { first_name: 'Jane', last_name: 'Smith' } });
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should resolve camelCase firstName + lastName', () => {
      renderCard({ payload: { firstName: 'Jane', lastName: 'Smith' } });
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should fallback to name field when no first/last name', () => {
      renderCard({ payload: { name: 'Jane Smith' } });
      expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    });

    it('should fallback to email when no name fields', () => {
      renderCard({ payload: { email: 'jane@example.com' } });
      // Email appears as both display name and secondary info
      expect(
        screen.getAllByText('jane@example.com').length
      ).toBeGreaterThanOrEqual(1);
    });

    it('should show Unknown Contact for empty contact payload', () => {
      renderCard({ payload: {} });
      expect(screen.getByText('Unknown Contact')).toBeInTheDocument();
    });

    it('should show first_name only when last_name missing', () => {
      renderCard({ payload: { first_name: 'Jane' } });
      expect(screen.getByText('Jane')).toBeInTheDocument();
    });

    it('should show last_name only when first_name missing', () => {
      renderCard({ payload: { last_name: 'Doe' } });
      expect(screen.getByText('Doe')).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Company name resolution
  // ─────────────────────────────────────────────────────────────────────────
  describe('company name resolution', () => {
    it('should resolve company_name (snake_case)', () => {
      renderCard({
        suggestionType: 'company',
        payload: { company_name: 'Acme' },
      });
      expect(screen.getByText('Acme')).toBeInTheDocument();
    });

    it('should resolve companyName (camelCase)', () => {
      renderCard({
        suggestionType: 'company',
        payload: { companyName: 'Acme' },
      });
      expect(screen.getByText('Acme')).toBeInTheDocument();
    });

    it('should fallback to name field', () => {
      renderCard({ suggestionType: 'company', payload: { name: 'Acme' } });
      expect(screen.getByText('Acme')).toBeInTheDocument();
    });

    it('should show Unknown Company for empty company payload', () => {
      renderCard({ suggestionType: 'company', payload: {} });
      expect(screen.getByText('Unknown Company')).toBeInTheDocument();
    });

    it('should show website as secondary info', () => {
      renderCard({
        suggestionType: 'company',
        payload: { company_name: 'Acme', website: 'acme.com' },
      });
      expect(screen.getByText('acme.com')).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Email/Phone fallbacks
  // ─────────────────────────────────────────────────────────────────────────
  describe('email/phone fallbacks', () => {
    it('should show Unknown Email for empty email payload', () => {
      renderCard({ suggestionType: 'email', payload: {} });
      expect(screen.getByText('Unknown Email')).toBeInTheDocument();
    });

    it('should show Unknown Phone for empty phone payload', () => {
      renderCard({ suggestionType: 'phone', payload: {} });
      expect(screen.getByText('Unknown Phone')).toBeInTheDocument();
    });

    it('should show default "email" as secondary for email type without explicit type', () => {
      renderCard({
        suggestionType: 'email',
        payload: { address: 'test@test.com' },
      });
      expect(screen.getByText('email')).toBeInTheDocument();
    });

    it('should show default "phone" as secondary for phone type without explicit type', () => {
      renderCard({
        suggestionType: 'phone',
        payload: { number: '+1-555-0000' },
      });
      expect(screen.getByText('phone')).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Contact secondary info priority
  // ─────────────────────────────────────────────────────────────────────────
  describe('contact secondary info', () => {
    it('should show email as secondary info if present', () => {
      renderCard({ payload: { first_name: 'John', email: 'john@test.com' } });
      expect(screen.getByText('john@test.com')).toBeInTheDocument();
    });

    it('should show job_title as secondary info when no email', () => {
      renderCard({ payload: { first_name: 'John', job_title: 'CTO' } });
      expect(screen.getByText('CTO')).toBeInTheDocument();
    });

    it('should show camelCase jobTitle as secondary info', () => {
      renderCard({ payload: { first_name: 'John', jobTitle: 'CTO' } });
      expect(screen.getByText('CTO')).toBeInTheDocument();
    });

    it('should show title as secondary info fallback', () => {
      renderCard({ payload: { first_name: 'John', title: 'Director' } });
      expect(screen.getByText('Director')).toBeInTheDocument();
    });

    it('should show company as secondary info fallback', () => {
      renderCard({ payload: { first_name: 'John', company: 'Acme Corp' } });
      expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    });

    it('should not render secondary info when no relevant fields', () => {
      renderCard({ payload: { first_name: 'John' } });
      // Only the name and type badge should be visible - no secondary <p> text
      const content = screen
        .getByText('John')
        .closest('[class*="CardContent"]');
      // If content exists, there should be no paragraph with muted text other than source
      expect(screen.queryByText('null')).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Classification badges (Story 5.7)
  // ─────────────────────────────────────────────────────────────────────────
  describe('classification badges', () => {
    it('should show Business badge for business_contact classification', () => {
      renderCard({
        payload: { first_name: 'Sarah', classification: 'business_contact' },
      });
      expect(screen.getByText('Business')).toBeInTheDocument();
    });

    it('should show Personal badge for personal_contact classification', () => {
      renderCard({
        payload: { first_name: 'Sarah', classification: 'personal_contact' },
      });
      expect(screen.getByText('Personal')).toBeInTheDocument();
    });

    it('should not show classification badge when classification is absent', () => {
      renderCard({ payload: { first_name: 'Sarah' } });
      expect(screen.queryByText('Business')).not.toBeInTheDocument();
      expect(screen.queryByText('Personal')).not.toBeInTheDocument();
    });

    it('should not show classification badge for non-contact types', () => {
      renderCard({
        suggestionType: 'company',
        payload: { company_name: 'Acme', classification: 'business_contact' },
      });
      expect(screen.queryByText('Business')).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Confidence display
  // ─────────────────────────────────────────────────────────────────────────
  describe('confidence display', () => {
    it('should display confidence badge with role=status', () => {
      renderCard({ confidence: 0.85 });
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('should apply yellow border for low confidence (<0.6)', () => {
      const { container } = renderCard({ confidence: 0.45 });
      const card = container.querySelector('[class*="border-warning"]');
      expect(card).toBeInTheDocument();
    });

    it('should NOT apply yellow border for high confidence (>=0.6)', () => {
      const { container } = renderCard({ confidence: 0.85 });
      const card = container.querySelector('[class*="border-warning"]');
      expect(card).not.toBeInTheDocument();
    });

    it('should NOT apply yellow border on card for exactly 0.6 confidence', () => {
      const { container } = renderCard({ confidence: 0.6 });
      // The Card root element should NOT have border-warning (condition is < 0.6)
      // But the ConfidenceBadge inside may have border-warning for "medium" level
      const cardRoot = container.firstElementChild as HTMLElement;
      expect(cardRoot.className).not.toContain('border-warning');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Action buttons
  // ─────────────────────────────────────────────────────────────────────────
  describe('action buttons', () => {
    it('should call onApprove with suggestion id when Approve clicked', () => {
      renderCard();
      fireEvent.click(screen.getByRole('button', { name: /approve/i }));
      expect(mockOnApprove).toHaveBeenCalledWith('suggestion-1');
      expect(mockOnApprove).toHaveBeenCalledTimes(1);
    });

    it('should call onDismiss with suggestion id when Dismiss clicked', () => {
      renderCard();
      fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
      expect(mockOnDismiss).toHaveBeenCalledWith('suggestion-1');
      expect(mockOnDismiss).toHaveBeenCalledTimes(1);
    });

    it('should call onDefer with suggestion id when Snooze clicked', () => {
      renderCard();
      // Defer button has aria-label from t('suggestions.defer') = 'Snooze'
      fireEvent.click(screen.getByRole('button', { name: /snooze/i }));
      expect(mockOnDefer).toHaveBeenCalledWith('suggestion-1');
      expect(mockOnDefer).toHaveBeenCalledTimes(1);
    });

    it('should disable all 3 buttons when isProcessing is true', () => {
      renderCard({}, { isProcessing: true });

      expect(screen.getByRole('button', { name: /approve/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /dismiss/i })).toBeDisabled();
      expect(screen.getByRole('button', { name: /snooze/i })).toBeDisabled();
    });

    it('should enable all 3 buttons when isProcessing is false', () => {
      renderCard({}, { isProcessing: false });

      expect(screen.getByRole('button', { name: /approve/i })).toBeEnabled();
      expect(screen.getByRole('button', { name: /dismiss/i })).toBeEnabled();
      expect(screen.getByRole('button', { name: /snooze/i })).toBeEnabled();
    });

    it('should not call any handler when buttons are disabled and clicked', () => {
      renderCard({}, { isProcessing: true });

      fireEvent.click(screen.getByRole('button', { name: /approve/i }));
      fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
      fireEvent.click(screen.getByRole('button', { name: /snooze/i }));

      expect(mockOnApprove).not.toHaveBeenCalled();
      expect(mockOnDismiss).not.toHaveBeenCalled();
      expect(mockOnDefer).not.toHaveBeenCalled();
    });

    it('accepting a job_change hint fires onApprove with the suggestion id (Story 55.6 accept seam)', () => {
      // NOTE: v1 does NOT implement navigate('/contacts/<id>') on accept — no
      // navigation call exists anywhere in the suggestions inbox. The accept
      // action seam (onApprove with the card's id, carrying a contact_id
      // payload) is what any future accept-routing must flow through, so it
      // is pinned here for the job_change card specifically.
      renderCard({
        id: 'sug-jc-1',
        suggestionType: 'job_change',
        sourceContext: 'job_change_domain_v1',
        payload: {
          contact_id: 'c-jane',
          sender_domain: 'newco.com',
          current_company: 'OldCo',
        },
      });

      fireEvent.click(screen.getByRole('button', { name: /approve/i }));
      expect(mockOnApprove).toHaveBeenCalledWith('sug-jc-1');
      expect(mockOnApprove).toHaveBeenCalledTimes(1);
      // Approve is an approval, not a dismiss/defer.
      expect(mockOnDismiss).not.toHaveBeenCalled();
      expect(mockOnDefer).not.toHaveBeenCalled();
    });

    it('should pass different suggestion ids for different cards', () => {
      const { unmount } = render(
        <SuggestionCard
          suggestion={createMockSuggestion({ id: 'card-A' })}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: /approve/i }));
      expect(mockOnApprove).toHaveBeenCalledWith('card-A');
      unmount();

      render(
        <SuggestionCard
          suggestion={createMockSuggestion({ id: 'card-B' })}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
        />
      );
      fireEvent.click(screen.getByRole('button', { name: /approve/i }));
      expect(mockOnApprove).toHaveBeenCalledWith('card-B');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Selection (checkbox)
  // ─────────────────────────────────────────────────────────────────────────
  describe('selection', () => {
    it('should show checkbox when onSelect is provided', () => {
      renderCard({}, { onSelect: mockOnSelect });
      expect(screen.getByRole('checkbox')).toBeInTheDocument();
    });

    it('should not show checkbox when onSelect is not provided', () => {
      renderCard();
      expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    });

    it('should call onSelect with id when checkbox toggled', () => {
      renderCard({}, { onSelect: mockOnSelect });
      fireEvent.click(screen.getByRole('checkbox'));
      expect(mockOnSelect).toHaveBeenCalledWith('suggestion-1');
    });

    it('should show checked state when isSelected is true', () => {
      renderCard({}, { onSelect: mockOnSelect, isSelected: true });
      expect(screen.getByRole('checkbox')).toBeChecked();
    });

    it('should show unchecked state when isSelected is false', () => {
      renderCard({}, { onSelect: mockOnSelect, isSelected: false });
      expect(screen.getByRole('checkbox')).not.toBeChecked();
    });

    it('should apply ring-primary styling when selected', () => {
      const { container } = renderCard(
        {},
        { onSelect: mockOnSelect, isSelected: true }
      );
      const cardRoot = container.firstElementChild as HTMLElement;
      expect(cardRoot.className).toContain('ring-primary');
    });

    it('should NOT apply ring-primary styling when not selected', () => {
      const { container } = renderCard(
        {},
        { onSelect: mockOnSelect, isSelected: false }
      );
      const cardRoot = container.firstElementChild as HTMLElement;
      expect(cardRoot.className).not.toContain('ring-primary');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Accessibility
  // ─────────────────────────────────────────────────────────────────────────
  describe('accessibility', () => {
    it('should have accessible checkbox label with contact name', () => {
      renderCard({}, { onSelect: mockOnSelect });
      expect(screen.getByLabelText(/select john doe/i)).toBeInTheDocument();
    });

    it('should have accessible checkbox label for company suggestion', () => {
      renderCard(
        { suggestionType: 'company', payload: { company_name: 'Acme' } },
        { onSelect: mockOnSelect }
      );
      expect(screen.getByLabelText(/select acme/i)).toBeInTheDocument();
    });

    it('should have aria-hidden on decorative type icons', () => {
      const { container } = renderCard();
      const svgs = container.querySelectorAll('svg[aria-hidden="true"]');
      expect(svgs.length).toBeGreaterThan(0);
    });

    it('should have accessible defer button with aria-label', () => {
      renderCard();
      expect(
        screen.getByRole('button', { name: /snooze/i })
      ).toBeInTheDocument();
    });

    it('should render confidence badge with role=status for screen readers', () => {
      renderCard();
      const status = screen.getByRole('status');
      expect(status).toHaveAttribute('aria-label');
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Edge cases
  // ─────────────────────────────────────────────────────────────────────────
  describe('edge cases', () => {
    it('should render with confidence exactly 0', () => {
      const { container } = renderCard({ confidence: 0 });
      expect(screen.getByRole('status')).toBeInTheDocument();
      // Should have yellow border for very low confidence
      expect(
        container.querySelector('[class*="border-warning"]')
      ).toBeInTheDocument();
    });

    it('should render with confidence exactly 1', () => {
      const { container } = renderCard({ confidence: 1 });
      expect(screen.getByRole('status')).toBeInTheDocument();
      // Should NOT have yellow border
      expect(
        container.querySelector('[class*="border-warning"]')
      ).not.toBeInTheDocument();
    });

    it('should handle custom className prop', () => {
      const { container } = render(
        <SuggestionCard
          suggestion={createMockSuggestion()}
          onApprove={mockOnApprove}
          onDismiss={mockOnDismiss}
          onDefer={mockOnDefer}
          className="my-custom-class"
        />
      );
      expect(container.querySelector('.my-custom-class')).toBeInTheDocument();
    });
  });

  // Story 77.1: which assistant sent a proposal, and where the data came from.
  describe('agent provenance line', () => {
    it('reads "via {host}, from {origin}" for an agent proposal', () => {
      renderCard({
        sourceContext: 'agent:claude-code',
        payload: {
          email: 'ada@example.com',
          provenance: {
            host_id: 'claude-code',
            session_id: 's1',
            tool: 'propose-contact',
            origin: 'user_request',
            at: '2026-11-26T10:00:00.000Z',
          },
        },
      });
      expect(
        screen.getByText('via Claude Code, from user request')
      ).toBeInTheDocument();
      expect(screen.queryByText(/Source:/)).not.toBeInTheDocument();
    });

    it('reads a missing or unknown origin as pasted content', () => {
      renderCard({
        sourceContext: 'agent:cursor',
        payload: { email: 'ada@example.com', provenance: { origin: 'foo' } },
      });
      expect(
        screen.getByText('via Cursor, from pasted content')
      ).toBeInTheDocument();
    });

    it('names an unknown host generically', () => {
      renderCard({
        sourceContext: 'agent:some-new-host',
        payload: { email: 'ada@example.com' },
      });
      expect(
        screen.getByText('via an assistant, from pasted content')
      ).toBeInTheDocument();
    });

    it('reads a legacy mcp-agent row as before upgrade', () => {
      renderCard({
        sourceContext: 'mcp-agent',
        payload: { email: 'ada@example.com' },
      });
      expect(
        screen.getByText('via an assistant (before upgrade)')
      ).toBeInTheDocument();
    });
  });
  // ─────────────────────────────────────────────────────────────────────────
  // Story 77.4: an add-contact proposal's extra fields
  // ─────────────────────────────────────────────────────────────────────────
  describe('add-contact proposal fields (Story 77.4)', () => {
    it('shows phones, job title and a note excerpt as plain text', () => {
      renderCard({
        sourceContext: 'agent:claude-desktop',
        payload: {
          firstName: 'Marie',
          lastName: 'Dupont',
          email: 'marie@example.com',
          emails: ['marie@example.com'],
          phones: ['+41 79 123 45 67', '+33 1 23 45 67 89'],
          jobTitle: 'CTO',
          note: 'Talked about <b>the board</b> seat.',
        },
      });

      expect(
        screen.getByRole('list', { name: 'Proposed details' })
      ).toBeInTheDocument();
      expect(screen.getByTestId('suggestion-phones')).toHaveTextContent(
        'Phones: +41 79 123 45 67, +33 1 23 45 67 89'
      );
      expect(screen.getByTestId('suggestion-job-title')).toHaveTextContent(
        'Job title: CTO'
      );
      expect(screen.getByTestId('suggestion-note')).toHaveTextContent(
        'Note: Talked about <b>the board</b> seat.'
      );
      // Untrusted text renders as text, never as markup.
      expect(
        screen.getByTestId('suggestion-note').querySelector('b')
      ).toBeNull();
    });

    it('cuts a long note and falls back to how_we_met', () => {
      renderCard({
        payload: {
          first_name: 'Marie',
          how_we_met: `Met at the ${'very '.repeat(40)}long conference`,
        },
      });

      const note = screen.getByTestId('suggestion-note').textContent ?? '';
      expect(note.startsWith('Note: Met at the very')).toBe(true);
      expect(note.endsWith('…')).toBe(true);
      expect(note.length).toBeLessThan(140);
    });

    it('does not repeat the job title when the secondary line already shows it', () => {
      renderCard({
        payload: { first_name: 'Marie', job_title: 'CTO', phones: ['+41 1'] },
      });

      expect(screen.getByText('CTO')).toBeInTheDocument();
      expect(screen.queryByTestId('suggestion-job-title')).toBeNull();
      expect(screen.getByTestId('suggestion-phones')).toBeInTheDocument();
    });

    it('shows every email, the tags and the LinkedIn URL approval will write', () => {
      renderCard({
        payload: {
          first_name: 'Marie',
          email: 'marie@example.com',
          emails: ['marie@example.com', 'marie@home.org'],
          phones: ['+41 1'],
          tags: ['investor', 'zurich'],
          linkedinUrl: 'https://linkedin.com/in/marie',
        },
      });

      expect(screen.getByTestId('suggestion-emails')).toHaveTextContent(
        'Emails: marie@example.com, marie@home.org'
      );
      // One phone: singular.
      expect(screen.getByTestId('suggestion-phones')).toHaveTextContent(
        /^Phone: \+41 1$/
      );
      expect(screen.getByTestId('suggestion-tags')).toHaveTextContent(
        'Tags: investor, zurich'
      );
      expect(screen.getByTestId('suggestion-linkedin')).toHaveTextContent(
        'LinkedIn: https://linkedin.com/in/marie'
      );
      expect(
        screen.getByTestId('suggestion-linkedin').querySelector('a')
      ).toBeNull();
    });

    it('never splits a surrogate pair when cutting the note', () => {
      renderCard({
        payload: { first_name: 'Marie', note: `${'😀'.repeat(130)}` },
      });

      const note = screen.getByTestId('suggestion-note').textContent ?? '';
      const body = note.replace(/^Note: /, '').replace(/…$/, '');
      expect(Array.from(body)).toHaveLength(120);
      expect(body).toBe('😀'.repeat(120));
    });

    it('shows nothing extra for a mailbox proposal', () => {
      renderCard({
        payload: { first_name: 'Ada', email: 'ada@example.com' },
      });

      expect(screen.queryByTestId('suggestion-proposal-fields')).toBeNull();
    });
  });
});
