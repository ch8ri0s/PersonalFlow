// SPDX-License-Identifier: EUPL-1.2
/**
 * GmailScanProgress Component
 * Story 5.2: Discover Contacts from Gmail
 *
 * Displays real-time progress during Gmail contact discovery scan.
 * Shows progress bar, email count, estimated time, and cancel button.
 */

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Progress } from '../../../ui/shadcn/progress';
import { Button } from '../../../ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../ui/shadcn/alert-dialog';
import type { GmailScanProgress as ScanProgress } from '../../../hooks/integrations/useGmailScan';

interface GmailScanProgressProps {
  progress: ScanProgress;
  onCancel: () => void;
}

/**
 * Format seconds into a human-readable duration string
 */
function formatDuration(seconds: number): string {
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) {
    return remainingSeconds > 0
      ? `${minutes}m ${remainingSeconds}s`
      : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return `${hours}h ${remainingMinutes}m`;
}

export const GmailScanProgress = ({
  progress,
  onCancel,
}: GmailScanProgressProps) => {
  const { t } = useTranslation();
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);

  const percentComplete =
    progress.totalEmails > 0
      ? Math.round((progress.scannedEmails / progress.totalEmails) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t('gmail.scan.scanning', {
            defaultValue: `Scanning ${progress.totalEmails.toLocaleString()} emails...`,
            count: progress.totalEmails,
          })}
        </p>
        <span className="text-sm text-gray-500 dark:text-gray-400">
          {percentComplete}%
        </span>
      </div>

      <Progress
        value={percentComplete}
        aria-label={t('gmail.scan.progress', { defaultValue: 'Scan progress' })}
      />

      <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
        <div className="flex gap-4">
          <span>
            {t('gmail.scan.emailsScanned', {
              defaultValue: `${progress.scannedEmails.toLocaleString()} / ${progress.totalEmails.toLocaleString()} emails`,
              scanned: progress.scannedEmails,
              total: progress.totalEmails,
            })}
          </span>
          <span>
            {t('gmail.scan.contactsFound', {
              defaultValue: `${progress.discoveredContacts} contacts found`,
              count: progress.discoveredContacts,
            })}
          </span>
          {progress.scanRatePerMinute !== undefined &&
            progress.scanRatePerMinute > 0 && (
              <span>
                {t('gmail.scan.rate', {
                  defaultValue: `${progress.scanRatePerMinute}/min`,
                  rate: progress.scanRatePerMinute,
                })}
              </span>
            )}
        </div>
        <div className="flex items-center gap-3">
          {progress.estimatedRemainingSeconds !== undefined &&
            progress.estimatedRemainingSeconds > 0 && (
              <span>
                {t('gmail.scan.eta', {
                  defaultValue: `~${formatDuration(progress.estimatedRemainingSeconds)} remaining`,
                  time: formatDuration(progress.estimatedRemainingSeconds),
                })}
              </span>
            )}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowCancelConfirm(true)}
          >
            {t('gmail.scan.cancel', { defaultValue: 'Cancel' })}
          </Button>
        </div>
      </div>

      <AlertDialog open={showCancelConfirm} onOpenChange={setShowCancelConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('gmail.scan.cancelConfirmTitle', {
                defaultValue: 'Cancel scan?',
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('gmail.scan.cancelConfirmDescription', {
                defaultValue:
                  'The scan is still in progress. Cancelling will discard any contacts discovered so far.',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('common.continueScan', { defaultValue: 'Continue scanning' })}
            </AlertDialogCancel>
            <AlertDialogAction onClick={onCancel}>
              {t('common.cancelScan', { defaultValue: 'Cancel scan' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
