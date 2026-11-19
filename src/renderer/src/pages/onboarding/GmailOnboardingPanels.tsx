// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentational panels for the Gmail onboarding wizard: the error overlay
 * (shown on any step) and the final summary step. Stateless — the page owns
 * the wizard state and passes handlers down. Test ids match the page's
 * original markup so the existing page tests keep working unchanged.
 */
import React from 'react';
import { XCircle, CheckCircle, PartyPopper } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { GmailScanConsentCta } from '../../components/integrations/GmailScan/GmailScanConsentCta';

/** Discovery results from Gmail scan */
export interface DiscoveryResults {
  contactsFound: number;
  companiesFound: number;
}

interface GmailOnboardingErrorPanelProps {
  message: string;
  onRetry: () => void;
  onTryManual: () => void;
  onSkip: () => void;
  /** DW-202: the discovery scan was stopped by consent — offer Manage consent. */
  showConsentCta?: boolean;
}

export const GmailOnboardingErrorPanel: React.FC<
  GmailOnboardingErrorPanelProps
> = ({ message, onRetry, onTryManual, onSkip, showConsentCta = false }) => {
  const { t } = useTranslation();
  return (
    <div
      className="w-full max-w-lg text-center"
      data-testid="gmail-onboarding-error"
    >
      <XCircle
        className="w-16 h-16 mx-auto mb-4 text-destructive"
        aria-hidden="true"
      />
      {/* DW-281: an alert, so screen readers announce the failed step. */}
      <div role="alert">
        <h2 className="text-2xl font-semibold text-foreground mb-2">
          {t('onboarding.gmail.error.title')}
        </h2>
        <p className="text-muted-foreground mb-6">{message}</p>
      </div>
      {showConsentCta && (
        <div className="mb-6">
          <GmailScanConsentCta />
        </div>
      )}
      <div className="flex flex-col sm:flex-row gap-3 justify-center">
        <button
          onClick={onRetry}
          className="px-6 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          {t('onboarding.gmail.error.retry')}
        </button>
        <button
          onClick={onTryManual}
          className="px-6 py-2 rounded-lg border border-border bg-card text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          {t('onboarding.gmail.error.tryManual')}
        </button>
        <button
          onClick={onSkip}
          className="px-6 py-2 rounded-lg text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        >
          {t('onboarding.gmail.error.skip')}
        </button>
      </div>
    </div>
  );
};

interface GmailOnboardingSummaryPanelProps {
  results: DiscoveryResults;
  onContinue: () => void;
}

export const GmailOnboardingSummaryPanel: React.FC<
  GmailOnboardingSummaryPanelProps
> = ({ results, onContinue }) => {
  const { t } = useTranslation();
  return (
    <div
      className="w-full max-w-lg text-center"
      data-testid="gmail-onboarding-summary"
    >
      <div className="flex justify-center mb-4">
        {results.contactsFound > 0 ? (
          <PartyPopper className="w-16 h-16 text-primary" aria-hidden="true" />
        ) : (
          <CheckCircle
            className="w-16 h-16 text-success-600"
            aria-hidden="true"
          />
        )}
      </div>
      <h2 className="text-2xl font-semibold text-foreground mb-2">
        {t('onboarding.gmail.summary.title')}
      </h2>

      {/* Stats */}
      <div className="flex justify-center gap-8 my-6">
        <div className="text-center">
          <div className="text-3xl font-bold text-primary">
            {results.contactsFound}
          </div>
          <div className="text-sm text-muted-foreground">
            {t('onboarding.gmail.summary.contacts')}
          </div>
        </div>
        <div className="text-center">
          <div className="text-3xl font-bold text-primary">
            {results.companiesFound}
          </div>
          <div className="text-sm text-muted-foreground">
            {t('onboarding.gmail.summary.companies')}
          </div>
        </div>
      </div>

      {/* Continue button */}
      <button
        onClick={onContinue}
        className="w-full px-6 py-3 rounded-lg text-white hover:opacity-90 transition-colors font-medium focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
        style={{ background: '#FA9819' }}
        data-testid="gmail-continue-button"
      >
        {t('onboarding.gmail.summary.continue')}
      </button>
    </div>
  );
};
