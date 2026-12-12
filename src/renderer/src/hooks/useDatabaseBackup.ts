// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 6-3 AC4 — drives `kg:settings:exportDatabase` for the Data storage
 * panel. A closed save dialog is not a failure: it resets to idle.
 */
import { useState, useCallback } from 'react';
import { settingsClient } from '../ipc/clients';
import { DATABASE_EXPORT_CANCELLED } from '../../../shared/databaseExport';

export type DatabaseBackupState =
  | { status: 'idle' }
  | { status: 'exporting' }
  | { status: 'done'; path: string }
  | { status: 'error'; error: string };

export interface UseDatabaseBackupReturn {
  state: DatabaseBackupState;
  exportBackup: () => Promise<void>;
  dismiss: () => void;
}

export function useDatabaseBackup(): UseDatabaseBackupReturn {
  const [state, setState] = useState<DatabaseBackupState>({ status: 'idle' });

  const exportBackup = useCallback(async () => {
    setState({ status: 'exporting' });
    try {
      const result = await settingsClient.exportDatabase();
      if (result?.success && result.data?.path) {
        setState({ status: 'done', path: result.data.path });
      } else if (result?.error === DATABASE_EXPORT_CANCELLED) {
        setState({ status: 'idle' });
      } else {
        setState({ status: 'error', error: result?.error ?? '' });
      }
    } catch (err) {
      setState({
        status: 'error',
        error: err instanceof Error ? err.message : '',
      });
    }
  }, []);

  const dismiss = useCallback(() => setState({ status: 'idle' }), []);

  return { state, exportBackup, dismiss };
}
