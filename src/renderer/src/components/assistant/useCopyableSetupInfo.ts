// SPDX-License-Identifier: EUPL-1.2
/**
 * The copyable setup's data (Story 92.6): one `getDatabaseInfo` read per
 * open (per mount), which carries every snippet the main process rendered.
 * Read-only. A rejected or failed read settles as `error` and is logged at
 * warn; the view still opens.
 */
import { useEffect, useState } from 'react';
import { settingsClient } from '../../ipc/clients';
import type { DatabaseInfo } from '../../ipc/operations';
import { logger } from '../../utils/logger';

export type CopyableSetupInfo =
  | { status: 'loading' }
  | { status: 'ready'; info: DatabaseInfo }
  | { status: 'error' };

export function useCopyableSetupInfo(): CopyableSetupInfo {
  const [state, setState] = useState<CopyableSetupInfo>({
    status: 'loading',
  });

  useEffect(() => {
    let isMounted = true;
    void (async () => {
      try {
        const result = await settingsClient.getDatabaseInfo();
        if (!isMounted) return;
        if (result?.success && result.data) {
          setState({ status: 'ready', info: result.data });
          return;
        }
        logger.warn('Copyable setup: database info failed', {
          error: result?.error,
        });
        setState({ status: 'error' });
      } catch (error) {
        logger.warn('Copyable setup: database info rejected', {
          error: error instanceof Error ? error.message : String(error),
        });
        if (isMounted) setState({ status: 'error' });
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  return state;
}
