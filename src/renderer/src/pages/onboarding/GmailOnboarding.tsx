// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, Shield, Users, Building2, ArrowLeft } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useUIStore } from '../../stores/uiStore';
import { gmailClient, settingsClient } from '../../ipc/clients';
import { useConsentGatedConnect } from '../../hooks/privacy/useConsentGatedConnect';
import { pollOAuthStatus } from './gmailOAuthPolling';
import {
  getPublishedGmailOAuthFailure,
  subscribeToGmailOAuthFailure,
  type GmailOAuthFailure,
} from '../../hooks/app/gmailOAuthCompletionStore';
import {
  consentRefusalMessage,
  oauthFailureMessage,
} from '../../utils/consentRefusalMessage';
import {
  GmailOnboardingErrorPanel,
  GmailOnboardingSummaryPanel,
  type DiscoveryResults,
} from './GmailOnboardingPanels';

/** Wizard step identifiers */
type WizardStep = 'explanation' | 'connecting' | 'discovery' | 'summary';

/**
 * Story 5.12: Minimal subset of GmailScanProgress (defined in
 * src/renderer/src/types/window.d.ts) used by the discovery step JSX
 * to drive Cancel vs. Continue button visibility. Kept local because
 * the ambient interface lives in a `.d.ts` with `export {}` and is
 * only re-exposed via `window.kg.gmailScan.onProgress` callback typing.
 */
interface LatestProgressState {
  status: 'idle' | 'scanning' | 'completed' | 'cancelled' | 'error';
  discoveredContacts?: number;
  errorMessage?: string;
  /** DW-202: consent refusal code when consent stopped the scan. */
  errorCode?: string;
}

/**
 * GmailOnboarding — Multi-step wizard for Gmail-based onboarding.
 * Renders OUTSIDE the AppShell (full-screen, no sidebar).
 *
 * Steps:
 *   1. explanation  — Privacy info + Connect CTA
 *   2. connecting   — OAuth in-progress spinner + cancel
 *   3. discovery    — Contact scanning progress with real-time count
 *   4. summary      — Results + Continue button
 *
 * Error state is handled via an overlay on any step.
 */
