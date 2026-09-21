// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.4 privacy-consent gate for the `mac_contacts` connector.
 *
 * A thin reader over the persisted Consent entity and the Story 62.1 backfill
 * seal, applying the shared pure interlock
 * (`src/services/kg/privacy/consentInterlock.ts`) — the SAME predicate the
 * Gmail gate applies, so a policy fix lands in both at once (FR10). No copy of
 * the four-branch classification lives under `src/plugins/apple-contacts/**`.
 *
 * Every Apple-touching entrypoint — engine sync run, import/sync from Apple,
 * the write-back queue, and the live address-book preview inside
 * `macContacts:getStatus` — consults this in the MAIN process at CALL time.
 * NOTHING is memoised: both inputs, the consent record AND the seal, are
 * re-read on every call, so a `kg:privacy:revokeConsent` — or the backfill
 * sealing an already-running session — takes effect on the very next
 * operation rather than at the next restart.
 */

import type { ConsentService } from '../../../services/kg/privacy/ConsentService';
import {
  classifyConsentAccess,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  type ConsentInterlockRecord,
} from '../../../services/kg/privacy/consentInterlock';

/** The `Consent` entity shape this gate reads (subset). */
export type ConsentRecordLike = ConsentInterlockRecord;

/**
 * The gate's verdict. `CONSENT_UNAVAILABLE` is produced HERE, by the
 * wrapper's error handling around the two reads — never by the interlock,
 * which is a pure classifier over `(record, seal)` and has no failure mode to
 * report.
 */
export type ConsentDecision =
  | 'allow'
  | typeof CONSENT_REQUIRED_CODE
  | typeof CONSENT_UNAVAILABLE_CODE;

/**
 * Message paired with {@link CONSENT_UNAVAILABLE_CODE}.
 *
 * Deliberately distinct from `PRIVACY_CONSENT_REVOKED_ERROR`
 * (`AppleContactsWriteBack.ts`): an unreadable store must never be reported
 * to the user as a decision they made (FR25/FR35). It lives HERE, in the
 * module that produces the verdict, so the gate, the sync service and the
 * write-back path all import one definition — putting it beside the revoked
 * message would force the gate to import from a module that consults it.
 */
export const PRIVACY_CONSENT_UNAVAILABLE_ERROR =
  'Privacy consent for mac_contacts could not be read';

/**
 * The narrow settings surface the seal reader needs. Structural rather than
 * `Pick<SettingsService, 'getSetting'>` so a test can inject a plain fake and
 * the gate does not depend on `getSetting`'s exact generic.
 */
export interface ConsentSealReader {
  getSetting(
    key: string
  ): Promise<{ success?: boolean; data?: unknown } | null>;
}

/** Raised by {@link readConsentSeal} when the settings store cannot be read. */
export class ConsentSealUnreadableError extends Error {
  constructor() {
    super(PRIVACY_CONSENT_UNAVAILABLE_ERROR);
    this.name = 'ConsentSealUnreadableError';
  }
}

/**
 * Read the Story 62.1 backfill seal.
 *
 * `AppSettingsService.getSetting` wraps its whole body in `safeExecute` and
 * therefore NEVER throws: a broken store resolves `{ success: false }` and an
 * absent key resolves `{ success: true, data: null }`. So the `success` flag,
 * not throw-vs-resolve, is what carries the branch:
 *
 * - `success === true && data === true` → SEALED: absence refuses.
 * - `success === true` and anything else → genuinely unsealed: absence allows.
 * - `success === false` → UNREADABLE: `CONSENT_UNAVAILABLE`, signalled by
 *   throwing {@link ConsentSealUnreadableError} for the gate's catch to map.
 *
 * This diverges deliberately from `consent-backfill.ts`'s own `isSealed`,
 * which collapses "unreadable" into "not sealed" — correct for an idempotent
 * backfill that will simply retry, a fail-OPEN for a gate that would then
 * ungate every Apple entrypoint for a whole session.
 */
export async function readConsentSeal(
  settingsService: ConsentSealReader
): Promise<boolean> {
  const result = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
  if (result?.success !== true) {
    throw new ConsentSealUnreadableError();
  }
  return result.data === true;
}

/**
 * Decide whether the `mac_contacts` connector may run.
 *
 * Policy is delegated to `classifyConsentAccess`; this function only performs
 * the two reads and maps their failures. In short:
 *
 * - An explicit revocation (`granted: false` with a stamped `revoked_at`, or
 *   an ambiguous `granted: true` WITH a stamp) refuses on BOTH seal branches.
 * - An ABSENT record refuses when the seal is present and allows when it is
 *   absent. The seal is written only after a complete Story 62.1 backfill
 *   (`consent-backfill.ts`), so its presence means "every legacy install has
 *   already been grandfathered; anything still missing is genuinely missing".
 *   Its absence means "we do not know yet" — the backfill is fire-and-forget
 *   and runs after handler registration, so the first engine tick of a
 *   session can legitimately observe an unset seal.
 * - An unreadable consent store or an unreadable seal is
 *   `CONSENT_UNAVAILABLE`, never `CONSENT_REQUIRED` and never "allow".
 *
 * The pre-62.4 gate fired only on an explicit revocation and argued that
 * treating "absent" as "revoked" "would brick sync for every pre-Story-6-4
 * install". That argument was correct before the seal existed and is now
 * obsolete: the seal is exactly what makes this inversion safe. Do not
 * restore it.
 */
export async function evaluateMacContactsConsent(
  consentService: Pick<ConsentService, 'getConsent'>,
  isSealed: () => Promise<boolean>
): Promise<ConsentDecision> {
  try {
    const sealPresent = await isSealed();

    const result = await consentService.getConsent('mac_contacts');
    if (result?.success !== true) {
      return CONSENT_UNAVAILABLE_CODE;
    }

    return classifyConsentAccess(
      result.data as ConsentRecordLike | undefined,
      sealPresent
    );
  } catch {
    // A THROWN read — from either store — is still an unread store, not a
    // declined one.
    return CONSENT_UNAVAILABLE_CODE;
  }
}
