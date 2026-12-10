/**
 * Tests for SuggestionsInbox component
 *
 * Comprehensive tests with synthetic Gmail-based test data
 * covering every filter option (status, type, confidence, sort),
 * bulk operations, individual actions, error handling, and filter persistence.
 *
 * Story 89.3: this suite runs with the AD-31 hidden-sources list inactive
 * (`[]`), pinning today's behaviour (Gmail scan, consent banner, tag scan,
 * pending empty copy). `SuggestionsInbox.hiddenSources.test.tsx` covers the
 * list active.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from '@testing-library/react';
import { SuggestionsInbox } from '../../../../src/renderer/src/components/suggestions/SuggestionsInbox';
import type {
  Suggestion,
  SuggestionStatus,
  SuggestionType,
  SuggestionQueryOptions,
} from '../../../../src/renderer/src/hooks/ai/useSuggestions';

// Mock useSuggestions hook
const mockFetchSuggestions = vi.fn();
const mockApproveSuggestion = vi.fn();
const mockDismissSuggestion = vi.fn();
const mockDeferSuggestion = vi.fn();
const mockBulkApprove = vi.fn();
const mockBulkDismiss = vi.fn();
const mockRefresh = vi.fn();

/**
 * Synthetic Gmail-based test data.
 * Modeled after suggestions created by the Gmail scan pipeline:
 * scan emails -> parse headers -> classify -> score -> create suggestions.
 */
const gmailSuggestions: Suggestion[] = [
  // Contact: High confidence business contact from frequent Gmail interaction
  {
    id: 'gmail-contact-1',
    suggestionType: 'contact',
    payload: {
      first_name: 'Sarah',
      last_name: 'Chen',
      email: 'sarah.chen@techcorp.io',
      classification: 'business_contact',
      occurrence_count: 47,
      company: 'TechCorp',
      job_title: 'VP Engineering',
    },
    confidence: 0.95,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T08:00:00Z',
    updatedAt: '2026-02-10T08:00:00Z',
  },
  // Contact: Medium confidence personal contact
  {
    id: 'gmail-contact-2',
    suggestionType: 'contact',
    payload: {
      first_name: 'Marcus',
      last_name: 'Rivera',
      email: 'marcus.r@gmail.com',
      classification: 'personal_contact',
      occurrence_count: 12,
    },
    confidence: 0.65,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T09:00:00Z',
    updatedAt: '2026-02-10T09:00:00Z',
  },
  // Contact: Low confidence - infrequent sender
  {
    id: 'gmail-contact-3',
    suggestionType: 'contact',
    payload: {
      first_name: 'Aisha',
      last_name: 'Patel',
      email: 'aisha.patel@startup.co',
      classification: 'business_contact',
      occurrence_count: 3,
    },
    confidence: 0.35,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T10:00:00Z',
    updatedAt: '2026-02-10T10:00:00Z',
  },
  // Company: High confidence - many employees discovered
  {
    id: 'gmail-company-1',
    suggestionType: 'company',
    payload: {
      company_name: 'TechCorp',
      industry: 'Technology',
      website: 'techcorp.io',
    },
    confidence: 0.92,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T08:30:00Z',
    updatedAt: '2026-02-10T08:30:00Z',
  },
  // Company: Low confidence
  {
    id: 'gmail-company-2',
    suggestionType: 'company',
    payload: {
      company_name: 'Acme Consulting',
      industry: 'Consulting',
    },
    confidence: 0.45,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-11T12:00:00Z',
    updatedAt: '2026-02-11T12:00:00Z',
  },
  // Email: New address for existing contact
  {
    id: 'gmail-email-1',
    suggestionType: 'email',
    payload: {
      address: 'sarah.personal@gmail.com',
      type: 'personal',
      related_contact: 'Sarah Chen',
    },
    confidence: 0.88,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T11:00:00Z',
    updatedAt: '2026-02-10T11:00:00Z',
  },
  // Phone: Discovered from email signature
  {
    id: 'gmail-phone-1',
    suggestionType: 'phone',
    payload: {
      number: '+1-555-0142',
      type: 'work',
      related_contact: 'Sarah Chen',
    },
    confidence: 0.72,
    status: 'pending',
    sourceContext: 'gmail_scan',
    createdAt: '2026-02-10T11:30:00Z',
    updatedAt: '2026-02-10T11:30:00Z',
  },
];

// Already-actioned suggestions for testing status filters
const approvedSuggestion: Suggestion = {
  id: 'gmail-approved-1',
  suggestionType: 'contact',
  payload: {
    first_name: 'David',
    last_name: 'Kim',
    email: 'david.kim@bigco.com',
    classification: 'business_contact',
    occurrence_count: 30,
  },
  confidence: 0.91,
  status: 'approved',
  sourceContext: 'gmail_scan',
  reviewedAt: '2026-02-11T14:00:00Z',
  createdAt: '2026-02-09T08:00:00Z',
  updatedAt: '2026-02-11T14:00:00Z',
};

