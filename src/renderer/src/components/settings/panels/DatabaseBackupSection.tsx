// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 6-3 AC4 — "Export database backup" in Settings › Privacy › Data
 * storage. Copies the database file as is: an encrypted database stays
 * encrypted with this device's key, and the note says so.
 */
import React from 'react';
import { DatabaseBackup, Loader2 } from 'lucide-react';
import { Button, Label, Alert, AlertDescription } from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useDatabaseBackup } from '../../../hooks/useDatabaseBackup';
import { useEncryption } from '../../../hooks/useEncryption';

export interface DatabaseBackupSectionProps {
  testId: string;
}

function backupNoteKey(isEncrypted: boolean | undefined): string {
  if (isEncrypted === true) return 'databaseBackupNoteEncrypted';
  if (isEncrypted === false) return 'databaseBackupNoteUnencrypted';
  return 'databaseBackupNote';
}

export const DatabaseBackupSection: React.FC<DatabaseBackupSectionProps> = ({
  testId,
}) => {
  const { tSettings } = useTranslation();
  const { state, exportBackup, dismiss } = useDatabaseBackup();
  const { encryptionInfo } = useEncryption();
  const exporting = state.status === 'exporting';

  return (
    <div className="border-t pt-4 space-y-2" data-testid={`${testId}-backup`}>
      <Label className="text-sm font-medium">
        {tSettings('databaseBackup')}
      </Label>
      <p
        className="text-xs text-muted-foreground"
        data-testid={`${testId}-backup-note`}
      >
        {tSettings(backupNoteKey(encryptionInfo?.isEncrypted))}
      </p>
      <Button
        variant="outline"
        size="sm"
        onClick={exportBackup}
        disabled={exporting}
        data-testid={`${testId}-backup-button`}
      >
        {exporting ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <DatabaseBackup className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
        {tSettings('exportDatabaseBackup')}
      </Button>
      <div role="status" aria-live="polite">
        {state.status === 'done' && (
          <p
            className="text-xs text-success-600 break-all"
            data-testid={`${testId}-backup-done`}
          >
            {tSettings('databaseBackupSaved', { path: state.path })}
          </p>
        )}
      </div>
      {state.status === 'error' && (
        <Alert variant="destructive" data-testid={`${testId}-backup-error`}>
          <AlertDescription className="flex items-center justify-between">
            <span>
              {tSettings('databaseBackupFailed')}
              {state.error ? ` ${state.error}` : ''}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={dismiss}
              aria-label={tSettings('dismiss')}
              data-testid={`${testId}-backup-dismiss`}
            >
              &times;
            </Button>
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
};
