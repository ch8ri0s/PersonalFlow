// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared consent + settings fixtures for the Apple Contacts harnesses.
 *
 * Story 62.4 inverted `appleConsentGate`: an ABSENT `mac_contacts` consent
 * record now refuses whenever the Story 62.1 backfill seal is present, and an
 * UNREADABLE consent store or seal refuses with `CONSENT_UNAVAILABLE`. So a
 * harness that exercises sync MECHANICS — not the gate — has to say which
 * side of that line it stands on, rather than relying on the old fail-open.
 *
 * Two shapes are legitimate, and they are NOT interchangeable:
 *   - {@link grantedMacContactsConsent}: the connector is consented. Use this
 *     for any harness that calls a gated method.
 *   - {@link neverGrantedConsent}: no record at all. Only safe on an UNSEALED
 *     store (`makeMacContactsSettingsFake({ sealed: false })`) or in harnesses
 *     that never reach a gate.
 *
 * An ABSENT settings port is neither: it is `CONSENT_UNAVAILABLE`, because an
 * unwired dependency is a wiring bug rather than evidence that the store is
 * unsealed.
 */
import { vi } from 'vitest';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../src/services/kg/privacy/consentInterlock';
import type { ConsentService } from '../../src/services/kg/privacy/ConsentService';

export const MAC_WRITE_BACK_SETTING_KEY = 'macContacts.writeBackEnabled';

/** The narrowed port both gate consumers actually depend on. */
export type ConsentPortFake = Pick<ConsentService, 'getConsent'>;

/**
 * No Consent record exists — refuses on a SEALED store, allows unsealed.
 *
 * Returns exactly what the real `getConsent` SYNTHESISES for an absent
 * entity. A `data: undefined` payload is NOT absence: the gates decode it as
 * malformed and refuse with `CONSENT_UNAVAILABLE` (Epic 62 retro item 23).
 */
export const neverGrantedConsent: ConsentPortFake = {
  getConsent: async (integrationType) => ({
    success: true as const,
    data: {
      integration_type: integrationType,
      granted: false,
      scopes: [],
      granted_at: null,
      revoked_at: null,
      source: 'user_granted',
    },
  }),
};

/** A granted, unrevoked `mac_contacts` consent — allows on both seal branches. */
export const grantedMacContactsConsent: ConsentPortFake = {
  getConsent: async (integrationType) => ({
    success: true as const,
    data: {
      integration_type: integrationType,
      granted: true,
      scopes: ['read_contacts', 'write_contacts'],
      granted_at: '2026-01-01T00:00:00.000Z',
      revoked_at: null,
      source: 'user_granted',
    },
  }),
};

export interface MacContactsSettingsFakeOptions {
  /** `privacy.consentBackfill.v1` — the Story 62.1 backfill seal. */
  sealed?: boolean;
  /** `macContacts.writeBackEnabled` — the write-direction toggle. */
  writeBackEnabled?: boolean;
  /** Payload for every OTHER key (connection flag, sync tokens, …). */
  defaultValue?: unknown;
}

/**
 * A settings fake that SWITCHES ON THE KEY.
 *
 * The seal and `macContacts.writeBackEnabled` are two independent axes of the
 * write-back truth table. A fake that returns one value for every key
 * collapses them into a single boolean, which cannot distinguish "sealed and
 * unconsented" from "write-back disabled" — and would pass just as happily
 * against an implementation that never reads the seal at all.
 */
export function makeMacContactsSettingsFake(
  options: MacContactsSettingsFakeOptions = {}
): {
  getSetting: ReturnType<typeof vi.fn>;
  setSetting: ReturnType<typeof vi.fn>;
} {
  const {
    sealed = true,
    writeBackEnabled = true,
    defaultValue = null,
  } = options;

  return {
    getSetting: vi.fn(async (key: string) => {
      if (key === CONSENT_BACKFILL_SEAL_KEY) {
        return { success: true, data: sealed ? true : null };
      }
      if (key === MAC_WRITE_BACK_SETTING_KEY) {
        return { success: true, data: writeBackEnabled };
      }
      return { success: true, data: defaultValue };
    }),
    setSetting: vi.fn(async () => ({ success: true })),
  };
}
