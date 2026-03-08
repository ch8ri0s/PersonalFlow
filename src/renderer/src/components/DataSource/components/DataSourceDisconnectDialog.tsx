// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceDisconnectDialog - Generic disconnect confirmation dialog
 * Story 5.10 Task 6.1-6.3: Source-specific display name, icon, and warnings.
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

export interface DataSourceDisconnectDialogProps {
  sourceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pendingSuggestionsCount: number;
  pendingSuggestionsApproximate?: boolean;
  isScanning: boolean;
  disconnecting: boolean;
  onConfirm: () => void;
}

export const DataSourceDisconnectDialog: React.FC<
  DataSourceDisconnectDialogProps
> = ({
  sourceId,
  open,
  onOpenChange,
  pendingSuggestionsCount,
  pendingSuggestionsApproximate = false,
  isScanning,
  disconnecting,
  onConfirm,
}) => {
  const { t } = useTranslation();
  const displayName = t(`datasource.${sourceId}.displayName`, {
    defaultValue: sourceId,
  });

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        data-testid={`datasource-${sourceId}-disconnect-dialog`}
      >
        <AlertDialogHeader>
          <AlertDialogTitle
            data-testid={`datasource-${sourceId}-disconnect-title`}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-warning-600"
                aria-hidden="true"
              />
              {t(`datasource.${sourceId}.disconnectTitle`, {
                defaultValue: `Disconnect ${displayName}`,
              })}
            </span>
          </AlertDialogTitle>
          <AlertDialogDescription
            data-testid={`datasource-${sourceId}-disconnect-description`}
          >
            {t(`datasource.${sourceId}.disconnectDescription`, {
              defaultValue: `This will cancel any active scan and clear all pending ${displayName} suggestions.`,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-4 py-2">
          {isScanning && (
            <div
              className="rounded-md bg-warning-50 dark:bg-warning-800/30 p-3 text-sm text-warning-800 dark:text-warning-400"
              data-testid={`datasource-${sourceId}-disconnect-scan-warning`}
            >
              <AlertTriangle
                className="inline h-4 w-4 mr-1"
                aria-hidden="true"
              />
              {t(`datasource.${sourceId}.disconnectScanWarning`, {
                defaultValue:
                  'A scan is currently in progress and will be cancelled.',
              })}
            </div>
          )}

          <div
            data-testid={`datasource-${sourceId}-disconnect-removed-section`}
          >
            <h4 className="flex items-center gap-2 text-sm font-medium text-destructive mb-2">
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              {t('companies.willBeRemoved', {
                defaultValue: 'Will be removed',
              })}
            </h4>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1 ml-6">
              <li>
                {t('companies.gmailAuthentication', {
                  defaultValue: `${displayName} authentication`,
                })}
              </li>
              <li
                data-testid={`datasource-${sourceId}-disconnect-suggestions-count`}
              >
                {t(`datasource.${sourceId}.disconnectWarning`, {
                  count: pendingSuggestionsCount,
                  defaultValue: `${pendingSuggestionsCount} pending suggestion(s) will be cleared`,
                })}
                {pendingSuggestionsApproximate ? '+' : ''}
              </li>
            </ul>
          </div>

          <div data-testid={`datasource-${sourceId}-disconnect-kept-section`}>
            <h4 className="flex items-center gap-2 text-sm font-medium text-success-600 dark:text-success-400 mb-2">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              {t('companies.willBeKept', { defaultValue: 'Will be kept' })}
            </h4>
            <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1 ml-6">
              <li>
                {t('companies.importedContactsKept', {
                  defaultValue: 'Imported contacts',
                })}
              </li>
              <li>
                {t('companies.companyRelationshipsKept', {
                  defaultValue: 'Company relationships',
                })}
              </li>
            </ul>
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={disconnecting}
            data-testid={`datasource-${sourceId}-disconnect-cancel`}
          >
            {t(`datasource.${sourceId}.disconnectCancel`, {
              defaultValue: 'Cancel',
            })}
          </AlertDialogCancel>
          <Button
            variant="destructive"
            onClick={onConfirm}
            disabled={disconnecting}
            data-testid={`datasource-${sourceId}-disconnect-confirm`}
          >
            {disconnecting
              ? t('disconnecting', { defaultValue: 'Disconnecting...' })
              : t(`datasource.${sourceId}.disconnectConfirm`, {
                  defaultValue: 'Disconnect',
                })}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
