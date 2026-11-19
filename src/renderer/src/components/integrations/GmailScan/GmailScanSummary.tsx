// SPDX-License-Identifier: EUPL-1.2
/**
 * GmailScanSummary Component
 * Story 5.2: Discover Contacts from Gmail
 *
 * Displays results after a Gmail scan completes.
 * Shows discovered contact count, duplicates skipped, and action buttons.
 */

import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/shadcn/button';
import type { GmailScanProgress } from '../../../hooks/integrations/useGmailScan';
import { consentRefusalMessage } from '../../../utils/consentRefusalMessage';
import { GmailScanConsentCta } from './GmailScanConsentCta';

interface GmailScanErrorProps {
  errorCode?: string;
  errorMessage?: string;
  onScanAgain: () => void;
}

/**
 * DW-202: a consent-stopped scan shows the translated consent copy (never the
 * backend English `errorMessage`) plus the Manage consent CTA. Any other error
 * keeps the raw message. Try Again is always offered.
 */
const GmailScanError = ({
  errorCode,
  errorMessage,
  onScanAgain,
}: GmailScanErrorProps) => {
  const { t } = useTranslation();
  const consentMessage = consentRefusalMessage(errorCode, t);
  const message = consentMessage ?? errorMessage;

  return (
    <div className="space-y-3">
      {/* DW-281: an alert, so screen readers announce the failure. */}
      <div
        role="alert"
        className="rounded-md bg-error-50 p-3 dark:bg-error-950/20"
      >
        <p className="text-sm font-medium text-error-700 dark:text-error-300">
          {t('gmail.scan.error', { defaultValue: 'Scan failed' })}
        </p>
        {message && (
          <p className="mt-1 text-xs text-error-600 dark:text-error-300">
            {message}
          </p>
        )}
      </div>
      {consentMessage !== null && <GmailScanConsentCta />}
      <Button variant="outline" size="sm" onClick={onScanAgain}>
        {t('gmail.scan.retry', { defaultValue: 'Try Again' })}
      </Button>
    </div>
  );
};

interface GmailScanSummaryProps {
  progress: GmailScanProgress;
  onCreateSuggestions: () => void;
  onScanAgain: () => void;
  isCreatingSuggestions?: boolean;
  suggestionsCreated?: number | null;
}

export const GmailScanSummary = ({
  progress,
  onCreateSuggestions,
  onScanAgain,
  isCreatingSuggestions = false,
  suggestionsCreated = null,
}: GmailScanSummaryProps) => {
  const { t } = useTranslation();

  const isCancelled = progress.status === 'cancelled';

  if (progress.status === 'error') {
    return (
      <GmailScanError
        errorCode={progress.errorCode}
        errorMessage={progress.errorMessage}
        onScanAgain={onScanAgain}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-success-50 p-3 dark:bg-success-950/30">
        <p className="text-sm font-medium text-success-800 dark:text-success-300">
          {isCancelled
            ? t('gmail.scan.cancelled', { defaultValue: 'Scan cancelled' })
            : t('gmail.scan.complete', { defaultValue: 'Scan complete' })}
        </p>
        <div className="mt-2 space-y-1 text-xs text-success-700 dark:text-success-400">
          <p>
            {t('gmail.scan.summary.emailsScanned', {
              defaultValue: `${progress.scannedEmails.toLocaleString()} emails scanned`,
              count: progress.scannedEmails,
            })}
          </p>
          <p>
            {t('gmail.scan.summary.contactsDiscovered', {
              defaultValue: `${progress.discoveredContacts} contacts discovered`,
              count: progress.discoveredContacts,
            })}
          </p>
          {progress.duplicatesSkipped > 0 && (
            <p>
              {t('gmail.scan.summary.duplicatesSkipped', {
                defaultValue: `${progress.duplicatesSkipped} duplicate entries skipped`,
                count: progress.duplicatesSkipped,
              })}
            </p>
          )}
        </div>
      </div>

      {suggestionsCreated !== null && (
        <div className="rounded-md bg-info-50 p-3 dark:bg-info-700/20">
          <p className="text-sm text-info-700 dark:text-info-400">
            {t('gmail.scan.suggestionsCreated', {
              defaultValue: `${suggestionsCreated} contact suggestions created`,
              count: suggestionsCreated,
            })}
          </p>
        </div>
      )}

      <div className="flex gap-2">
        {progress.discoveredContacts > 0 && suggestionsCreated === null && (
          <Button
            size="sm"
            onClick={onCreateSuggestions}
            disabled={isCreatingSuggestions}
          >
            {isCreatingSuggestions
              ? t('gmail.scan.creatingSuggestions', {
                  defaultValue: 'Creating suggestions...',
                })
              : t('gmail.scan.addToSuggestions', {
                  defaultValue: 'Add to Suggestions Inbox',
                })}
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onScanAgain}>
          {t('gmail.scan.scanAgain', { defaultValue: 'Scan Again' })}
        </Button>
      </div>
    </div>
  );
};
