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
