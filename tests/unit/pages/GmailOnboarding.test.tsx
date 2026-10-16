/**
 * @vitest-environment happy-dom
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
import '@testing-library/jest-dom';
import { spyOnNavigateClassic } from '../renderer/components/helpers/shellStore';
import {
  publishGmailOAuthFailure,
  resetGmailOAuthCompletionStore,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';
import { transformScanProgressFromBackend } from '../../../src/main/preload/helpers/transforms';

// ── Mocks ────────────────────────────────────────────────────────────────────

const mockNavigate = vi.fn();
// Exits into shell routes go through the store's navigateClassic, so a
// stored Graph mode lands in Classic (Story 86.7).
let mockNavigateClassic: ReturnType<typeof spyOnNavigateClassic>;
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockUpdateStep = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 0,
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: mockUpdateStep,
  }),
}));

// Store reference to the progress callback so tests can invoke it
let capturedProgressCallback: ((progress: any) => void) | null = null;
const mockOnProgress = vi.fn((callback: (progress: any) => void) => {
  capturedProgressCallback = callback;
  return () => {
    capturedProgressCallback = null;
  };
});

// Import after mocks are set up
const { GmailOnboarding } =
  await import('../../../src/renderer/src/pages/onboarding/GmailOnboarding');

// ── Helpers ──────────────────────────────────────────────────────────────────

function resetKgMocks() {
  // Default: startOAuth succeeds, getStatus returns connected (immediately)
  (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
    (channel: string) => {
      if (channel === 'gmail:startOAuth') {
        return Promise.resolve({
          success: true,
          data: { auth_url: 'https://accounts.google.com/...', state: 'abc' },
        });
      }
      if (channel === 'gmail:getStatus') {
        return Promise.resolve({
          success: true,
          data: { connected: true, authenticated: true },
        });
      }
      // Story 62.2: Connect is gated on consent. These cases exercise the
      // post-disclosure flow, so consent already reads as granted; the
      // disclosure itself is covered below and in the gate's own tests.
      if (channel === 'kg:privacy:hasConsent') {
        return Promise.resolve({ success: true, data: true });
      }
      return Promise.resolve({ success: true });
    }
  );

  // Reset gmailScan mocks
  (window.kg.gmailScan.start as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: true,
  });
  (
    window.kg.gmailScan.createSuggestions as ReturnType<typeof vi.fn>
  ).mockResolvedValue({
    success: true,
    data: { total_discovered: 15, suggestions_created: 12 },
  });
  (
    window.kg.gmailScan.onProgress as ReturnType<typeof vi.fn>
  ).mockImplementation(mockOnProgress);

  capturedProgressCallback = null;
}

/**
 * Story 62.2: Connect is consent-gated, so `kg:privacy:hasConsent` has to keep
 * reporting a grant even in cases that blanket-stub every other channel —
 * otherwise the click opens the disclosure dialog instead of starting OAuth.
 * The disclosure path itself is covered by the gate's and dialog's own tests.
 */
function stubInvokeWithGrantedConsent(
  fallback: (channel: string, params?: any) => unknown
) {
  (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
    (channel: string, params?: any) =>
      channel === 'kg:privacy:hasConsent'
        ? Promise.resolve({ success: true, data: true })
        : fallback(channel, params)
  );
}

