// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.1 — generic Epic-62 activation-consent gate for plugins.
 *
 * The same algorithm as `createGmailConsentGate`
 * (`src/plugins/gmail/services/gmailConsentGate.ts`), parameterised by
 * `integration_type`, so a plugin under the strict boundary (no
 * `src/services/**` import, type-only included) can be consent-gated without
 * copying the predicate. The decision itself is the shared pure
 * `classifyConsentAccess` (FR10: one predicate, never copied).
 *
 * `src/plugins/core/` is the sanctioned bridge between plugins and host
 * services; `consentInterlock` is pure with zero imports, so this runtime
 * import does not drag service code into a plugin.
 *
 * NOTHING is memoised: the consent record AND the backfill seal are re-read on
 * every call, so a revocation takes effect on the very next operation. Any
 * unreadable store fails CLOSED as `CONSENT_UNAVAILABLE` — never "allow" and
 * never `CONSENT_REQUIRED` (an unread store is not a declined one, FR25).
 */
import {
  classifyConsentAccess,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  decodeConsentRecord,
  decodeConsentSeal,
} from '../../services/kg/privacy/consentInterlock';
import type { PluginContext } from './types';

export {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
};

/** The `integration_type` vocabulary the host ConsentService accepts. */
export type ActivationConsentIntegrationType = Parameters<
  PluginContext['consentService']['getConsent']
>[0];

/**
 * The narrow settings surface the gate needs — structural so the runtime
 * payload validation at this authorization boundary stays explicit.
 */
export interface ActivationConsentSealReader {
  getSetting(
    key: string
  ): Promise<{ success?: boolean; data?: unknown } | null>;
}

export interface ActivationConsentGateDependencies {
  consentService: Pick<PluginContext['consentService'], 'getConsent'>;
  settingsService: ActivationConsentSealReader;
}

/** What a refusing gate reports. `null` means "allowed". */
export interface ActivationConsentRefusal {
  code: typeof CONSENT_REQUIRED_CODE | typeof CONSENT_UNAVAILABLE_CODE;
  error: string;
}

/** Consult the gate: `null` when allowed, else the refusal to propagate. */
export type ActivationConsentGate =
  () => Promise<ActivationConsentRefusal | null>;

/**
 * Compose the activation-consent gate for one `integration_type`.
 * `displayName` names the integration in the refusal messages.
 *
 * Both raw payloads go through the interlock's strict decoders: a failed or
 * malformed seal, or a record whose `granted` is not a boolean, is
 * unavailable and must not activate the compatibility allow branch.
 */
export function createActivationConsentGate(
  integrationType: ActivationConsentIntegrationType,
  deps: ActivationConsentGateDependencies,
  displayName: string = integrationType
): ActivationConsentGate {
  const unavailable: ActivationConsentRefusal = {
    code: CONSENT_UNAVAILABLE_CODE,
    error: `Could not verify consent for ${displayName}`,
  };
  const required: ActivationConsentRefusal = {
    code: CONSENT_REQUIRED_CODE,
    error: `Consent for ${displayName} is missing or has been withdrawn`,
  };

  return async () => {
    try {
      const seal = decodeConsentSeal(
        await deps.settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY)
      );
      if (seal === 'unavailable') return { ...unavailable };

      const result = await deps.consentService.getConsent(integrationType);
      const record =
        result?.success === true ? decodeConsentRecord(result.data) : null;
      if (record === null) return { ...unavailable };

      let decision = classifyConsentAccess(record, seal === 'sealed');

      // The only branch an unsealed store softens is an absent or unstamped
      // refusal. Re-read immediately before allowing it so a concurrently
      // completing startup backfill binds to this acquisition.
      if (
        decision === 'allow' &&
        seal === 'unsealed' &&
        record.granted !== true
      ) {
        const latestSeal = decodeConsentSeal(
          await deps.settingsService.getSetting(CONSENT_BACKFILL_SEAL_KEY)
        );
        if (latestSeal === 'unavailable') return { ...unavailable };
        decision = classifyConsentAccess(record, latestSeal === 'sealed');
      }

      return decision === 'allow' ? null : { ...required };
    } catch {
      // A THROWN read — from either store — is an unread store, not a
      // declined one.
      return { ...unavailable };
    }
  };
}