const dismissedSuggestion: Suggestion = {
  id: 'gmail-dismissed-1',
  suggestionType: 'contact',
  payload: {
    first_name: 'NoReply',
    last_name: 'Bot',
    email: 'noreply@automated.com',
    classification: 'business_contact',
    occurrence_count: 100,
  },
  confidence: 0.15,
  status: 'dismissed',
  sourceContext: 'gmail_scan',
  reviewedAt: '2026-02-11T14:30:00Z',
  createdAt: '2026-02-09T09:00:00Z',
  updatedAt: '2026-02-11T14:30:00Z',
};

const deferredSuggestion: Suggestion = {
  id: 'gmail-deferred-1',
  suggestionType: 'company',
  payload: {
    company_name: 'Maybe Later Inc',
    industry: 'Unknown',
  },
  confidence: 0.55,
  status: 'deferred',
  sourceContext: 'gmail_scan',
  createdAt: '2026-02-09T10:00:00Z',
  updatedAt: '2026-02-11T15:00:00Z',
};

const defaultCounts = {
  pending: 7,
  approved: 1,
  dismissed: 1,
  deferred: 1,
  total: 10,
};

vi.mock('../../../../src/renderer/src/hooks/ai/useSuggestions', () => ({
  useSuggestions: vi.fn(() => ({
    suggestions: [],
    counts: defaultCounts,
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

// DW-279 — the Gmail scan trigger's IPC calls. Default: not connected, which
// the inbox keeps silent.
const { mockGmailRefresh, mockScanProgress } = vi.hoisted(() => ({
  mockGmailRefresh: vi.fn(),
  mockScanProgress: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  gmailClient: { refresh: mockGmailRefresh },
  gmailScanClient: { progress: mockScanProgress },
}));
// The real CTA pulls the Settings consent row (and the app i18n) in; its own
// tests cover it. A stub keeps this file on the test i18n resources.
vi.mock(
  '../../../../src/renderer/src/components/integrations/GmailScan/GmailScanConsentCta',
  () => ({
    // `stub-consent-granted` stands for a successful grant in the real row
    // (DW-312): it calls the CTA's onConsentGranted, as the row does.
    GmailScanConsentCta: ({
      onConsentGranted,
    }: {
      onConsentGranted?: () => void;
    }) => (
      <>
        <button type="button" data-testid="gmail-scan-manage-consent">
          Manage consent
        </button>
        <button
          type="button"
          data-testid="stub-consent-granted"
          onClick={() => onConsentGranted?.()}
        >
          Grant
        </button>
      </>
    ),
  })
);

// Import after mock
import { useSuggestions } from '../../../../src/renderer/src/hooks/ai/useSuggestions';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../../src/renderer/src/hooks/app/useHiddenSources';
const mockUseSuggestions = useSuggestions as ReturnType<typeof vi.fn>;

/** Helper: configure mock to return given suggestions */
function setupMockWith(suggestions: Suggestion[], counts = defaultCounts) {
  mockUseSuggestions.mockReturnValue({
    suggestions,
    counts,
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
}

describe('SuggestionsInbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setHiddenSourcesForTests([]);
    setupMockWith([]);
    mockGmailRefresh.mockResolvedValue({
      success: false,
      error: 'Gmail is not connected',
    });
    mockScanProgress.mockResolvedValue({
      success: true,
      data: { status: 'idle' },
    });
  });
  afterEach(() => {
    resetHiddenSourcesForTests();
  });

  // ─────────────────────────────────────────────────────────────────────────
  // DW-279 — a Gmail scan that consent stopped is shown and announced
  // ─────────────────────────────────────────────────────────────────────────
  describe('consent-stopped Gmail scan (DW-279)', () => {
    const CONSENT_COPY =
      'Access is stopped because consent for this integration is not active.';

    afterEach(() => {
      vi.useRealTimers();
    });

    async function pressRefresh() {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
      });
    }

    it('shows an alert with the consent copy and Manage consent when refresh is refused with a consent code', async () => {
      mockGmailRefresh.mockResolvedValue({
        success: false,
        error: 'Consent for Gmail is missing or has been withdrawn',
        code: 'CONSENT_REQUIRED',
      });
      render(<SuggestionsInbox />);
      await pressRefresh();

      await screen.findByTestId('suggestions-scan-consent-banner');
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent(CONSENT_COPY);
      expect(
        screen.queryByText('Consent for Gmail is missing or has been withdrawn')
      ).not.toBeInTheDocument();
      // The CTA sits outside the live region, so expanding it never re-announces.
      const cta = screen.getByTestId('gmail-scan-manage-consent');
      expect(alert).not.toContainElement(cta);
    });

    it('shows the banner on the automatic scan of an empty inbox too', async () => {
      vi.useFakeTimers();
      setupMockWith([], { ...defaultCounts, pending: 0 });
      mockGmailRefresh.mockResolvedValue({ success: true, data: {} });
      mockScanProgress.mockResolvedValue({
        success: true,
        data: { status: 'error', error_code: 'CONSENT_UNAVAILABLE' },
      });
      render(<SuggestionsInbox />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });

      expect(mockGmailRefresh).toHaveBeenCalled();
      expect(
        screen.getByTestId('suggestions-scan-consent-banner')
      ).toHaveTextContent(
        'Access is paused because consent for this integration could not be read.'
      );
    });

    it('shows the banner when the scan progress ends with a consent error_code, and still refreshes', async () => {
      vi.useFakeTimers();
      mockGmailRefresh.mockResolvedValue({ success: true, data: {} });
      mockScanProgress.mockResolvedValue({
        success: true,
        data: { status: 'error', error_code: 'CONSENT_REQUIRED' },
      });
      render(<SuggestionsInbox />);
      await pressRefresh();
      mockRefresh.mockClear();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(
        screen.getByTestId('suggestions-scan-consent-banner')
      ).toHaveTextContent(CONSENT_COPY);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(1100);
      });
      expect(mockRefresh).toHaveBeenCalled();
    });

    it.each([
      [
        'a refresh failure without a code',
        { success: false, error: 'Gmail is not connected' },
      ],
      [
        'a refresh failure with another code',
        { success: false, error: 'x', code: 'NOT_FOUND' },
      ],
    ])('stays silent for %s', async (_label, result) => {
      mockGmailRefresh.mockResolvedValue(result);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(<SuggestionsInbox />);
      await pressRefresh();

      await waitFor(() => expect(warn).toHaveBeenCalled());
      expect(
        screen.queryByTestId('suggestions-scan-consent-banner')
      ).not.toBeInTheDocument();
      warn.mockRestore();
    });

    it('stays silent for a progress error without a code', async () => {
      vi.useFakeTimers();
      mockGmailRefresh.mockResolvedValue({ success: true, data: {} });
      mockScanProgress.mockResolvedValue({
        success: true,
        data: { status: 'error', error: 'Rate limit' },
      });
      render(<SuggestionsInbox />);
      await pressRefresh();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });

      expect(mockScanProgress).toHaveBeenCalled();
      expect(
        screen.queryByTestId('suggestions-scan-consent-banner')
      ).not.toBeInTheDocument();
    });

    /** Refresh accepted; progress then ends with a consent `error_code`. */
    async function consentStoppedScan() {
      mockGmailRefresh.mockResolvedValue({ success: true, data: {} });
      mockScanProgress.mockResolvedValue({
        success: true,
        data: { status: 'error', error_code: 'CONSENT_REQUIRED' },
      });
      await pressRefresh();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
      expect(
        screen.getByTestId('suggestions-scan-consent-banner')
      ).toBeInTheDocument();
    }

    it('clears the banner when a new scan is accepted', async () => {
      vi.useFakeTimers();
      render(<SuggestionsInbox />);
      await consentStoppedScan();

      mockScanProgress.mockResolvedValue({
        success: true,
        data: { status: 'completed' },
      });
      await pressRefresh();

      expect(
        screen.queryByTestId('suggestions-scan-consent-banner')
      ).not.toBeInTheDocument();
    });

    // DW-312 — a grant from the banner's own consent row hides the banner and
    // starts no scan; the user presses Refresh.
    it('hides the banner after consent is granted from its row, without starting a scan', async () => {
      vi.useFakeTimers();
      render(<SuggestionsInbox />);
      await consentStoppedScan();
      const refreshCalls = mockGmailRefresh.mock.calls.length;
      const progressCalls = mockScanProgress.mock.calls.length;

      await act(async () => {
        fireEvent.click(screen.getByTestId('stub-consent-granted'));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5000);
      });

      expect(
        screen.queryByTestId('suggestions-scan-consent-banner')
      ).not.toBeInTheDocument();
      expect(mockGmailRefresh).toHaveBeenCalledTimes(refreshCalls);
      expect(mockScanProgress).toHaveBeenCalledTimes(progressCalls);
    });

    it('moves focus to Refresh after a grant from the banner', async () => {
      vi.useFakeTimers();
      render(<SuggestionsInbox />);
      await consentStoppedScan();
      const grant = screen.getByTestId('stub-consent-granted');
      grant.focus();

      await act(async () => {
        fireEvent.click(grant);
      });

      expect(
        screen.queryByTestId('suggestions-scan-consent-banner')
      ).not.toBeInTheDocument();
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: /refresh/i })
      );
    });

    it('keeps the banner when a later refresh is refused without a consent code', async () => {
      vi.useFakeTimers();
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(<SuggestionsInbox />);
      await consentStoppedScan();

      mockGmailRefresh.mockResolvedValue({
        success: false,
        error: 'A scan is already running',
      });
      await pressRefresh();

      expect(warn).toHaveBeenCalled();
      expect(
        screen.getByTestId('suggestions-scan-consent-banner')
      ).toHaveTextContent(CONSENT_COPY);
      warn.mockRestore();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // UI Structure
  // ─────────────────────────────────────────────────────────────────────────
  describe('layout', () => {
    it('should NOT render a Card wrapper or "Suggestions Inbox" title', () => {
      render(<SuggestionsInbox />);
      expect(screen.queryByText('Suggestions Inbox')).not.toBeInTheDocument();
    });

    it('should render filter toolbar with all dropdowns', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('Pending')).toBeInTheDocument();
      expect(screen.getByText('All Types')).toBeInTheDocument();
      expect(screen.getByText('All Confidence')).toBeInTheDocument();
      expect(screen.getByText('Relevance')).toBeInTheDocument();
    });

    it('should render filter toolbar with accessible nav element', () => {
      render(<SuggestionsInbox />);
      expect(
        screen.getByRole('navigation', { name: /filter suggestions/i })
      ).toBeInTheDocument();
    });

    it('should render refresh button in toolbar', () => {
      render(<SuggestionsInbox />);
      expect(
        screen.getByRole('button', { name: /refresh/i })
      ).toBeInTheDocument();
    });

    it('should show pending badge when pending count > 0', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);
      expect(screen.getByText('7 pending')).toBeInTheDocument();
    });

    it('should not show pending badge when count is 0', () => {
      setupMockWith([], {
        pending: 0,
        approved: 0,
        dismissed: 0,
        deferred: 0,
        total: 0,
      });
      render(<SuggestionsInbox />);
      expect(screen.queryByText(/\d+ pending/)).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Empty / Loading / Error States
  // ─────────────────────────────────────────────────────────────────────────
  describe('states', () => {
    it('should show empty state when no suggestions', () => {
      render(<SuggestionsInbox />);

      expect(screen.getByText('No pending suggestions')).toBeInTheDocument();
      expect(
        screen.getByText(
          'AI suggestions will appear here when you import data or extract entities.'
        )
      ).toBeInTheDocument();
    });

    it('should show loading spinner when loading with no data', () => {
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
      expect(container.querySelector('.animate-spin')).toBeInTheDocument();
      expect(screen.getByText('Loading suggestions...')).toBeInTheDocument();
    });

    it('should NOT show loading spinner when loading with existing data', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: [gmailSuggestions[0]],
        counts: defaultCounts,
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
      // Should show the card instead of spinner
      expect(screen.getByText('Sarah Chen')).toBeInTheDocument();
      expect(
        screen.queryByText('Loading suggestions...')
      ).not.toBeInTheDocument();
    });

    it('should show error banner with retry button', () => {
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

    it('should call refresh when retry button is clicked', () => {
      mockUseSuggestions.mockReturnValue({
        suggestions: [],
        counts: null,
        isLoading: false,
        error: 'Network error',
        fetchSuggestions: mockFetchSuggestions,
        approveSuggestion: mockApproveSuggestion,
        dismissSuggestion: mockDismissSuggestion,
        deferSuggestion: mockDeferSuggestion,
        bulkApprove: mockBulkApprove,
        bulkDismiss: mockBulkDismiss,
        refresh: mockRefresh,
      });

      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('Try again'));
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Gmail-based Suggestion Rendering
  // ─────────────────────────────────────────────────────────────────────────
  describe('gmail suggestion rendering', () => {
    it('should render contact suggestions with name and email', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getByText('Sarah Chen')).toBeInTheDocument();
      expect(screen.getByText('sarah.chen@techcorp.io')).toBeInTheDocument();
    });

    it('should render company suggestions with company name', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getByText('TechCorp')).toBeInTheDocument();
    });

    it('should render email suggestions with address', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getByText('sarah.personal@gmail.com')).toBeInTheDocument();
    });

    it('should render phone suggestions with number', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getByText('+1-555-0142')).toBeInTheDocument();
    });

    it('should render classification badges for contacts', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getAllByText('Business').length).toBeGreaterThan(0);
      expect(screen.getByText('Personal')).toBeInTheDocument();
    });

    it('should render all 7 pending suggestions', () => {
      setupMockWith(gmailSuggestions);
      render(<SuggestionsInbox />);

      expect(screen.getByText('Sarah Chen')).toBeInTheDocument();
      expect(screen.getByText('Marcus Rivera')).toBeInTheDocument();
      expect(screen.getByText('Aisha Patel')).toBeInTheDocument();
      expect(screen.getByText('TechCorp')).toBeInTheDocument();
      expect(screen.getByText('Acme Consulting')).toBeInTheDocument();
      expect(screen.getByText('sarah.personal@gmail.com')).toBeInTheDocument();
      expect(screen.getByText('+1-555-0142')).toBeInTheDocument();
    });

    it('should render suggestion cards with stable keys (no duplicates)', () => {
      setupMockWith(gmailSuggestions);
      const { container } = render(<SuggestionsInbox />);

      // Each card should be rendered once
      const cardHeaders = container.querySelectorAll('h3');
      const textContents = Array.from(cardHeaders).map((h) => h.textContent);
      const uniqueTexts = new Set(textContents);
      expect(uniqueTexts.size).toBe(textContents.length);
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter: Status
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter: status', () => {
    it('should pass status=pending to fetchSuggestions by default', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending' })
      );
    });

    it('should pass the selected status filter to fetchSuggestions', async () => {
      render(<SuggestionsInbox />);

      const statusTrigger = screen.getByText('Pending');
      fireEvent.click(statusTrigger);

      await waitFor(() => {
        expect(screen.getByText('Approved')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByText('Approved')[0]);

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'approved' })
        );
      });
    });

    it('should show correct empty state for approved filter', async () => {
      render(<SuggestionsInbox />);

      const statusTrigger = screen.getByText('Pending');
      fireEvent.click(statusTrigger);

      await waitFor(() => {
        expect(screen.getByText('Approved')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByText('Approved')[0]);

      await waitFor(() => {
        expect(screen.getByText('No approved suggestions')).toBeInTheDocument();
      });
    });

    it('should show correct empty state for dismissed filter', async () => {
      render(<SuggestionsInbox />);

      const statusTrigger = screen.getByText('Pending');
      fireEvent.click(statusTrigger);

      await waitFor(() => {
        expect(screen.getByText('Dismissed')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByText('Dismissed')[0]);

      await waitFor(() => {
        expect(
          screen.getByText('No dismissed suggestions')
        ).toBeInTheDocument();
      });
    });

    it('should show correct empty state for snoozed filter', async () => {
      render(<SuggestionsInbox />);

      const statusTrigger = screen.getByText('Pending');
      fireEvent.click(statusTrigger);

      await waitFor(() => {
        expect(screen.getByText('Snoozed')).toBeInTheDocument();
      });

      fireEvent.click(screen.getAllByText('Snoozed')[0]);

      await waitFor(() => {
        expect(screen.getByText('No snoozed suggestions')).toBeInTheDocument();
      });
    });

    it('should render approved suggestions when status=approved', () => {
      setupMockWith([approvedSuggestion]);
      render(<SuggestionsInbox />);
      expect(screen.getByText('David Kim')).toBeInTheDocument();
    });

    it('should render dismissed suggestions when status=dismissed', () => {
      setupMockWith([dismissedSuggestion]);
      render(<SuggestionsInbox />);
      expect(screen.getByText('NoReply Bot')).toBeInTheDocument();
    });

    it('should render deferred suggestions when status=deferred', () => {
      setupMockWith([deferredSuggestion]);
      render(<SuggestionsInbox />);
      expect(screen.getByText('Maybe Later Inc')).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter: Type
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter: type', () => {
    it('should pass type filter to fetchSuggestions when changed to contact', async () => {
      render(<SuggestionsInbox />);

      const typeTrigger = screen.getByText('All Types');
      fireEvent.click(typeTrigger);

      await waitFor(() => {
        expect(screen.getByText('Contact')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Contact'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'contact' })
        );
      });
    });

    it('should pass type filter to fetchSuggestions when changed to company', async () => {
      render(<SuggestionsInbox />);

      const typeTrigger = screen.getByText('All Types');
      fireEvent.click(typeTrigger);

      await waitFor(() => {
        expect(screen.getByText('Company')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Company'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'company' })
        );
      });
    });

    it('should pass type filter to fetchSuggestions when changed to email', async () => {
      render(<SuggestionsInbox />);

      const typeTrigger = screen.getByText('All Types');
      fireEvent.click(typeTrigger);

      await waitFor(() => {
        expect(screen.getByText('Email')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Email'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'email' })
        );
      });
    });

    it('should pass type filter to fetchSuggestions when changed to phone', async () => {
      render(<SuggestionsInbox />);

      const typeTrigger = screen.getByText('All Types');
      fireEvent.click(typeTrigger);

      await waitFor(() => {
        expect(screen.getByText('Phone')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Phone'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ type: 'phone' })
        );
      });
    });

    it('should NOT pass type when set to "all"', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.not.objectContaining({ type: expect.anything() })
      );
    });

    it('should show only contact suggestions when type=contact', () => {
      const contacts = gmailSuggestions.filter(
        (s) => s.suggestionType === 'contact'
      );
      setupMockWith(contacts);
      render(<SuggestionsInbox />);

      expect(screen.getByText('Sarah Chen')).toBeInTheDocument();
      expect(screen.getByText('Marcus Rivera')).toBeInTheDocument();
      expect(screen.getByText('Aisha Patel')).toBeInTheDocument();
      expect(screen.queryByText('TechCorp')).not.toBeInTheDocument();
      expect(screen.queryByText('+1-555-0142')).not.toBeInTheDocument();
    });

    it('should show only company suggestions when type=company', () => {
      const companies = gmailSuggestions.filter(
        (s) => s.suggestionType === 'company'
      );
      setupMockWith(companies);
      render(<SuggestionsInbox />);

      expect(screen.getByText('TechCorp')).toBeInTheDocument();
      expect(screen.getByText('Acme Consulting')).toBeInTheDocument();
      expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument();
    });

    it('should show only email suggestions when type=email', () => {
      const emails = gmailSuggestions.filter(
        (s) => s.suggestionType === 'email'
      );
      setupMockWith(emails);
      render(<SuggestionsInbox />);

      expect(screen.getByText('sarah.personal@gmail.com')).toBeInTheDocument();
      expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument();
    });

    it('should show only phone suggestions when type=phone', () => {
      const phones = gmailSuggestions.filter(
        (s) => s.suggestionType === 'phone'
      );
      setupMockWith(phones);
      render(<SuggestionsInbox />);

      expect(screen.getByText('+1-555-0142')).toBeInTheDocument();
      expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter: Confidence
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter: confidence', () => {
    it('should pass minConfidence=0.8 when high confidence selected', async () => {
      render(<SuggestionsInbox />);

      const confTrigger = screen.getByText('All Confidence');
      fireEvent.click(confTrigger);

      await waitFor(() => {
        expect(screen.getByText('High Confidence')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('High Confidence'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ minConfidence: 0.8 })
        );
      });
    });

    it('should pass maxConfidence=0.6 when low confidence selected', async () => {
      render(<SuggestionsInbox />);

      const confTrigger = screen.getByText('All Confidence');
      fireEvent.click(confTrigger);

      await waitFor(() => {
        expect(screen.getByText('Low Confidence')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Low Confidence'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ maxConfidence: 0.6 })
        );
      });
    });

    it('should NOT pass confidence filters when "all" is selected', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.not.objectContaining({ minConfidence: expect.anything() })
      );
      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.not.objectContaining({ maxConfidence: expect.anything() })
      );
    });

    it('should show only high confidence (>=0.8) suggestions', () => {
      const highConf = gmailSuggestions.filter((s) => s.confidence >= 0.8);
      setupMockWith(highConf);
      render(<SuggestionsInbox />);

      expect(screen.getByText('Sarah Chen')).toBeInTheDocument();
      expect(screen.getByText('TechCorp')).toBeInTheDocument();
      expect(screen.getByText('sarah.personal@gmail.com')).toBeInTheDocument();
      expect(screen.queryByText('Aisha Patel')).not.toBeInTheDocument();
      expect(screen.queryByText('Acme Consulting')).not.toBeInTheDocument();
    });

    it('should show only low confidence (<=0.6) suggestions', () => {
      const lowConf = gmailSuggestions.filter((s) => s.confidence <= 0.6);
      setupMockWith(lowConf);
      render(<SuggestionsInbox />);

      expect(screen.getByText('Aisha Patel')).toBeInTheDocument();
      expect(screen.getByText('Acme Consulting')).toBeInTheDocument();
      expect(screen.queryByText('Sarah Chen')).not.toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter: Sort
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter: sort', () => {
    it('should map "relevance" sort to "confidence" orderBy for backend', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.objectContaining({ orderBy: 'confidence' })
      );
    });

    it('should pass orderBy=confidence when confidence sort selected', async () => {
      render(<SuggestionsInbox />);

      const sortTrigger = screen.getByText('Relevance');
      fireEvent.click(sortTrigger);

      await waitFor(() => {
        expect(screen.getByText('Confidence')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Confidence'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ orderBy: 'confidence' })
        );
      });
    });

    it('should pass orderBy=created_at when date sort selected', async () => {
      render(<SuggestionsInbox />);

      const sortTrigger = screen.getByText('Relevance');
      fireEvent.click(sortTrigger);

      await waitFor(() => {
        expect(screen.getByText('Date')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Date'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ orderBy: 'created_at' })
        );
      });
    });

    it('should always use DESC order direction', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.objectContaining({ orderDirection: 'DESC' })
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Combined Filters
  // ─────────────────────────────────────────────────────────────────────────
  describe('combined filters', () => {
    it('should combine type + confidence filters', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('All Types'));
      await waitFor(() => {
        expect(screen.getByText('Contact')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Contact'));

      fireEvent.click(screen.getByText('All Confidence'));
      await waitFor(() => {
        expect(screen.getByText('High Confidence')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('High Confidence'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'contact',
            minConfidence: 0.8,
          })
        );
      });
    });

    it('should always pass limit=50', () => {
      render(<SuggestionsInbox />);

      expect(mockFetchSuggestions).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 50 })
      );
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Bulk Operations
  // ─────────────────────────────────────────────────────────────────────────
  describe('bulk operations', () => {
    beforeEach(() => {
      setupMockWith(gmailSuggestions);
    });

    it('should show Select All button when pending suggestions exist', () => {
      render(<SuggestionsInbox />);
      expect(screen.getByText('Select All')).toBeInTheDocument();
    });

    it('should toggle to Deselect All when all selected', async () => {
      render(<SuggestionsInbox />);
      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Deselect All')).toBeInTheDocument();
      });
    });

    it('should show selection count when items selected', async () => {
      render(<SuggestionsInbox />);
      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('7 selected')).toBeInTheDocument();
      });
    });

    it('should show bulk action buttons when items selected', async () => {
      render(<SuggestionsInbox />);
      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });
    });

    it('should not show bulk action buttons when no items selected', () => {
      render(<SuggestionsInbox />);
      expect(screen.queryByText('Approve Selected')).not.toBeInTheDocument();
      expect(screen.queryByText('Dismiss Selected')).not.toBeInTheDocument();
    });

    it('should open confirmation dialog for bulk approve', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Approve Selected'));

      await waitFor(() => {
        expect(
          screen.getByText(/Approve \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });
    });

    it('should call bulkApprove after confirming', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Approve Selected'));
      await waitFor(() => {
        expect(
          screen.getByText(/Approve \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });

      fireEvent.click(
        screen.getByRole('button', { name: /Yes, approve all/i })
      );

      await waitFor(() => {
        expect(mockBulkApprove).toHaveBeenCalledWith(
          expect.arrayContaining([
            'gmail-contact-1',
            'gmail-company-1',
            'gmail-phone-1',
          ])
        );
      });
    });

    it('should open confirmation dialog for bulk dismiss', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Dismiss Selected'));

      await waitFor(() => {
        expect(
          screen.getByText(/Dismiss \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });
    });

    it('should call bulkDismiss after confirming', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('Select All'));
      await waitFor(() => {
        expect(screen.getByText('Dismiss Selected')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Dismiss Selected'));
      await waitFor(() => {
        expect(
          screen.getByText(/Dismiss \d+ Suggestions?\?/i)
        ).toBeInTheDocument();
      });

      fireEvent.click(
        screen.getByRole('button', { name: /Yes, dismiss all/i })
      );

      await waitFor(() => {
        expect(mockBulkDismiss).toHaveBeenCalledWith(
          expect.arrayContaining([
            'gmail-contact-1',
            'gmail-company-1',
            'gmail-phone-1',
          ])
        );
      });
    });

    it('should not show bulk actions for non-pending status', async () => {
      setupMockWith([approvedSuggestion]);
      render(<SuggestionsInbox />);

      const statusTrigger = screen.getByText('Pending');
      fireEvent.click(statusTrigger);
      await waitFor(() => {
        expect(screen.getByText('Approved')).toBeInTheDocument();
      });
      fireEvent.click(screen.getAllByText('Approved')[0]);

      await waitFor(() => {
        expect(screen.queryByText('Select All')).not.toBeInTheDocument();
      });
    });

    it('should show checkboxes on pending suggestion cards', () => {
      render(<SuggestionsInbox />);
      const checkboxes = screen.getAllByRole('checkbox');
      expect(checkboxes.length).toBe(7);
    });

    it('should toggle individual card selection via checkbox', async () => {
      render(<SuggestionsInbox />);
      const checkboxes = screen.getAllByRole('checkbox');

      // Select first card
      fireEvent.click(checkboxes[0]);

      // Should not show "7 selected" but should show action buttons
      await waitFor(() => {
        expect(screen.getByText('Approve Selected')).toBeInTheDocument();
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Individual Actions
  // ─────────────────────────────────────────────────────────────────────────
  describe('individual actions', () => {
    it('should call approveSuggestion when approve clicked', async () => {
      setupMockWith([gmailSuggestions[0]]);
      render(<SuggestionsInbox />);

      const approveButton = screen.getByRole('button', { name: /approve/i });
      fireEvent.click(approveButton);

      await waitFor(() => {
        expect(mockApproveSuggestion).toHaveBeenCalledWith('gmail-contact-1');
      });
    });

    it('should call dismissSuggestion when dismiss clicked', async () => {
      setupMockWith([gmailSuggestions[0]]);
      render(<SuggestionsInbox />);

      const dismissButton = screen.getByRole('button', { name: /dismiss/i });
      fireEvent.click(dismissButton);

      await waitFor(() => {
        expect(mockDismissSuggestion).toHaveBeenCalledWith('gmail-contact-1');
      });
    });

    it('should call deferSuggestion when snooze clicked', async () => {
      setupMockWith([gmailSuggestions[0]]);
      render(<SuggestionsInbox />);

      const deferButton = screen.getByRole('button', { name: /snooze/i });
      fireEvent.click(deferButton);

      await waitFor(() => {
        expect(mockDeferSuggestion).toHaveBeenCalledWith('gmail-contact-1');
      });
    });

    it('should render 3 action buttons per suggestion card', () => {
      setupMockWith([gmailSuggestions[0]]);
      render(<SuggestionsInbox />);

      // Approve, Dismiss, Snooze + Refresh = 4 buttons total
      const buttons = screen.getAllByRole('button');
      // At least 3 action buttons on the card (approve, dismiss, snooze)
      expect(
        screen.getByRole('button', { name: /approve/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /dismiss/i })
      ).toBeInTheDocument();
      expect(
        screen.getByRole('button', { name: /snooze/i })
      ).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Refresh
  // ─────────────────────────────────────────────────────────────────────────
  describe('refresh', () => {
    it('should call refresh when refresh button clicked', () => {
      render(<SuggestionsInbox />);
      fireEvent.click(screen.getByRole('button', { name: /refresh/i }));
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
      expect(screen.getByRole('button', { name: /refresh/i })).toBeDisabled();
    });

    it('should show spinning animation on refresh icon while loading', () => {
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
      const refreshButton = screen.getByRole('button', { name: /refresh/i });
      const spinner = refreshButton.querySelector('.animate-spin');
      expect(spinner).toBeInTheDocument();
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter: From agents (Story 77.1)
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter: from assistants', () => {
    it('queries agent: sources only, combined with the type filter', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('All Types'));
      await waitFor(() => {
        expect(screen.getByText('Contact')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Contact'));

      fireEvent.click(screen.getByText('All sources'));
      await waitFor(() => {
        expect(screen.getByText('From assistants')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('From assistants'));

      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({
            sourceContextPrefix: 'agent:',
            type: 'contact',
          })
        );
      });
      await waitFor(() => {
        const stored = JSON.parse(
          localStorage.getItem('personalflow:suggestions:filters') || '{}'
        );
        expect(stored.sourceFilter).toBe('agents');
      });
    });

    it('sends no source prefix by default', async () => {
      render(<SuggestionsInbox />);
      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalled();
      });
      for (const [options] of mockFetchSuggestions.mock.calls) {
        expect(options.sourceContextPrefix).toBeUndefined();
      }
    });

    it('says there are no assistant suggestions when the filter matches nothing', () => {
      localStorage.setItem(
        'personalflow:suggestions:filters',
        JSON.stringify({ sourceFilter: 'agents' })
      );
      render(<SuggestionsInbox />);
      expect(
        screen.getByText('No suggestions from assistants')
      ).toBeInTheDocument();
      expect(
        screen.queryByText('No pending suggestions')
      ).not.toBeInTheDocument();
    });

    it('restores the saved From agents filter', async () => {
      localStorage.setItem(
        'personalflow:suggestions:filters',
        JSON.stringify({ sourceFilter: 'agents' })
      );
      render(<SuggestionsInbox />);
      expect(screen.getByText('From assistants')).toBeInTheDocument();
      await waitFor(() => {
        expect(mockFetchSuggestions).toHaveBeenCalledWith(
          expect.objectContaining({ sourceContextPrefix: 'agent:' })
        );
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Filter Persistence
  // ─────────────────────────────────────────────────────────────────────────
  describe('filter persistence', () => {
    it('should save filter state to localStorage when filters change', async () => {
      render(<SuggestionsInbox />);

      fireEvent.click(screen.getByText('All Types'));
      await waitFor(() => {
        expect(screen.getByText('Contact')).toBeInTheDocument();
      });
      fireEvent.click(screen.getByText('Contact'));

      await waitFor(() => {
        const stored = JSON.parse(
          localStorage.getItem('personalflow:suggestions:filters') || '{}'
        );
        expect(stored.typeFilter).toBe('contact');
      });
    });

    it('should save status filter to localStorage', async () => {
      render(<SuggestionsInbox />);

      // Default is pending - should already be saved
      await waitFor(() => {
        const stored = JSON.parse(
          localStorage.getItem('personalflow:suggestions:filters') || '{}'
        );
        expect(stored.statusFilter).toBe('pending');
      });
    });

    it('should save sort order to localStorage', async () => {
      render(<SuggestionsInbox />);

      await waitFor(() => {
        const stored = JSON.parse(
          localStorage.getItem('personalflow:suggestions:filters') || '{}'
        );
        expect(stored.sortOrder).toBe('relevance');
      });
    });
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Custom className
  // ─────────────────────────────────────────────────────────────────────────
  describe('className support', () => {
    it('should pass className to root element', () => {
      const { container } = render(<SuggestionsInbox className="my-inbox" />);
      expect(container.querySelector('.my-inbox')).toBeInTheDocument();
    });
  });
});