/** Count of real OAuth starts, ignoring the gate's consent reads. */
function startOAuthCallCount(): number {
  return (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.filter(
    ([channel]) => channel === 'gmail:startOAuth'
  ).length;
}

/**
 * Drive the component through OAuth → discovery.
 *
 * The component polls `gmail:getStatus` on a real `setInterval(..., 2000)`.
 * Instead of waiting through a wall-clock 2s tick, install fake timers ONLY
 * for the poll, advance past one tick, then restore real timers so the
 * microtask-driven `waitFor` assertions in each test still work (RTL's
 * waitFor does not auto-detect vitest fake timers).
 */
async function driveToDiscovery() {
  vi.useFakeTimers({ now: Date.now() });
  try {
    // Flush startOAuth → schedules the 2s status-poll interval.
    await act(async () => {
      fireEvent.click(screen.getByTestId('gmail-connect-button'));
    });
    // Fire one poll tick: getStatus resolves connected → discovery starts.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
  } finally {
    vi.useRealTimers();
  }

  expect(screen.getByTestId('gmail-onboarding-discovery')).toBeInTheDocument();
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('GmailOnboarding', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNavigateClassic = spyOnNavigateClassic();
    resetKgMocks();
  });

  afterEach(() => {
    // Safety net: restore real timers even if a drive helper throws mid-flow.
    vi.useRealTimers();
  });

  // ── AC1: Explanation screen with privacy info ────────────────────────────

  describe('AC1: Gmail explanation screen with privacy info', () => {
    it('renders the explanation step by default', () => {
      render(<GmailOnboarding />);

      expect(
        screen.getByTestId('gmail-onboarding-explanation')
      ).toBeInTheDocument();
      expect(screen.getByText('Connect Your Gmail')).toBeInTheDocument();
    });

    it('displays privacy note about data staying private', () => {
      render(<GmailOnboarding />);

      expect(screen.getByText('Your data stays private')).toBeInTheDocument();
    });

    it('explains data access scope', () => {
      render(<GmailOnboarding />);

      expect(screen.getByText(/only reads email headers/i)).toBeInTheDocument();
    });

    it('shows the Connect Gmail button', () => {
      render(<GmailOnboarding />);

      expect(screen.getByTestId('gmail-connect-button')).toBeInTheDocument();
      expect(screen.getByText('Connect Gmail')).toBeInTheDocument();
    });

    it('shows Back to Welcome link', () => {
      render(<GmailOnboarding />);

      expect(screen.getByText('Back to Welcome')).toBeInTheDocument();
    });

    it('calls updateStep(1) on mount to track onboarding progress', () => {
      render(<GmailOnboarding />);

      expect(mockUpdateStep).toHaveBeenCalledWith(1);
    });
  });

  // ── AC2: OAuth connection ────────────────────────────────────────────────

  describe('AC2: OAuth connection via gmail:startOAuth', () => {
    it('shows connecting state when Connect Gmail is clicked', async () => {
      // Make startOAuth hang (never resolve)
      stubInvokeWithGrantedConsent(() => new Promise(() => {}));

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-connecting')
        ).toBeInTheDocument();
      });

      expect(screen.getByText('Connecting to Gmail...')).toBeInTheDocument();
    });

    it('triggers gmail:startOAuth via window.kg.invoke', async () => {
      stubInvokeWithGrantedConsent(() => new Promise(() => {}));

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(window.kg.invoke).toHaveBeenCalledWith('gmail:startOAuth', {});
      });
    });

    it('shows cancel button during connecting state', async () => {
      stubInvokeWithGrantedConsent(() => new Promise(() => {}));

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByTestId('gmail-cancel-button')).toBeInTheDocument();
      });
    });

    it('returns to explanation step when cancel is clicked', async () => {
      stubInvokeWithGrantedConsent(() => new Promise(() => {}));

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-connecting')
        ).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-cancel-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-explanation')
        ).toBeInTheDocument();
      });
    });
  });

  // ── AC3: Contact discovery progress with real-time count ─────────────────

  describe('AC3: Contact discovery progress with real-time count', () => {
    it('transitions to discovery step after OAuth + status poll shows connected', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      expect(
        screen.getByTestId('gmail-onboarding-discovery')
      ).toBeInTheDocument();
    }, 10000);

    it('displays scanning message during discovery', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      expect(screen.getByText('Discovering Your Contacts')).toBeInTheDocument();
    }, 10000);

    it('subscribes to gmailScan.onProgress for real-time updates', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      expect(window.kg.gmailScan.onProgress).toHaveBeenCalled();
    }, 10000);

    it('updates contact count in real-time from progress events', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      // Simulate progress event with discovered contacts
      act(() => {
        capturedProgressCallback!({
          status: 'scanning',
          discoveredContacts: 7,
          scannedEmails: 100,
        });
      });

      // Check the real-time count is displayed
      expect(screen.getByText('7')).toBeInTheDocument();
    }, 10000);
  });

  // ── AC4: Discovery completion summary ────────────────────────────────────

  describe('AC4: Discovery completion summary with contact/company breakdown', () => {
    it('transitions to summary after scan completes', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      // Simulate scan completion
      await act(async () => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });
    }, 10000);

    it('displays contact count in summary', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      await act(async () => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });

      // Component displays max(discoveredContacts: 15, suggestions_created: 12) = 15
      // — the live discovery counter is preserved when suggestions_created is lower
      // (e.g. duplicates filtered, race with cancel). See GmailOnboarding.tsx.
      expect(screen.getByText('15')).toBeInTheDocument();
      expect(screen.getByText('Contacts Found')).toBeInTheDocument();
      expect(screen.getByText('Companies Found')).toBeInTheDocument();
    }, 10000);

    it('shows Continue button in summary', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      await act(async () => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      await waitFor(() => {
        expect(screen.getByTestId('gmail-continue-button')).toBeInTheDocument();
      });

      expect(screen.getByText('Review Suggestions')).toBeInTheDocument();
    }, 10000);

    it('completes onboarding and navigates to suggestions on Continue', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      await act(async () => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      await waitFor(() => {
        expect(screen.getByTestId('gmail-continue-button')).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-continue-button'));
      });

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigateClassic).toHaveBeenCalledWith('/suggestions');
    }, 10000);
  });

  // ── AC5: Error handling ──────────────────────────────────────────────────

  describe('AC5: Error handling with retry/skip/try-manual options', () => {
    it('shows error state when OAuth fails', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth denied' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-error')
        ).toBeInTheDocument();
      });

      expect(screen.getByText('Connection Failed')).toBeInTheDocument();
      expect(screen.getByText('OAuth denied')).toBeInTheDocument();
    });

    it('shows error state when OAuth throws', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.reject(new Error('Network error'))
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-error')
        ).toBeInTheDocument();
      });
    });

    it('displays Retry button in error state', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Retry')).toBeInTheDocument();
      });
    });

    it('displays Try Manual Instead button in error state', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Try Manual Instead')).toBeInTheDocument();
      });
    });

    it('displays Skip button in error state', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Skip')).toBeInTheDocument();
      });
    });

    it('navigates to manual onboarding on Try Manual Instead click', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Try Manual Instead')).toBeInTheDocument();
      });

      fireEvent.click(screen.getByText('Try Manual Instead'));

      expect(mockNavigate).toHaveBeenCalledWith('/onboarding/manual');
    });

    it('completes onboarding and navigates to dashboard on Skip click', async () => {
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Skip')).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByText('Skip'));
      });

      await waitFor(() => {
        expect(mockCompleteOnboarding).toHaveBeenCalled();
      });
      expect(mockNavigateClassic).toHaveBeenCalledWith('/dashboard');
    });

    it('retries OAuth when Retry is clicked from error state', async () => {
      let startOAuthAttempts = 0;
      stubInvokeWithGrantedConsent((channel) => {
        if (channel !== 'gmail:startOAuth')
          return Promise.resolve({ success: true });
        startOAuthAttempts += 1;
        // First attempt fails; the retry hangs so the connecting step sticks.
        return startOAuthAttempts === 1
          ? Promise.resolve({ success: false, error: 'OAuth failed' })
          : new Promise(() => {});
      });

      render(<GmailOnboarding />);

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      await waitFor(() => {
        expect(screen.getByText('Retry')).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByText('Retry'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-connecting')
        ).toBeInTheDocument();
      });

      // OAuth attempted twice (initial + retry), consent reads excluded
      expect(startOAuthCallCount()).toBe(2);
    });

    it('shows error from scan progress error event', async () => {
      render(<GmailOnboarding />);

      await driveToDiscovery();

      await waitFor(() => {
        expect(capturedProgressCallback).not.toBeNull();
      });

      act(() => {
        capturedProgressCallback!({
          status: 'error',
          errorMessage: 'Rate limit exceeded',
          discoveredContacts: 0,
          scannedEmails: 0,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-error')
        ).toBeInTheDocument();
      });

      expect(screen.getByText('Rate limit exceeded')).toBeInTheDocument();
    }, 10000);
  });

  // ── DW-202: consent-stopped discovery scan ───────────────────────────────

  describe('DW-202: a consent-stopped discovery scan', () => {
    const RAW = 'Consent for Gmail is missing or has been withdrawn';
    const CONSENT_REQUIRED_COPY =
      'Consent for this integration is missing or no longer given. Allow it in Manage consent to continue.';
    const CONSENT_UNAVAILABLE_COPY =
      'Access is paused because consent for this integration could not be read. Use Manage consent to allow or revoke it.';

    /**
     * Emit a backend `gmail:scan:progress` payload through the real preload
     * transform, so the snake_case `error_code` must survive the bridge.
     */
    function emitBackendProgress(raw: Record<string, unknown>) {
      expect(capturedProgressCallback).not.toBeNull();
      act(() => {
        capturedProgressCallback!(transformScanProgressFromBackend(raw));
      });
    }

    function consentStopped(code: string) {
      return {
        status: 'error',
        total_emails: 120,
        scanned_emails: 40,
        discovered_contacts: 0,
        duplicates_skipped: 0,
        started_at: '2026-10-16T08:00:00.000Z',
        error_message: RAW,
        error_code: code,
      };
    }

    function grantCalls() {
      return (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.filter(
        ([channel]) => channel === 'kg:privacy:grantConsent'
      );
    }

    it.each([
      ['CONSENT_REQUIRED', CONSENT_REQUIRED_COPY],
      ['CONSENT_UNAVAILABLE', CONSENT_UNAVAILABLE_COPY],
    ])(
      '%s: translated consent copy, no raw message, Manage consent CTA, actions kept',
      async (code, copy) => {
        render(<GmailOnboarding />);
        await driveToDiscovery();

        emitBackendProgress(consentStopped(code));

        expect(
          await screen.findByTestId('gmail-onboarding-error')
        ).toBeInTheDocument();
        expect(screen.getByText(copy)).toBeInTheDocument();
        expect(screen.queryByText(RAW)).not.toBeInTheDocument();
        expect(
          screen.getByTestId('gmail-scan-manage-consent')
        ).toHaveTextContent('Manage consent');
        expect(screen.getByText('Retry')).toBeInTheDocument();
        expect(screen.getByText('Try Manual Instead')).toBeInTheDocument();
        expect(screen.getByText('Skip')).toBeInTheDocument();
      },
      10000
    );

    it('Manage consent reveals the Gmail consent row; Allow grants without OAuth or a rescan', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();
      stubInvokeWithGrantedConsent((channel) => {
        if (channel === 'kg:privacy:getConsents') {
          return Promise.resolve({
            success: true,
            data: [
              {
                integration_type: 'gmail',
                granted: false,
                scopes: [],
                granted_at: null,
                revoked_at: '2026-10-01T00:00:00Z',
                source: 'user_granted',
              },
            ],
          });
        }
        // The disclosure dialog only enables Allow once the manifest loads.
        if (channel === 'kg:privacy:getIntegrationManifest') {
          const field = { label_key: 'x.label', description_key: 'x.desc' };
          return Promise.resolve({
            success: true,
            data: {
              integration_type: 'gmail',
              display_name_key: 'x.name',
              summary_key: 'x.summary',
              sync_direction: 'read_only',
              sync_direction_key: 'x.direction',
              accessed_data: [field],
              not_accessed_data: [field],
              data_flow_description_key: 'x.flow',
              learn_more_content_key: 'x.more',
            },
          });
        }
        return Promise.resolve({ success: true });
      });
      const oauthStartsBefore = startOAuthCallCount();
      const scanStartsBefore = (
        window.kg.gmailScan.start as ReturnType<typeof vi.fn>
      ).mock.calls.length;

      emitBackendProgress(consentStopped('CONSENT_REQUIRED'));
      const cta = await screen.findByTestId('gmail-scan-manage-consent');
      expect(cta).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(cta);

      expect(cta).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByTestId('integration-consent-row')).toBeInTheDocument();
      const review = await screen.findByTestId(
        'integration-consent-review-and-allow'
      );
      await waitFor(() => expect(review).not.toBeDisabled());
      fireEvent.click(review);
      const allow = await screen.findByTestId('integration-consent-allow');
      await waitFor(() => expect(allow).not.toBeDisabled());
      await act(async () => {
        fireEvent.click(allow);
      });

      await waitFor(() => expect(grantCalls()).toHaveLength(1));
      expect(grantCalls()[0][1]).toEqual(
        expect.objectContaining({ integration_type: 'gmail' })
      );
      expect(startOAuthCallCount()).toBe(oauthStartsBefore);
      expect(
        (window.kg.gmailScan.start as ReturnType<typeof vi.fn>).mock.calls
      ).toHaveLength(scanStartsBefore);
      expect(screen.getByTestId('gmail-onboarding-error')).toBeInTheDocument();
    }, 10000);

    it('a consent stop after Cancel does not put the CTA on a later OAuth failure', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();
      emitBackendProgress({
        ...consentStopped('CONSENT_REQUIRED'),
        status: 'scanning',
      });
      fireEvent.click(
        await screen.findByTestId('gmail-discovery-cancel-button')
      );
      expect(
        await screen.findByTestId('gmail-onboarding-summary')
      ).toBeInTheDocument();

      // The cancelled scan's consent stop still lands on the live listener.
      emitBackendProgress(consentStopped('CONSENT_REQUIRED'));
      await screen.findByTestId('gmail-scan-manage-consent');

      // Retry from the summary step → explanation → Connect → OAuth fails.
      fireEvent.click(screen.getByText('Retry'));
      stubInvokeWithGrantedConsent(() =>
        Promise.resolve({ success: false, error: 'OAuth failed' })
      );
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      expect(await screen.findByText('OAuth failed')).toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-scan-manage-consent')
      ).not.toBeInTheDocument();
    }, 10000);

    it('Retry restarts discovery and drops the CTA', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();
      emitBackendProgress(consentStopped('CONSENT_REQUIRED'));
      await screen.findByTestId('gmail-scan-manage-consent');

      await act(async () => {
        fireEvent.click(screen.getByText('Retry'));
      });

      expect(window.kg.gmailScan.start).toHaveBeenCalledTimes(2);
      expect(
        screen.getByTestId('gmail-onboarding-discovery')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-scan-manage-consent')
      ).not.toBeInTheDocument();

      // The retried scan fails for another reason: plain error, no CTA.
      emitBackendProgress({
        ...consentStopped('CONSENT_REQUIRED'),
        error_code: undefined,
        error_message: 'Rate limit exceeded',
      });
      expect(
        await screen.findByText('Rate limit exceeded')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-scan-manage-consent')
      ).not.toBeInTheDocument();
    }, 10000);

    it.each([
      ['a raw message', 'Rate limit exceeded', 'Rate limit exceeded'],
      [
        'no message',
        undefined,
        'Something went wrong while connecting to Gmail. Please try again.',
      ],
    ])(
      'a non-consent scan error with %s keeps today’s text and shows no CTA',
      async (_label, errorMessage, expected) => {
        render(<GmailOnboarding />);
        await driveToDiscovery();

        emitBackendProgress({
          ...consentStopped('RATE_LIMITED'),
          error_message: errorMessage,
        });

        expect(await screen.findByText(expected)).toBeInTheDocument();
        expect(
          screen.queryByTestId('gmail-scan-manage-consent')
        ).not.toBeInTheDocument();
      },
      10000
    );
  });

  // ── DW-201: loopback OAuth failure ───────────────────────────────────────

  describe('DW-201: a failed loopback attempt ends the connecting step', () => {
    /** startOAuth resolves attempt `abc`; status keeps reporting pending. */
    function stubPendingAttempt() {
      stubInvokeWithGrantedConsent((channel) => {
        if (channel === 'gmail:startOAuth') {
          return Promise.resolve({
            success: true,
            data: { auth_url: 'https://accounts.google.com/...', state: 'abc' },
          });
        }
        if (channel === 'gmail:getStatus') {
          return Promise.resolve({
            success: true,
            data: { connected: false, authenticated: false },
          });
        }
        return Promise.resolve({ success: true });
      });
    }

    function statusPollCount(): number {
      return (window.kg.invoke as ReturnType<typeof vi.fn>).mock.calls.filter(
        ([channel]) => channel === 'gmail:getStatus'
      ).length;
    }

    beforeEach(() => {
      resetGmailOAuthCompletionStore();
      stubPendingAttempt();
    });

    it('stops polling and shows the error panel for the active attempt', async () => {
      render(<GmailOnboarding />);
      vi.useFakeTimers({ now: Date.now() });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(statusPollCount()).toBe(1);

      act(() => {
        publishGmailOAuthFailure({
          integrationId: 'gmail-1',
          oauthAttemptId: 'abc',
          error: 'Gmail authorization was not completed (access_denied)',
        });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      vi.useRealTimers();

      expect(statusPollCount()).toBe(1);
      expect(screen.getByTestId('gmail-onboarding-error')).toBeInTheDocument();
      // Translated copy only — never the main-process English `error`.
      expect(
        screen.getByText(
          'Something went wrong while connecting to Gmail. Please try again.'
        )
      ).toBeInTheDocument();
      expect(
        screen.queryByText(
          'Gmail authorization was not completed (access_denied)'
        )
      ).not.toBeInTheDocument();
    });

    it('a failure that arrives before startOAuth resolves still ends the step (PR #966)', async () => {
      stubInvokeWithGrantedConsent((channel) => {
        if (channel === 'gmail:startOAuth') {
          // The loopback attempt times out before the start IPC resolves.
          publishGmailOAuthFailure({
            integrationId: 'gmail-1',
            oauthAttemptId: 'abc',
            error: 'Gmail authorization timed out before Google answered',
            code: 'TIMEOUT',
          });
          return Promise.resolve({
            success: true,
            data: { auth_url: 'https://accounts.google.com/...', state: 'abc' },
          });
        }
        if (channel === 'gmail:getStatus') {
          return Promise.resolve({
            success: true,
            data: { connected: false, authenticated: false },
          });
        }
        return Promise.resolve({ success: true });
      });
      render(<GmailOnboarding />);
      vi.useFakeTimers({ now: Date.now() });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      vi.useRealTimers();

      expect(statusPollCount()).toBe(0);
      expect(screen.getByTestId('gmail-onboarding-error')).toBeInTheDocument();
      expect(
        screen.getByText(
          'The sign-in was not completed in time. Try connecting again.'
        )
      ).toBeInTheDocument();
    });

    it('a stale failure for the active attempt stops polling without the error panel (PR #966)', async () => {
      render(<GmailOnboarding />);
      vi.useFakeTimers({ now: Date.now() });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(statusPollCount()).toBe(1);

      act(() => {
        publishGmailOAuthFailure({
          integrationId: 'gmail-1',
          oauthAttemptId: 'abc',
          error: 'Gmail authorization was replaced by a newer attempt',
          stale: true,
        });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      vi.useRealTimers();

      expect(statusPollCount()).toBe(1);
      expect(screen.queryByTestId('gmail-onboarding-error')).toBeNull();
    });

    it('a stale failure replayed before startOAuth resolves starts no poll and shows no error (PR #966)', async () => {
      stubInvokeWithGrantedConsent((channel) => {
        if (channel === 'gmail:startOAuth') {
          publishGmailOAuthFailure({
            integrationId: 'gmail-1',
            oauthAttemptId: 'abc',
            error: 'cancelled',
            stale: true,
          });
          return Promise.resolve({
            success: true,
            data: { auth_url: 'https://accounts.google.com/...', state: 'abc' },
          });
        }
        return Promise.resolve({ success: true });
      });
      render(<GmailOnboarding />);
      vi.useFakeTimers({ now: Date.now() });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(6000);
      });
      vi.useRealTimers();

      expect(statusPollCount()).toBe(0);
      expect(screen.queryByTestId('gmail-onboarding-error')).toBeNull();
    });

    it('shows the translated consent copy for a consent refusal', async () => {
      render(<GmailOnboarding />);
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      act(() => {
        publishGmailOAuthFailure({
          integrationId: 'gmail-1',
          oauthAttemptId: 'abc',
          error: 'Consent for Gmail is missing or has been withdrawn',
          code: 'CONSENT_REQUIRED',
        });
      });

      await waitFor(() => {
        expect(
          screen.getByText(
            'Consent for this integration is missing or no longer given. Allow it in Manage consent to continue.'
          )
        ).toBeInTheDocument();
      });
      // DW-202: the Manage consent CTA belongs to a consent-stopped scan only.
      expect(
        screen.queryByTestId('gmail-scan-manage-consent')
      ).not.toBeInTheDocument();
    });

    it('ignores a failure for an attempt the user cancelled', async () => {
      render(<GmailOnboarding />);
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-cancel-button'));
      });

      act(() => {
        publishGmailOAuthFailure({
          integrationId: 'gmail-1',
          oauthAttemptId: 'abc',
          error: 'Gmail authorization was not completed (access_denied)',
        });
      });

      expect(
        screen.getByTestId('gmail-onboarding-explanation')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-onboarding-error')
      ).not.toBeInTheDocument();
    });

    it('ignores a failure for any other attempt', async () => {
      render(<GmailOnboarding />);
      vi.useFakeTimers({ now: Date.now() });
      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-connect-button'));
      });

      act(() => {
        publishGmailOAuthFailure({
          integrationId: 'gmail-1',
          oauthAttemptId: 'another-attempt',
          error: 'denied elsewhere',
        });
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(4000);
      });
      vi.useRealTimers();

      expect(statusPollCount()).toBe(2);
      expect(
        screen.getByTestId('gmail-onboarding-connecting')
      ).toBeInTheDocument();
      expect(
        screen.queryByTestId('gmail-onboarding-error')
      ).not.toBeInTheDocument();
    });
  });

  // ── Navigation ───────────────────────────────────────────────────────────

  describe('Navigation', () => {
    it('navigates back to welcome when back link is clicked', () => {
      render(<GmailOnboarding />);

      fireEvent.click(screen.getByText('Back to Welcome'));

      expect(mockNavigate).toHaveBeenCalledWith('/welcome');
    });
  });
});
