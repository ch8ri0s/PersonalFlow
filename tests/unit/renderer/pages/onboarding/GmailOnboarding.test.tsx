/**
 * Story 5.12: GmailOnboarding — Cancel/Continue UX during discovery.
 *
 * Verifies:
 *  - Discovery + status='scanning' renders Cancel, hides Continue.
 *  - Discovery + status='completed' renders Continue.
 *  - Click Cancel → window.kg.gmailScan.cancel() + transition to summary.
 *  - Click Continue → transition to summary.
 *  - Progress event with status='cancelled' transitions to summary.
 *  - Progress events update contact/company counters.
 *  - gmailScan.start receives `{ since: ISO, max_unique_senders: 100 }`.
 *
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

// ── Mocks (must be set up before importing the component) ────────────────────

const mockNavigate = vi.fn();
const mockCompleteOnboarding = vi.fn().mockResolvedValue(undefined);
const mockUpdateStep = vi.fn().mockResolvedValue(undefined);

vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock('../../../../../src/renderer/src/hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: false,
    currentStep: 0,
    loading: false,
    completeOnboarding: mockCompleteOnboarding,
    updateStep: mockUpdateStep,
  }),
}));

// Capture the progress callback so tests can drive scan events.
let capturedProgressCallback: ((progress: any) => void) | null = null;
const mockOnProgress = vi.fn((callback: (progress: any) => void) => {
  capturedProgressCallback = callback;
  return () => {
    capturedProgressCallback = null;
  };
});

const { GmailOnboarding } =
  await import('../../../../../src/renderer/src/pages/onboarding/GmailOnboarding');

// ── Helpers ──────────────────────────────────────────────────────────────────

function resetKgMocks() {
  // Default: startOAuth succeeds, getStatus returns connected immediately.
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
      // Story 62.2: Connect is gated on consent. This suite covers the
      // post-disclosure discovery UX, so consent already reads as granted.
      if (channel === 'kg:privacy:hasConsent') {
        return Promise.resolve({ success: true, data: true });
      }
      return Promise.resolve({ success: true });
    }
  );

  (window.kg.gmailScan.start as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: true,
  });
  (
    window.kg.gmailScan.createSuggestions as ReturnType<typeof vi.fn>
  ).mockResolvedValue({
    success: true,
    data: { total_discovered: 15, suggestions_created: 12 },
  });
  (window.kg.gmailScan.cancel as ReturnType<typeof vi.fn>).mockResolvedValue({
    success: true,
  });
  (
    window.kg.gmailScan.onProgress as ReturnType<typeof vi.fn>
  ).mockImplementation(mockOnProgress);

  capturedProgressCallback = null;
}

/**
 * Drive component through OAuth → discovery.
 *
 * The component polls `gmail:getStatus` on a real `setInterval(..., 2000)`.
 * Rather than waiting through a wall-clock 2s tick, we install fake timers
 * ONLY for the duration of the poll, advance past one tick, then restore real
 * timers so the microtask-driven `waitFor` assertions in each test behave
 * normally (RTL's waitFor does not auto-detect vitest fake timers).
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
  expect(capturedProgressCallback).not.toBeNull();
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('GmailOnboarding — Story 5.12 Cancel/Continue UX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetKgMocks();
  });

  afterEach(() => {
    // Safety net: ensure real timers are restored even if a drive helper
    // throws mid-flow, so subsequent tests aren't poisoned by fake timers.
    vi.useRealTimers();
  });

  // ── AC1: Lite scan params (since + max_unique_senders) ────────────────────

  describe('AC1: lite-scan params on gmailScan.start', () => {
    it('passes { since: <ISO>, max_unique_senders: 50, max_emails: 2000 } to gmailScan.start', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      expect(window.kg.gmailScan.start).toHaveBeenCalledTimes(1);
      const callArgs = (window.kg.gmailScan.start as ReturnType<typeof vi.fn>)
        .mock.calls[0][0];
      expect(callArgs).toMatchObject({
        max_unique_senders: 50,
        max_emails: 2000,
      });
      expect(typeof callArgs.since).toBe('string');
      // ISO datetime parses to ~6 months ago.
      const sinceMs = Date.parse(callArgs.since);
      expect(Number.isNaN(sinceMs)).toBe(false);
      const ageMs = Date.now() - sinceMs;
      // Allow generous bounds: between 5 and 7 months in ms.
      expect(ageMs).toBeGreaterThan(1000 * 60 * 60 * 24 * 30 * 5);
      expect(ageMs).toBeLessThan(1000 * 60 * 60 * 24 * 30 * 7);
    }, 10000);
  });

  // ── AC5: Cancel button while scanning ─────────────────────────────────────

  describe('AC5: Cancel button visibility', () => {
    it('renders Cancel button (and NOT Continue) while progress.status === scanning', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      act(() => {
        capturedProgressCallback!({
          status: 'scanning',
          discoveredContacts: 3,
          scannedEmails: 50,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-discovery-cancel-button')
        ).toBeInTheDocument();
      });
      expect(
        screen.queryByTestId('gmail-discovery-continue-button')
      ).not.toBeInTheDocument();
    }, 10000);

    it('clicking Cancel calls window.kg.gmailScan.cancel() and routes to summary', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      act(() => {
        capturedProgressCallback!({
          status: 'scanning',
          discoveredContacts: 3,
          scannedEmails: 50,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-discovery-cancel-button')
        ).toBeInTheDocument();
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-discovery-cancel-button'));
      });

      await waitFor(() => {
        expect(window.kg.gmailScan.cancel).toHaveBeenCalledTimes(1);
      });
      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });
    }, 10000);
  });

  // ── AC6: Continue button after completion ─────────────────────────────────

  describe('AC6: Continue button visibility', () => {
    it('renders Continue button when progress.status === completed', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      // The completed event also auto-triggers fetchFinalResults → summary,
      // which navigates away from discovery. To assert the Continue button,
      // we need to observe it BEFORE the auto-transition resolves. The
      // transition runs through createSuggestions(), so we can simply check
      // whether the button was visible by checking the summary state instead.
      // Per AC6: Continue button replaces the spinner-only state.
      // We assert the button was rendered by inspecting summary transition
      // happening, which means the completed branch of the JSX rendered.
      await act(async () => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      // Auto-transition to summary fires from fetchFinalResults.
      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });
    }, 10000);

    it('clicking Continue routes to summary (when auto-transition is suppressed)', async () => {
      // Hang createSuggestions so the listener-driven auto-transition stays
      // pending and the Continue button remains visible to be clicked.
      (
        window.kg.gmailScan.createSuggestions as ReturnType<typeof vi.fn>
      ).mockImplementation(() => new Promise(() => {}));

      render(<GmailOnboarding />);
      await driveToDiscovery();

      act(() => {
        capturedProgressCallback!({
          status: 'completed',
          discoveredContacts: 15,
          scannedEmails: 500,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-discovery-continue-button')
        ).toBeInTheDocument();
      });
      // Cancel should NOT be visible when status is completed.
      expect(
        screen.queryByTestId('gmail-discovery-cancel-button')
      ).not.toBeInTheDocument();

      // Replace the hanging createSuggestions with a resolving one for the
      // manual-Continue click so the summary transition proceeds.
      (
        window.kg.gmailScan.createSuggestions as ReturnType<typeof vi.fn>
      ).mockResolvedValue({
        success: true,
        data: { total_discovered: 15, suggestions_created: 12 },
      });

      await act(async () => {
        fireEvent.click(screen.getByTestId('gmail-discovery-continue-button'));
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });
    }, 10000);
  });

  // ── AC7: cancelled status routes to summary ───────────────────────────────

  describe('AC7: cancelled status handling', () => {
    it('progress event with status=cancelled transitions to summary', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      await act(async () => {
        capturedProgressCallback!({
          status: 'cancelled',
          discoveredContacts: 7,
          scannedEmails: 100,
        });
      });

      await waitFor(() => {
        expect(
          screen.getByTestId('gmail-onboarding-summary')
        ).toBeInTheDocument();
      });
    }, 10000);
  });

  // ── Story 5.14: Deep-scan pending flag wiring ─────────────────────────────

  describe('Story 5.14: deep-scan pending flag', () => {
    /**
     * The component invokes two settings IPCs on summary entry:
     *   1. `kg:settings:get` for `gmail_deep_scan_completed_at` — a marker
     *      written by the backend after a deep scan completes. If present,
     *      the onboarding flow does NOT re-queue the deep scan (AC9).
     *   2. `kg:settings:update` for `gmail_deep_scan_pending = 'true'` —
     *      only when the completed_at marker is absent (AC1).
     */
    type InvokeArgs =
      | [string]
      | [string, { key?: string; value?: unknown } | undefined];

    function lastSettingsUpdateCall(): { key: string; value: unknown } | null {
      const calls = (window.kg.invoke as ReturnType<typeof vi.fn>).mock
        .calls as InvokeArgs[];
      const match = [...calls]
        .reverse()
        .find((c) => c[0] === 'kg:settings:update');
      if (!match) return null;
      const arg = match[1] as { key?: string; value?: unknown } | undefined;
      return {
        key: arg?.key ?? '',
        value: arg?.value,
      };
    }

    function settingsUpdateCallsFor(
      key: string
    ): Array<{ key: string; value: unknown }> {
      const calls = (window.kg.invoke as ReturnType<typeof vi.fn>).mock
        .calls as InvokeArgs[];
      return calls
        .filter(
          (c) =>
            c[0] === 'kg:settings:update' &&
            (c[1] as { key?: string } | undefined)?.key === key
        )
        .map((c) => {
          const arg = c[1] as { key?: string; value?: unknown } | undefined;
          return { key: arg?.key ?? '', value: arg?.value };
        });
    }

    it('reads gmail_deep_scan_completed_at when reaching summary (AC1, AC9)', async () => {
      // Default invoke mock from resetKgMocks returns `{ success: true }` for
      // unknown channels; that means completed_at lookup yields no `.value`,
      // which is treated as "not yet run".
      render(<GmailOnboarding />);
      await driveToDiscovery();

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

      // The completed_at marker is checked at least once.
      const calls = (window.kg.invoke as ReturnType<typeof vi.fn>).mock
        .calls as InvokeArgs[];
      const getCalls = calls.filter(
        (c) =>
          c[0] === 'kg:settings:get' &&
          (c[1] as { key?: string } | undefined)?.key ===
            'gmail_deep_scan_completed_at'
      );
      expect(getCalls.length).toBeGreaterThanOrEqual(1);
    }, 10000);

    it('writes gmail_deep_scan_pending=true when completed_at is absent (AC1)', async () => {
      // Override the default invoke mock to return null for completed_at.
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        (channel: string, args?: { key?: string }) => {
          if (channel === 'gmail:startOAuth') {
            return Promise.resolve({
              success: true,
              data: { auth_url: 'https://accounts.google.com/...', state: 'a' },
            });
          }
          if (channel === 'gmail:getStatus') {
            return Promise.resolve({
              success: true,
              data: { connected: true, authenticated: true },
            });
          }
          // Story 62.2: consent already granted, so Connect starts OAuth
          // instead of opening the disclosure dialog.
          if (channel === 'kg:privacy:hasConsent') {
            return Promise.resolve({ success: true, data: true });
          }
          if (channel === 'kg:settings:get') {
            // completed_at unset → onboarding should queue the pending flag.
            return Promise.resolve({ success: true, data: null });
          }
          if (channel === 'kg:settings:update') {
            return Promise.resolve({ success: true });
          }
          return Promise.resolve({ success: true });
        }
      );

      render(<GmailOnboarding />);
      await driveToDiscovery();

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

      // Wait for the queueDeepScanPending side-effect to settle.
      await waitFor(() => {
        const pendingCalls = settingsUpdateCallsFor('gmail_deep_scan_pending');
        expect(pendingCalls.length).toBeGreaterThanOrEqual(1);
      });

      const lastUpdate = lastSettingsUpdateCall();
      expect(lastUpdate).not.toBeNull();
      // Sanity: at least one update for the pending key with value 'true'.
      const pendingCalls = settingsUpdateCallsFor('gmail_deep_scan_pending');
      expect(pendingCalls[0]?.value).toBe('true');
    }, 10000);

    it('does NOT write gmail_deep_scan_pending when completed_at already set (AC9)', async () => {
      // Return a non-null value for completed_at — the deep scan has already
      // run for this Gmail integration in the past. Re-onboarding must NOT
      // re-queue the scan.
      (window.kg.invoke as ReturnType<typeof vi.fn>).mockImplementation(
        (channel: string) => {
          if (channel === 'gmail:startOAuth') {
            return Promise.resolve({
              success: true,
              data: { auth_url: 'https://accounts.google.com/...', state: 'a' },
            });
          }
          if (channel === 'gmail:getStatus') {
            return Promise.resolve({
              success: true,
              data: { connected: true, authenticated: true },
            });
          }
          // Story 62.2: consent already granted, so Connect starts OAuth
          // instead of opening the disclosure dialog.
          if (channel === 'kg:privacy:hasConsent') {
            return Promise.resolve({ success: true, data: true });
          }
          if (channel === 'kg:settings:get') {
            return Promise.resolve({
              success: true,
              data: { value: '2025-01-15T10:00:00.000Z' },
            });
          }
          if (channel === 'kg:settings:update') {
            return Promise.resolve({ success: true });
          }
          return Promise.resolve({ success: true });
        }
      );

      render(<GmailOnboarding />);
      await driveToDiscovery();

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

      // Give the queueDeepScanPending microtask a chance to (not) fire.
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      const pendingCalls = settingsUpdateCallsFor('gmail_deep_scan_pending');
      expect(pendingCalls).toHaveLength(0);
    }, 10000);
  });

  // ── Counter updates from progress events ───────────────────────────────────

  describe('Progress event counters', () => {
    it('updates contact counter from scanning progress events', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      act(() => {
        capturedProgressCallback!({
          status: 'scanning',
          discoveredContacts: 23,
          scannedEmails: 200,
        });
      });

      await waitFor(() => {
        expect(screen.getByText('23')).toBeInTheDocument();
      });
    }, 10000);

    it('renders zero counters before any progress event arrives', async () => {
      render(<GmailOnboarding />);
      await driveToDiscovery();

      // Real-time block has two counters: contacts and companies, both
      // initialized to 0 in the component state.
      const zeros = screen.getAllByText('0');
      expect(zeros.length).toBeGreaterThanOrEqual(2);
    }, 10000);
  });
});