export const GmailOnboarding: React.FC = () => {
  const navigate = useNavigate();
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const { t } = useTranslation();
  const { completeOnboarding, updateStep } = useOnboarding();
  const { requestConnect, consentDialog } = useConsentGatedConnect();

  const [step, setStep] = useState<WizardStep>('explanation');
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<DiscoveryResults>({
    contactsFound: 0,
    companiesFound: 0,
  });
  // Story 5.12: Lift latest progress so the discovery JSX can branch
  // on status (Cancel button while 'scanning', Continue button on 'completed').
  const [latestProgress, setLatestProgress] =
    useState<LatestProgressState | null>(null);

  // Ref to track whether the component is still mounted (for async cleanup)
  const mountedRef = useRef(true);
  // Ref to track the progress unsubscribe function
  const unsubscribeRef = useRef<(() => void) | null>(null);
  // Ref to track the OAuth polling interval
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollInFlightRef = useRef(false);
  const activeOAuthAttemptRef = useRef<string | null>(null);
  const pollFailuresRef = useRef(0);

  useEffect(() => {
    // Mark onboarding step 1 (Gmail flow entered)
    updateStep(1);
    return () => {
      mountedRef.current = false;
      activeOAuthAttemptRef.current = null;
      // Clean up any progress listener on unmount
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
        unsubscribeRef.current = null;
      }
      // Clean up OAuth polling on unmount
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // DW-201: a denied, failed or timed-out loopback attempt this wizard is
  // waiting on stops the poll and shows the error panel.
  const showOAuthFailure = useCallback(
    (failure: GmailOAuthFailure) => {
      activeOAuthAttemptRef.current = null;
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      // A stale attempt (cancelled or replaced) stops waiting quietly.
      // `failure.error` is main-process English: show translated copy only.
      if (mountedRef.current && !failure.stale) {
        setError(
          oauthFailureMessage(failure.code, t) ??
            t('onboarding.gmail.error.message')
        );
      }
    },
    [t]
  );
  useEffect(
    () =>
      subscribeToGmailOAuthFailure((failure) => {
        if (failure.oauthAttemptId !== activeOAuthAttemptRef.current) return;
        showOAuthFailure(failure);
      }),
    [showOAuthFailure]
  );

  /**
   * Start the OAuth flow via gmail:startOAuth.
   * Opens Google consent in the system browser (RFC 8252).
   * Then polls gmail:getStatus to detect when the callback completes.
   */
  const startOAuthFlow = useCallback(async () => {
    setError(null);
    // DW-202: a stale consent-stopped scan must not put the CTA on an OAuth error.
    setLatestProgress(null);
    setStep('connecting');

    try {
      const authResult = await gmailClient.startOAuth();

      if (!authResult?.success || !authResult.data) {
        const message =
          typeof authResult?.error === 'string'
            ? authResult.error
            : t('onboarding.gmail.error.message');
        if (mountedRef.current) setError(message);
        throw new Error(message);
      }
      const oauthAttemptId = authResult.data.state;
      if (!oauthAttemptId.trim()) {
        throw new Error(t('onboarding.gmail.error.message'));
      }
      activeOAuthAttemptRef.current = oauthAttemptId;
      pollFailuresRef.current = 0;
      // The failure event can beat the start IPC's resolution: replay it.
      const earlyFailure = getPublishedGmailOAuthFailure(oauthAttemptId);
      if (earlyFailure) {
        showOAuthFailure(earlyFailure);
        return { oauthAttemptId };
      }

      // OAuth URL opened in system browser — poll until user completes consent
      if (mountedRef.current) {
        pollIntervalRef.current = setInterval(() => {
          if (!mountedRef.current) {
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            return;
          }
          void pollOAuthStatus({
            attemptId: oauthAttemptId,
            activeAttemptRef: activeOAuthAttemptRef,
            inFlightRef: pollInFlightRef,
            failureCountRef: pollFailuresRef,
            fallbackError: t('onboarding.gmail.error.message'),
            onConnected: () => {
              activeOAuthAttemptRef.current = null;
              if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              if (!mountedRef.current) return;
              setStep('discovery');
              startDiscovery().catch(() => {
                if (mountedRef.current) {
                  setError(t('onboarding.gmail.error.message'));
                }
              });
            },
            onFailure: (message) => {
              if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              if (mountedRef.current) setError(message);
            },
          });
        }, 2000);
      }
      return { oauthAttemptId };
    } catch (error) {
      if (!mountedRef.current) return;
      setError(
        error instanceof Error
          ? error.message
          : t('onboarding.gmail.error.message')
      );
      throw error;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, showOAuthFailure]);

  // Story 62.2 AC13: first-run activation goes through the same disclosure
  // gate as the Integrations card — otherwise 62.3's strict token gate would
  // brick every new user.
  const handleConnect = useCallback(
    () => requestConnect('gmail', startOAuthFlow),
    [requestConnect, startOAuthFlow]
  );

  /**
   * Start the Gmail contact discovery scan.
   * Uses gmailScan.start (Story 5.2 infrastructure) and listens
   * to progress events via gmailScan.onProgress.
   */
  const startDiscovery = useCallback(async () => {
    setError(null);
    // Story 5.12: Reset progress on (re)start so a retry doesn't render
    // a stale Continue button from a previous run.
    setLatestProgress(null);

    try {
      // Subscribe to progress updates
      if (unsubscribeRef.current) {
        unsubscribeRef.current();
      }

      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      unsubscribeRef.current = window.kg.gmailScan.onProgress((progress) => {
        if (!mountedRef.current) return;

        // Story 5.12: Lift latest progress to state so render can branch
        // on status for Cancel/Continue buttons.
        setLatestProgress({
          status: progress.status,
          discoveredContacts: progress.discoveredContacts,
          errorMessage: progress.errorMessage,
          errorCode: progress.errorCode,
        });

        setResults({
          contactsFound: progress.discoveredContacts || 0,
          companiesFound: progress.discoveredCompanies || 0,
        });

        if (
          progress.status === 'completed' ||
          progress.status === 'cancelled'
        ) {
          // Fetch final counts and transition to summary.
          // Story 5.12: 'cancelled' must route the same as 'completed' —
          // previously the listener ignored 'cancelled' and left the UI
          // stuck on the spinner.
          fetchFinalResults();
        } else if (progress.status === 'error') {
          // DW-202: a consent stop shows translated copy, never the raw English.
          setError(
            consentRefusalMessage(progress.errorCode, t) ??
              (progress.errorMessage || t('onboarding.gmail.error.message'))
          );
        }
      });

      // Story 5.12: Lite-scan params — bounded by FIRST of:
      //   • 6-month window (`since`)
      //   • 50 unique HUMAN senders (`max_unique_senders`, post-noise-classifier)
      //   • 2000 raw emails processed (`max_emails`) — runtime safety net for
      //     noise-heavy inboxes where the sender cap may take many pages to fire
      const sixMonthsAgoIso = new Date(
        Date.now() - 1000 * 60 * 60 * 24 * 30 * 6
      ).toISOString();

      // Trigger the scan
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const scanResult = await window.kg.gmailScan.start({
        since: sixMonthsAgoIso,
        max_unique_senders: 50,
        max_emails: 2000,
      });

      if (!mountedRef.current) return;

      if (!scanResult?.success) {
        setError(scanResult?.error || t('onboarding.gmail.error.message'));
      }
    } catch {
      if (!mountedRef.current) return;
      setError(t('onboarding.gmail.error.message'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  /**
   * Story 5.14: Mark Gmail-deep-scan as pending so the next AI dedup run
   * triggers a full-mailbox re-scan. We only set this on the very first
   * onboarding completion — `gmail_deep_scan_completed_at` is the marker
   * the backend writes once a deep scan has actually run, and we use its
   * absence to guard against re-onboarding (disconnect + reconnect)
   * re-queueing the deep scan unnecessarily.
   *
   * Best-effort: any error here is logged but does NOT block the user from
   * finishing onboarding. The pending flag is a nice-to-have UX hook, not
   * load-bearing for the rest of onboarding.
   */
  const queueDeepScanPending = useCallback(async () => {
    try {
      const completed = await settingsClient.get({
        key: 'gmail_deep_scan_completed_at',
      });
      const completedValue =
        completed.data &&
        typeof completed.data === 'object' &&
        'value' in completed.data
          ? (completed.data as { value?: unknown }).value
          : completed.data;
      if (completed?.success && completedValue) {
        // Already ran a deep scan once — don't re-queue.
        return;
      }
      await settingsClient.update({
        key: 'gmail_deep_scan_pending',
        value: 'true',
      });
    } catch (error) {
      // eslint-disable-next-line no-console -- best-effort, don't block onboarding
      console.warn('Failed to set gmail_deep_scan_pending flag:', error);
    }
  }, []);

  /**
   * Fetch final discovery results after scan completion.
   * Creates suggestions and gets final counts.
   */
  const fetchFinalResults = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const suggestionsResult = await window.kg.gmailScan.createSuggestions();

      if (!mountedRef.current) return;

      if (suggestionsResult?.success && suggestionsResult.data) {
        // Preserve the live discovery counter when `suggestions_created` is
        // lower (e.g. duplicate filtering, race with cancel, or pre-existing
        // suggestions). Showing 0 after the user just watched the count climb
        // to N reads as a regression.
        const created = suggestionsResult.data.suggestions_created || 0;
        setResults((prev) => ({
          contactsFound: Math.max(prev.contactsFound, created),
          companiesFound: prev.companiesFound, // derived from contacts
        }));
      }

      setStep('summary');
      queueDeepScanPending().catch(() => {});
    } catch {
      if (!mountedRef.current) return;
      // Still show summary even if suggestion creation fails
      setStep('summary');
      queueDeepScanPending().catch(() => {});
    }
  }, [queueDeepScanPending]);

  /**
   * Story 5.12: Cancel an in-progress discovery scan.
   *
   * UX: flip to summary IMMEDIATELY so the click feels responsive, then
   * fire-and-forget the cancel IPC + suggestion creation in the background.
   * Awaiting `createSuggestions()` (which iterates every discovered contact
   * through the pipeline) made the UI appear frozen for many seconds when a
   * noise-heavy inbox had buffered thousands of contacts before cancel.
   */
  const handleCancelDiscovery = useCallback(() => {
    setStep('summary');
    queueDeepScanPending().catch(() => {});
    (async () => {
      try {
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        await window.kg.gmailScan.cancel();
      } catch {
        // Best-effort — backend cancel may race with auto-completion.
      }
      try {
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
        const suggestionsResult = await window.kg.gmailScan.createSuggestions();
        if (
          mountedRef.current &&
          suggestionsResult?.success &&
          suggestionsResult.data
        ) {
          const created = suggestionsResult.data.suggestions_created || 0;
          setResults((prev) => ({
            contactsFound: Math.max(prev.contactsFound, created),
            companiesFound: prev.companiesFound,
          }));
        }
      } catch {
        // Suggestion creation failure must NOT bounce the user out of summary.
      }
    })().catch(() => {});
  }, [queueDeepScanPending]);

  /**
   * Story 5.12: User-driven transition from discovery to summary once the
   * scan has completed. The auto-transition via fetchFinalResults() still
   * runs from the progress listener; this button is the manual escape.
   */
  const handleContinueDiscovery = useCallback(() => {
    fetchFinalResults();
  }, [fetchFinalResults]);

  /** Cancel OAuth and return to explanation step */
  const handleCancelConnect = useCallback(() => {
    // A later denial in the still-open Google tab must not reopen the error.
    activeOAuthAttemptRef.current = null;
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    setStep('explanation');
    setError(null);
  }, []);

  /** Retry from error state */
  const handleRetry = useCallback(() => {
    setError(null);
    if (step === 'connecting') {
      handleConnect();
    } else if (step === 'discovery') {
      startDiscovery();
    } else {
      setStep('explanation');
    }
  }, [step, handleConnect, startDiscovery]);

  /** Navigate to manual onboarding */
  const handleTryManual = useCallback(() => {
    navigate('/onboarding/manual');
  }, [navigate]);

  /** Skip onboarding entirely */
  const handleSkip = useCallback(async () => {
    try {
      await completeOnboarding();
    } catch {
      // Best-effort — navigate even if backend fails
    }
    navigateClassic('/dashboard');
  }, [completeOnboarding, navigateClassic]);

  /**
   * Continue from summary → AI Suggestions review.
   * Onboarding is marked complete first so the route guard doesn't bounce
   * the user back to /welcome.
   */
  const handleContinue = useCallback(async () => {
    try {
      await completeOnboarding();
    } catch {
      // Best-effort — navigate even if backend fails
    }
    navigateClassic('/suggestions');
  }, [completeOnboarding, navigateClassic]);

  /** Go back to welcome */
  const handleBackToWelcome = useCallback(() => {
    navigate('/welcome');
  }, [navigate]);

  // DW-202: startDiscovery and startOAuthFlow reset latestProgress, so this
  // never outlives the consent-stopped scan or reaches an OAuth failure.
  const scanStoppedByConsent =
    latestProgress?.status === 'error' &&
    consentRefusalMessage(latestProgress.errorCode, t) !== null;

  // ── Render ───────────────────────────────────────────────────────────────

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: 'var(--gradient-hero)' }}
      data-testid="gmail-onboarding"
    >
      {/* Consent disclosure before OAuth (Story 62.2 AC13) */}
      {consentDialog}

      {/* Error overlay — shown on any step */}
      {error && (
        <GmailOnboardingErrorPanel
          message={error}
          onRetry={handleRetry}
          onTryManual={handleTryManual}
          onSkip={handleSkip}
          showConsentCta={scanStoppedByConsent}
        />
      )}

      {/* Step: Explanation */}
      {!error && step === 'explanation' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="gmail-onboarding-explanation"
        >
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6">
            <Mail className="w-8 h-8 text-primary" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-3">
            {t('onboarding.gmail.title')}
          </h1>
          <p className="text-muted-foreground mb-6">
            {t('onboarding.gmail.explanation')}
          </p>

          {/* Privacy note */}
          <div className="flex items-start gap-3 p-4 rounded-lg bg-muted/50 border border-border mb-6 text-left">
            <Shield
              className="w-5 h-5 text-primary mt-0.5 flex-shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="text-sm font-medium text-foreground mb-1">
                {t('onboarding.gmail.privacyNote')}
              </p>
              <p className="text-sm text-muted-foreground">
                {t('onboarding.gmail.dataAccess')}
              </p>
            </div>
          </div>

          {/* Connect button */}
          <button
            onClick={handleConnect}
            className="w-full px-6 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            style={{ background: '#FA9819' }}
            data-testid="gmail-connect-button"
          >
            {t('onboarding.gmail.connectButton')}
          </button>

          {/* Back to welcome */}
          <div className="mt-6">
            <button
              onClick={handleBackToWelcome}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
              aria-label={t('onboarding.gmail.backToWelcome')}
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {t('onboarding.gmail.backToWelcome')}
            </button>
          </div>
        </div>
      )}

      {/* Step: Connecting (OAuth in progress) */}
      {!error && step === 'connecting' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="gmail-onboarding-connecting"
        >
          <LoadingSpinner size="xl" centered={false} className="mx-auto mb-4" />
          <h2 className="text-2xl font-semibold text-foreground mb-2">
            {t('onboarding.gmail.connecting')}
          </h2>
          <p className="text-muted-foreground mb-6">
            {t('onboarding.gmail.connectingDescription')}
          </p>
          <button
            onClick={handleCancelConnect}
            className="px-6 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            data-testid="gmail-cancel-button"
          >
            {t('onboarding.gmail.cancelButton')}
          </button>
        </div>
      )}

      {/* Step: Discovery (contact scanning) */}
      {!error && step === 'discovery' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="gmail-onboarding-discovery"
        >
          <LoadingSpinner size="xl" centered={false} className="mx-auto mb-4" />
          <h2 className="text-2xl font-semibold text-foreground mb-2">
            {t('onboarding.gmail.discovery.title')}
          </h2>
          <p className="text-muted-foreground mb-6">
            {t('onboarding.gmail.discovery.scanning')}
          </p>

          {/* Real-time counters */}
          <div className="flex justify-center gap-8 mb-4" aria-live="polite">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" aria-hidden="true" />
              <span className="text-lg font-medium text-foreground">
                {results.contactsFound}
              </span>
              <span className="text-sm text-muted-foreground">
                {t('onboarding.gmail.discovery.contactsFound')}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" aria-hidden="true" />
              <span className="text-lg font-medium text-foreground">
                {results.companiesFound}
              </span>
              <span className="text-sm text-muted-foreground">
                {t('onboarding.gmail.discovery.companiesFound')}
              </span>
            </div>
          </div>

          {/*
            Story 5.12: Cancel button while scan is running, Continue button
            once it completes (the auto-transition still fires from the
            progress listener — Continue is the explicit affordance).
          */}
          {latestProgress?.status === 'scanning' && (
            <div className="mt-6 flex justify-center">
              <button
                onClick={handleCancelDiscovery}
                aria-label={t('onboarding.gmail.discovery.cancel')}
                className="px-6 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                data-testid="gmail-discovery-cancel-button"
              >
                {t('onboarding.gmail.discovery.cancel')}
              </button>
            </div>
          )}

          {latestProgress?.status === 'completed' && (
            <div className="mt-6 flex justify-center">
              <button
                onClick={handleContinueDiscovery}
                aria-label={t('onboarding.gmail.discovery.continue')}
                className="px-6 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                style={{ background: '#FA9819' }}
                data-testid="gmail-discovery-continue-button"
              >
                {t('onboarding.gmail.discovery.continue')}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Step: Summary */}
      {!error && step === 'summary' && (
        <GmailOnboardingSummaryPanel
          results={results}
          onContinue={handleContinue}
        />
      )}
    </div>
  );
};

export default GmailOnboarding;
