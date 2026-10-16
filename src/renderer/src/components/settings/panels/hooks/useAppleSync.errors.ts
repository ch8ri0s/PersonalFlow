// SPDX-License-Identifier: EUPL-1.2
/**
 * Failure copy for useAppleSync (DW-204). Split out of the hook, which sits at
 * its component-size ceiling.
 */
import { consentRefusalMessage } from '../../../../utils/consentRefusalMessage';
import type { TranslateFunction } from './useAppleSync.types';

/** Fallback keys under `settings.integrations.macContacts.`. */
export type AppleSyncFailure =
  | 'statusError'
  | 'permissionFailed'
  | 'importFailed'
  | 'writeBack.syncError'
  | 'writeBack.retryError'
  | 'syncHealth.retryQuarantinedError';

/**
 * The message for a failed `macContacts:*` result. A consent refusal gets the
 * translated consent copy, never the backend's English `error`; any other
 * failure keeps `result.error`, falling back to the `failure` key.
 */
export function appleSyncErrorMessage(
  result: { error?: string; code?: string },
  t: TranslateFunction,
  failure: AppleSyncFailure
): string {
  return (
    consentRefusalMessage(result.code, t) ??
    (result.error || t(`settings.integrations.macContacts.${failure}`))
  );
}

/**
 * Surface a failed `macContacts:*` result: the panel error plus an error toast
 * titled by the `failure` key, described by {@link appleSyncErrorMessage}.
 */
export function notifyAppleSyncFailure(opts: {
  result: { error?: string; code?: string };
  t: TranslateFunction;
  failure: AppleSyncFailure;
  setError: (message: string) => void;
  toast: {
    error: (title: string, options?: { description?: string }) => unknown;
  };
}): void {
  const { result, t, failure } = opts;
  const message = appleSyncErrorMessage(result, t, failure);
  opts.setError(message);
  opts.toast.error(t(`settings.integrations.macContacts.${failure}`), {
    description: message,
  });
}

/**
 * Success toast for a write-back drain: counts the entries actually written
 * (`succeeded`) and mentions the ones deferred (put back to pending because
 * consent or the write-back toggle refused) when there are any.
 */
export function notifyWriteBackDrained(
  data: { succeeded?: number; deferred?: number } | undefined,
  t: TranslateFunction,
  toast: {
    success: (title: string, options?: { description?: string }) => unknown;
  }
): void {
  const { succeeded = 0, deferred = 0 } = data ?? {};
  const key = 'settings.integrations.macContacts.writeBack.';
  toast.success(
    t(`${key}syncSuccess`, { count: succeeded }),
    deferred > 0
      ? { description: t(`${key}syncDeferred`, { count: deferred }) }
      : undefined
  );
}
