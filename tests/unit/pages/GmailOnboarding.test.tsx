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
            'Access stopped because consent was withdrawn. Restore consent to resume sync.'
          )
        ).toBeInTheDocument();
      });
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
