// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Linkedin,
  FolderOpen,
  Loader2,
  CheckCircle,
  ExternalLink,
  ArrowLeft,
  WifiOff,
} from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useToast } from '../../hooks/app/useToast';
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useLinkedInExtensionStatus } from '../../hooks/app/useLinkedInExtensionStatus';
import { useLinkedInFirstImport } from '../../hooks/app/useLinkedInFirstImport';

/** Wizard step identifiers */
type WizardStep = 'install' | 'connect' | 'capture';

/**
 * LinkedInOnboarding — Multi-step wizard for LinkedIn Chrome Extension onboarding.
 * Renders OUTSIDE AppLayout (full-screen, no sidebar).
 *
 * Steps:
 *   1. install   — Sideloading instructions + open extension folder
 *   2. connect   — Polls health endpoint to detect extension
 *   3. capture   — Open LinkedIn + wait for first import
 */
export const LinkedInOnboarding: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const toast = useToast();
  const { completeOnboarding, updateStep } = useOnboarding();

  const [step, setStep] = useState<WizardStep>('install');
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const {
    isServerReady,
    isPolling,
    error: extensionError,
    startPolling,
    stopPolling,
  } = useLinkedInExtensionStatus();

  const { firstContact, hasImported } = useLinkedInFirstImport();

  // Track online status
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Mark onboarding step
  useEffect(() => {
    updateStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-advance from connect to capture when extension detected
  useEffect(() => {
    if (isServerReady && step === 'connect') {
      setStep('capture');
    }
  }, [isServerReady, step]);

  const handleOpenExtensionFolder = useCallback(async () => {
    // Finder reveal and Chrome's "Load unpacked" picker are independent —
    // copy the resolved path to the clipboard so the user can paste it
    // into Chrome's picker (⇧⌘G on Mac, address bar on Windows).
    let path: string | undefined;
    let opened = false;
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('linkedin:openExtensionFolder', {});
      const envelope = result as
        | { success?: boolean; data?: { path?: string } }
        | null
        | undefined;
      path = envelope?.data?.path;
      opened = envelope?.success === true;
    } catch {
      // IPC threw — fall through to error toast below
    }
    if (path) {
      try {
        await navigator.clipboard.writeText(path);
      } catch {
        // Clipboard rejected (focus/permission) — toast still useful
      }
    }
    if (opened) {
      toast.success(t('onboarding.linkedin.install.openFolderSuccess'), {
        description: t('onboarding.linkedin.install.openFolderSuccessTip'),
      });
    } else {
      toast.error(t('onboarding.linkedin.install.openFolderError'), {
        description: t('onboarding.linkedin.install.openFolderErrorTip'),
      });
    }
  }, [t, toast]);

  const handleAlreadyInstalled = useCallback(() => {
    setStep('connect');
    startPolling();
  }, [startPolling]);

  const handleAdvanceToConnect = useCallback(() => {
    setStep('connect');
    startPolling();
  }, [startPolling]);

  const handleRetryConnect = useCallback(() => {
    startPolling();
  }, [startPolling]);

  const handleOpenLinkedIn = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      await window.kg.invoke('system:openExternal', {
        url: 'https://www.linkedin.com',
      });
    } catch {
      // Best-effort
    }
  }, []);

  const handleContinue = useCallback(() => {
    navigate('/onboarding/complete?path=linkedin');
  }, [navigate]);

  const handleSkip = useCallback(async () => {
    stopPolling();
    try {
      await completeOnboarding();
    } catch {
      // Best-effort
    }
    navigate('/dashboard');
  }, [completeOnboarding, navigate, stopPolling]);

  const handleTryDifferent = useCallback(() => {
    stopPolling();
    navigate('/welcome');
  }, [navigate, stopPolling]);

  const stepNumber = step === 'install' ? 1 : step === 'connect' ? 2 : 3;

  // ── Offline Screen ───────────────────────────────────────────────────────
  if (!isOnline) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ background: 'var(--gradient-hero)' }}
        data-testid="linkedin-onboarding-offline"
      >
        <WifiOff
          className="w-16 h-16 mb-4 text-muted-foreground"
          aria-hidden="true"
        />
        <h2 className="text-2xl font-semibold text-foreground mb-2">
          {t('onboarding.linkedin.offline.title')}
        </h2>
        <p className="text-muted-foreground mb-6 max-w-md text-center">
          {t('onboarding.linkedin.offline.description')}
        </p>
        <div className="flex gap-3">
          <button
            onClick={handleTryDifferent}
            className="px-6 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            {t('onboarding.linkedin.tryDifferent')}
          </button>
          <button
            onClick={handleSkip}
            className="px-6 py-2 rounded-lg text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            {t('onboarding.linkedin.skipForNow')}
          </button>
        </div>
      </div>
    );
  }

  // ── Main Render ──────────────────────────────────────────────────────────
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: 'var(--gradient-hero)' }}
      data-testid="linkedin-onboarding"
    >
      {/* Progress indicator */}
      <nav
        aria-label={t('onboarding.linkedin.step', {
          current: stepNumber,
          total: 3,
        })}
        className="mb-8"
      >
        <ol className="flex items-center gap-2">
          {[1, 2, 3].map((s) => (
            <li
              key={s}
              className={`w-8 h-1 rounded-full transition-colors ${
                s <= stepNumber ? 'bg-primary' : 'bg-muted'
              }`}
              aria-current={s === stepNumber ? 'step' : undefined}
            />
          ))}
          <li className="ml-2 text-xs text-muted-foreground list-none">
            {t('onboarding.linkedin.step', { current: stepNumber, total: 3 })}
          </li>
        </ol>
      </nav>

      {/* Step 1: Install */}
      {step === 'install' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="linkedin-onboarding-install"
        >
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6">
            <Linkedin className="w-8 h-8 text-primary" aria-hidden="true" />
          </div>
          <h1 className="text-3xl font-bold text-foreground mb-3">
            {t('onboarding.linkedin.install.title')}
          </h1>
          <p className="text-muted-foreground mb-6">
            {t('onboarding.linkedin.install.description')}
          </p>

          {/* Sideloading steps */}
          <div className="text-left space-y-3 mb-6">
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 border border-border">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm font-medium flex items-center justify-center">
                1
              </span>
              <div>
                <p className="text-sm text-foreground">
                  {t('onboarding.linkedin.install.sideloadStep1')}
                </p>
                <button
                  onClick={handleOpenExtensionFolder}
                  className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-accent transition-colors text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  aria-label={t(
                    'onboarding.linkedin.install.openFolderDescription'
                  )}
                  data-testid="open-extension-folder"
                >
                  <FolderOpen className="w-4 h-4" aria-hidden="true" />
                  {t('onboarding.linkedin.install.openFolder')}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 border border-border">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm font-medium flex items-center justify-center">
                2
              </span>
              <p className="text-sm text-foreground">
                {t('onboarding.linkedin.install.sideloadStep2')}
              </p>
            </div>

            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50 border border-border">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary text-primary-foreground text-sm font-medium flex items-center justify-center">
                3
              </span>
              <p className="text-sm text-foreground">
                {t('onboarding.linkedin.install.sideloadStep3')}
              </p>
            </div>
          </div>

          {/* Continue button */}
          <button
            onClick={handleAdvanceToConnect}
            className="w-full px-6 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            style={{ background: '#FA9819' }}
            data-testid="linkedin-continue-to-connect"
          >
            {t('common.next')}
          </button>

          {/* Already installed link */}
          <div className="mt-4">
            <button
              onClick={handleAlreadyInstalled}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded underline-offset-4 hover:underline"
              data-testid="already-installed"
            >
              {t('onboarding.linkedin.install.alreadyInstalled')}
            </button>
          </div>

          {/* Back to welcome */}
          <div className="mt-4">
            <button
              onClick={handleTryDifferent}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              {t('onboarding.linkedin.tryDifferent')}
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Connect */}
      {step === 'connect' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="linkedin-onboarding-connect"
        >
          {isPolling && !extensionError && (
            <div aria-live="polite">
              <LoadingSpinner
                size="xl"
                centered={false}
                className="mx-auto mb-4"
              />
              <h2 className="text-2xl font-semibold text-foreground mb-2">
                {t('onboarding.linkedin.connect.waiting')}
              </h2>
            </div>
          )}

          {isServerReady && (
            <>
              <CheckCircle
                className="w-16 h-16 mx-auto mb-4 text-success-600"
                aria-hidden="true"
              />
              <h2
                className="text-2xl font-semibold text-foreground mb-2"
                aria-live="polite"
              >
                {t('onboarding.linkedin.connect.success')}
              </h2>
            </>
          )}

          {extensionError && (
            <>
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-destructive/10 flex items-center justify-center">
                <Linkedin
                  className="w-8 h-8 text-destructive"
                  aria-hidden="true"
                />
              </div>
              <p className="text-muted-foreground mb-4">{t(extensionError)}</p>
              <button
                onClick={handleRetryConnect}
                className="px-6 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                data-testid="retry-connect"
              >
                {t('onboarding.linkedin.connect.retry')}
              </button>
            </>
          )}

          {/* Navigation links */}
          <div className="mt-6 flex flex-col items-center gap-2">
            <button
              onClick={handleTryDifferent}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
            >
              {t('onboarding.linkedin.tryDifferent')}
            </button>
            <button
              onClick={handleSkip}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
            >
              {t('onboarding.linkedin.skipForNow')}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Capture */}
      {step === 'capture' && (
        <div
          className="w-full max-w-lg text-center"
          data-testid="linkedin-onboarding-capture"
        >
          {!hasImported ? (
            <>
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-6">
                <Linkedin className="w-8 h-8 text-primary" aria-hidden="true" />
              </div>
              <h2 className="text-2xl font-semibold text-foreground mb-3">
                {t('onboarding.linkedin.capture.title')}
              </h2>
              <p className="text-muted-foreground mb-6">
                {t('onboarding.linkedin.capture.instruction')}
              </p>

              <button
                onClick={handleOpenLinkedIn}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                style={{ background: '#FA9819' }}
                data-testid="open-linkedin"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
                {t('onboarding.linkedin.capture.openLinkedIn')}
              </button>

              {/* Waiting indicator */}
              <div className="mt-6" aria-live="polite">
                <Loader2
                  className="w-5 h-5 mx-auto animate-spin text-muted-foreground"
                  aria-hidden="true"
                />
                <p className="text-xs text-muted-foreground mt-2">
                  {t('onboarding.linkedin.connect.waiting')}
                </p>
              </div>
            </>
          ) : (
            <>
              <CheckCircle
                className="w-16 h-16 mx-auto mb-4 text-success-600"
                aria-hidden="true"
              />
              <h2
                className="text-2xl font-semibold text-foreground mb-2"
                aria-live="polite"
              >
                {t('onboarding.linkedin.capture.success', {
                  name: firstContact?.name || '',
                })}
              </h2>
              {firstContact?.title && firstContact?.company && (
                <p className="text-muted-foreground mb-6">
                  {firstContact.title} — {firstContact.company}
                </p>
              )}
              <button
                onClick={handleContinue}
                className="px-8 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                style={{ background: '#FA9819' }}
                data-testid="linkedin-continue"
              >
                {t('onboarding.linkedin.capture.continue')}
              </button>
            </>
          )}

          {/* Navigation links */}
          <div className="mt-6 flex flex-col items-center gap-2">
            <button
              onClick={handleTryDifferent}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
            >
              {t('onboarding.linkedin.tryDifferent')}
            </button>
            <button
              onClick={handleSkip}
              className="text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
            >
              {t('onboarding.linkedin.skipForNow')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default LinkedInOnboarding;
