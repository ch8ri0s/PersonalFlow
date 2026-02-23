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
  const isError = progress.status === 'error';

  if (isError) {
    return (
      <div className="space-y-3">
        <div className="rounded-md bg-red-50 p-3 dark:bg-red-900/20">
          <p className="text-sm font-medium text-red-800 dark:text-red-300">
            {t('gmail.scan.error', { defaultValue: 'Scan failed' })}
          </p>
          {progress.errorMessage && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">
              {progress.errorMessage}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={onScanAgain}>
          {t('gmail.scan.retry', { defaultValue: 'Try Again' })}
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-md bg-green-50 p-3 dark:bg-green-900/20">
        <p className="text-sm font-medium text-green-800 dark:text-green-300">
          {isCancelled
            ? t('gmail.scan.cancelled', { defaultValue: 'Scan cancelled' })
            : t('gmail.scan.complete', { defaultValue: 'Scan complete' })}
        </p>
        <div className="mt-2 space-y-1 text-xs text-green-700 dark:text-green-400">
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
        <div className="rounded-md bg-blue-50 p-3 dark:bg-blue-900/20">
          <p className="text-sm text-blue-800 dark:text-blue-300">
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
