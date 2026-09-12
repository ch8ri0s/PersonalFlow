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
 * `CONSENT_REQUIRED` and never "allow". Story 62.4 inverted Apple onto the
 * same interlock, so both plugins now refuse when the store cannot be read.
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
 * than `Pick<SettingsService, 'getSetting'>` so runtime payload validation is
 * explicit at this authorization boundary.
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
 * Read the seal as a three-state value. A successful `null`/`false` payload is
 * genuinely unsealed; a failed or malformed read is unavailable and must not
 * activate the compatibility allow branch.
 */
async function readSeal(
  settingsService: ConsentSealReader
): Promise<'sealed' | 'unsealed' | 'unavailable'> {
  const result = await settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY);
  if (result?.success !== true) return 'unavailable';
  if (result.data === true) return 'sealed';
  if (result.data === null || result.data === false) return 'unsealed';
  return 'unavailable';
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
      const seal = await readSeal(deps.settingsService);
      if (seal === 'unavailable') {
        return {
          code: CONSENT_UNAVAILABLE_CODE,
          error: CONSENT_UNAVAILABLE_MESSAGE,
        };
      }

      const result = await deps.consentService.getConsent('gmail');
      if (
        result?.success !== true ||
        result.data == null ||
        typeof result.data !== 'object'
      ) {
        return {
          code: CONSENT_UNAVAILABLE_CODE,
          error: CONSENT_UNAVAILABLE_MESSAGE,
        };
      }

      const record = result.data as ConsentInterlockRecord;
      let decision = classifyConsentAccess(record, seal === 'sealed');

      // The only policy branch softened by an unsealed store is an absent or
      // unstamped refusal. Re-read immediately before allowing it so a
      // concurrently completing startup backfill binds to this acquisition.
      if (
        decision === 'allow' &&
        seal === 'unsealed' &&
        record.granted !== true
      ) {
        const latestSeal = await readSeal(deps.settingsService);
        if (latestSeal === 'unavailable') {
          return {
            code: CONSENT_UNAVAILABLE_CODE,
            error: CONSENT_UNAVAILABLE_MESSAGE,
          };
        }
        decision = classifyConsentAccess(record, latestSeal === 'sealed');
      }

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
