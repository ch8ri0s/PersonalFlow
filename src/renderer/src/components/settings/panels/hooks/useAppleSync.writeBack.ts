// SPDX-License-Identifier: EUPL-1.2
/**
 * Write-back drain reporting for useAppleSync (DW-257, DW-261).
 *
 * "Process queue" (`macContacts:processWriteBackQueue`) and "Retry failed"
 * (`macContacts:retryFailedWriteBacks`) both resolve one drain result,
 * `{ processed, succeeded, failed, halt_code? }`. The hook used to guess at
 * that shape: it read keys the backend never sends, so the toast always said
 * "0 change(s) synced", and it ignored `success` and `failed`, so a consent
 * refusal or a half-failed batch still showed a success toast. This module
 * reads the real shape once for both buttons. It lives outside the hook,
 * which is at its component-size ceiling.
 */
import { consentRefusalMessage } from '../../../../utils/consentRefusalMessage';
import type { useToast } from '../../../../hooks/app/useToast';
import type { ServiceResult } from '../../../../ipc/createIPCClient';
import type { AppleWriteBackDrainResult } from '../../../../ipc/operations/appleSyncOperations';
import { appleSyncErrorMessage } from './useAppleSync.errors';
import type { TranslateFunction } from './useAppleSync.types';

const KEY = 'settings.integrations.macContacts.';

/** Which button ran the drain: "Process queue" or "Retry failed". */
export type WriteBackDrainAction = 'sync' | 'retry';

const FAILURE = {
  sync: 'writeBack.syncError',
  retry: 'writeBack.retryError',
} as const;

export type WriteBackDrainOutcome =
  { ok: true; message: string } | { ok: false; title: string; message: string };

/**
 * The outcome of one drain. Only a successful drain in which no entry failed
 * counts as success. A refusal (consent, or write-back disabled) uses the
 * shared failure copy. A batch with failures reports the consent message
 * when a mid-drain consent re-check stopped it, and the
 * succeeded/failed counts otherwise.
 */
export function readWriteBackDrain(
  result: ServiceResult<AppleWriteBackDrainResult>,
  t: TranslateFunction,
  action: WriteBackDrainAction
): WriteBackDrainOutcome {
  const title = t(`${KEY}${FAILURE[action]}`);
  if (!result.success) {
    return {
      ok: false,
      title,
      message: appleSyncErrorMessage(result, t, FAILURE[action]),
    };
  }
  const succeeded = result.data?.succeeded ?? 0;
  const failed = result.data?.failed ?? 0;
  if (failed > 0) {
    return {
      ok: false,
      title,
      message:
        consentRefusalMessage(result.data?.halt_code, t) ??
        t(`${KEY}writeBack.partialFailure`, { succeeded, failed }),
    };
  }
  return {
    ok: true,
    message:
      action === 'sync'
        ? t(`${KEY}writeBack.syncSuccess`, { count: succeeded })
        : t(`${KEY}writeBack.retrySuccess`),
  };
}

export interface WriteBackDrainUi {
  t: TranslateFunction;
  toast: Pick<ReturnType<typeof useToast>, 'success' | 'error'>;
  setError: (message: string) => void;
  reloadQueueStats: () => Promise<void>;
}

/**
 * Run one drain and report it. The queue stats are reloaded whenever the IPC
 * call returns, refusals included: "Retry failed" re-pends the failed rows
 * before its drain can refuse. A thrown IPC error is reported like a refusal.
 */
export async function runWriteBackDrain(
  drain: () => Promise<ServiceResult<AppleWriteBackDrainResult>>,
  action: WriteBackDrainAction,
  ui: WriteBackDrainUi
): Promise<void> {
  let outcome: WriteBackDrainOutcome;
  try {
    outcome = readWriteBackDrain(await drain(), ui.t, action);
    await ui.reloadQueueStats();
  } catch (err) {
    outcome = {
      ok: false,
      title: ui.t(`${KEY}${FAILURE[action]}`),
      message: (err as Error).message,
    };
  }
  if (outcome.ok) {
    ui.toast.success(outcome.message);
    return;
  }
  ui.setError(outcome.message);
  ui.toast.error(outcome.title, { description: outcome.message });
}
