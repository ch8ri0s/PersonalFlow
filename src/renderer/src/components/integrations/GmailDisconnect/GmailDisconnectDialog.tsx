// SPDX-License-Identifier: EUPL-1.2
/**
 * GmailDisconnectDialog - Story 5.5: Revoke Gmail Access
 *
 * Confirmation dialog that explains what will happen when Gmail is disconnected.
 * Shows what will be removed (tokens, pending suggestions) and what will be kept
 * (imported contacts, relationships).
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Trash2, ShieldCheck } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  Button,
} from '../../../ui';

export interface GmailDisconnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingSuggestionsCount: number;
  /** True when the count hit the fetch limit and the real total may be higher */
  pendingSuggestionsApproximate?: boolean;
  isScanning: boolean;
  disconnecting: boolean;
  onConfirm: () => void;
}

export const GmailDisconnectDialog: React.FC<GmailDisconnectDialogProps> = ({
  open,
  onOpenChange,
  pendingSuggestionsCount,
  pendingSuggestionsApproximate = false,
  isScanning,
  disconnecting,
  onConfirm,
}) => {
  const { t } = useTranslation();

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-testid="gmail-disconnect-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle data-testid="gmail-disconnect-title">
            <span className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-warning-600"
                aria-hidden="true"
              />
              {t('companies.disconnectGmailTitle')}
            </span>
          </AlertDialogTitle>
          <AlertDialogDescription data-testid="gmail-disconnect-description">
            {t('companies.disconnectGmailDescription')}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-4 py-2">
          {isScanning && (
            <div
              className="rounded-md bg-warning-50 dark:bg-warning-800/30 p-3 text-sm text-warning-800 dark:text-warning-400"
              data-testid="gmail-disconnect-scan-warning"
            >
              <AlertTriangle
                className="inline h-4 w-4 mr-1"
                aria-hidden="true"
              />
              {t('companies.scanInProgressWarning')}
            </div>
          )}

          <div data-testid="gmail-disconnect-removed-section">
            <h4 className="flex items-center gap-2 text-sm font-medium text-destructive mb-2">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('companies.willBeRemoved')}
            </h4>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1 ml-6">
              <li>{t('companies.gmailAuthentication')}</li>
              <li data-testid="gmail-disconnect-suggestions-count">
                {t('companies.pendingSuggestionsCount', {
                  count: pendingSuggestionsCount,
                })}
                {pendingSuggestionsApproximate ? '+' : ''}
              </li>
            </ul>
          </div>

          <div data-testid="gmail-disconnect-kept-section">
            <h4 className="flex items-center gap-2 text-sm font-medium text-success-600 dark:text-success-400 mb-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t('companies.willBeKept')}
            </h4>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1 ml-6">
              <li>{t('companies.importedContactsKept')}</li>
              <li>{t('companies.companyRelationshipsKept')}</li>
            </ul>
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={disconnecting}
            data-testid="gmail-disconnect-cancel"
          >
            {t('cancel')}
          </AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={disconnecting}
            data-testid="gmail-disconnect-confirm"
          >
            {disconnecting ? t('disconnecting') : t('disconnect')}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
