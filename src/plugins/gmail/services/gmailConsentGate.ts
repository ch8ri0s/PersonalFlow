// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 62.3 — the `gmail` consent gate.
 *
 * A thin reader over the persisted Consent entity and the Story 62.1 backfill
 * seal, applying the shared pure interlock
 * (`src/services/kg/privacy/consentInterlock.ts`). Mirrors
 * `appleConsentGate`'s shape: `import type` on `ConsentService`, the narrowed
 * `Pick<ConsentService, 'getConsent'>` injected, no core service constructed
 * here or in the wiring (ADR-011).
 *
 * NOTHING is memoised. Both inputs — the consent record AND the seal — are
 * re-read on every call, so a revocation, or the backfill sealing an
 * already-running session, takes effect on the very next token acquisition
 * rather than at the next restart.
 *
 * Fail CLOSED on an unreadable consent store: `CONSENT_UNAVAILABLE`, never
 * `CONSENT_REQUIRED` and never "allow". This deliberately diverges from
 * `appleConsentGate`, which proceeds when the store cannot be read; FR25
 * mandates the opposite here, and Story 62.4 inherits the divergence when it
 * converts the Apple gate onto this interlock.
 */

import type { ConsentService } from '../../../services/kg/privacy/ConsentService';
import {
  classifyConsentAccess,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  type ConsentInterlockRecord,
} from '../../../services/kg/privacy/consentInterlock';

/** Human-readable messages paired with each refusal code. */
const CONSENT_REQUIRED_MESSAGE =
  'Consent for Gmail is missing or has been withdrawn';
const CONSENT_UNAVAILABLE_MESSAGE = 'Could not verify consent for Gmail';

/**
 * The narrow settings surface the gate needs. Deliberately structural rather
 * than `Pick<SettingsService, 'getSetting'>`: the guard below treats ANY
 * non-`true` payload as "not sealed", so the gate does not depend on
 * `getSetting`'s exact generic.
 */
export interface ConsentSealReader {
  getSetting(
    key: string
  ): Promise<{ success?: boolean; data?: unknown } | null>;
}

/** What a refusing gate reports. `null` means "allowed". */
export interface GmailConsentRefusal {
  code: typeof CONSENT_REQUIRED_CODE | typeof CONSENT_UNAVAILABLE_CODE;
  error: string;
}

/**
 * Consult the gate. Resolves `null` when access is permitted, or the refusal
 * to copy onto the caller's `ServiceResult`.
 */
export type GmailConsentGate = () => Promise<GmailConsentRefusal | null>;

export interface GmailConsentGateDependencies {
  consentService: Pick<ConsentService, 'getConsent'>;
  settingsService: ConsentSealReader;
}

/**
 * Read the seal exactly as `runConsentBackfill` does: `getSetting` resolves a
 * ServiceResult whose `data` is `null` when the setting is absent, and it is
 * NOT a discriminated union, so both halves are checked explicitly. Anything
 * other than a successful `true` means "not sealed".
 */
async function isSealed(settingsService: ConsentSealReader): Promise<boolean> {
  const result = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
  return result?.success === true && result.data === true;
}

/**
 * Compose the `gmail` consent gate over an injected consent reader and seal
 * reader.
 */
export function createGmailConsentGate(
  deps: GmailConsentGateDependencies
): GmailConsentGate {
  return async () => {
    try {
      const sealPresent = await isSealed(deps.settingsService);

      const result = await deps.consentService.getConsent('gmail');
      if (result?.success !== true) {
        return {
          code: CONSENT_UNAVAILABLE_CODE,
          error: CONSENT_UNAVAILABLE_MESSAGE,
        };
      }

      const decision = classifyConsentAccess(
        result.data as ConsentInterlockRecord | undefined,
        sealPresent
      );
      return decision === 'allow'
        ? null
        : { code: CONSENT_REQUIRED_CODE, error: CONSENT_REQUIRED_MESSAGE };
    } catch {
      // A THROWN read — from either store — is still an unread store, not a
      // declined one.
      return {
        code: CONSENT_UNAVAILABLE_CODE,
        error: CONSENT_UNAVAILABLE_MESSAGE,
      };
    }
  };
}
