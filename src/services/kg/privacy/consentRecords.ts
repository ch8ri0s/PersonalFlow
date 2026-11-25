// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure helpers behind ConsentService: default scopes, the record shapes it
 * synthesises, stored-value normalisation, duplicate-row recency, the
 * history projection, and the Assistant Host guards (Story 71.3). Split out
 * of `ConsentService.ts` so the service stays under the file-size limit.
 * No I/O apart from the corrupt-row warning.
 */
import type { Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import {
  decodeConsentAuditMetadata,
  type ConsentAuditAction,
} from './consentAuditMetadata';
import {
  isAssistantHostId,
  type AssistantHostId,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type {
  ConsentAuditEntry,
  ConsentSource,
  HostConsent,
  IntegrationConsent,
  IntegrationType,
} from './ConsentService.types';

/**
 * Past participle per action. Replaces the `${action}ed` template, which
 * rendered "grandfathereded" and "declineed".
 */
export const AUDIT_ACTION_VERB: Record<ConsentAuditAction, string> = {
  grant: 'granted',
  revoke: 'revoked',
  grandfather: 'grandfathered',
  decline: 'declined',
  update: 'updated',
};

/**
 * Generic consent methods key on `integration_type` alone. An `agent_host`
 * consent is keyed on `(agent_host, host_id)`, so a generic call for it
 * would match ANY host's row: refuse it instead (Story 71.3).
 */
export function refuseAgentHost(integrationType: IntegrationType): void {
  if (integrationType === 'agent_host') {
    throw new Error(
      'agent_host consent needs a host_id: use the Assistant Host methods'
    );
  }
}

/** Refuse a host id outside the closed `AssistantHostId` union. */
export function requireHostId(hostId: unknown): AssistantHostId {
  if (!isAssistantHostId(hostId)) {
    throw new Error('Unknown Assistant Host id');
  }
  return hostId;
}

/** The per-integration lock key; a host consent locks per host. */
export function consentLockKey(
  integrationType: IntegrationType,
  hostId?: AssistantHostId
): string {
  return hostId
    ? `consent:${integrationType}:${hostId}`
    : `consent:${integrationType}`;
}

/**
 * Records written before Story 62.1 carry no `source`. They pre-date the
 * backfill, so they can only have come from an explicit in-app grant.
 */
export function normalizeConsentSource(value: unknown): ConsentSource {
  return value === 'grandfathered' ? 'grandfathered' : 'user_granted';
}

/** Parse a consent date string; null when absent or unparseable. */
export function parseConsentDate(value: unknown): string | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

/**
 * FR30: a non-null revoked_at that fails Date.parse must still refuse when
 * granted is true. Nulling it would make the interlock allow — keep a sentinel.
 */
export function normalizeRevokedAt(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) {
    return parseConsentDate(value) ?? 'INVALID_REVOKED_AT';
  }
  if (value != null) return 'INVALID_REVOKED_AT';
  return null;
}

/**
 * Greppable marker logged when more than one live `Consent` row matches a
 * single `integration_type` (Story 62.3 AC12, FR31).
 */
export const DUPLICATE_CONSENT_MARKER = 'DUPLICATE_CONSENT_RECORDS';

/**
 * Greppable marker logged on every history read, once per `consent_change`
 * AuditLog row whose `metadata_json` does not decode (DW-183). The row is
 * still returned by `getConsentHistory`, flagged `unreadable: true` — never
 * as a `grant`.
 */
export const CORRUPT_CONSENT_AUDIT_MARKER = 'CORRUPT_CONSENT_AUDIT_ROW';

/** Epoch millis for a stamp, or -Infinity when absent/unparseable. */
export function stampMillis(value: unknown): number {
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  }
  if (typeof value !== 'string') return Number.NEGATIVE_INFINITY;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/**
 * How recently a Consent row was stamped: `max(revoked_at, granted_at,
 * created_at)`. `revokeConsent` writes no `granted_at`, so a null there on a
 * revoked row is expected rather than a defect to go fix.
 */
export function consentRecency(entity: Entity): number {
  return Math.max(
    stampMillis(entity.properties?.revoked_at),
    stampMillis(entity.properties?.granted_at),
    stampMillis(entity.created_at)
  );
}

/**
 * Newest stamp wins. Ties break on `id` STRING comparison — `localeCompare`
 * is locale-sensitive and therefore not deterministic across machines.
 */
export function isMoreRecentlyStamped(
  candidate: Entity,
  best: Entity
): boolean {
  const candidateStamp = consentRecency(candidate);
  const bestStamp = consentRecency(best);
  if (candidateStamp !== bestStamp) return candidateStamp > bestStamp;
  return candidate.id > best.id;
}

/** Default scopes per integration */
export const DEFAULT_SCOPES: Record<IntegrationType, string[]> = {
  gmail: ['read_emails', 'read_contacts', 'read_calendar'],
  mac_contacts: ['read_contacts', 'write_contacts'],
  linkedin: ['read_profile', 'read_connections'],
  outlook: ['read_contacts'],
  ai_cloud_anthropic: ['text_generation'],
  ai_cloud_openai: ['text_generation'],
  ai_cloud_mistral: ['text_generation'],
  agent_host: ['agent_tools'],
};

/** The record synthesised when no Consent entity exists for an integration. */
export function absentConsent(
  integrationType: IntegrationType
): IntegrationConsent {
  return {
    integration_type: integrationType,
    granted: false,
    scopes: [],
    granted_at: null,
    revoked_at: null,
    source: 'user_granted',
  };
}

/**
 * The Consent recorded when a host that was never granted (pending) is
 * revoked (Story 71.4: Ignore = revoke): not granted, `revoked_at` set, so
 * the host reads `revoked` and Enable grants it like any revoked host.
 */
export function revokedHostConsent(
  hostId: AssistantHostId,
  now: string
): HostConsent {
  return {
    integration_type: 'agent_host',
    host_id: hostId,
    granted: false,
    scopes: [],
    granted_at: null,
    revoked_at: now,
    // `user_granted` is the only non-grandfathered `ConsentSource`; this row
    // was never granted, which `granted: false` / `granted_at: null` mark.
    source: 'user_granted',
  };
}

/**
 * The bulk-list placeholder for an integration whose stored row could not be
 * read: the absent shape plus `unreadable: true`, which is the part readers
 * must act on — `granted: false` only fills the shape.
 */
export function unreadableConsent(
  integrationType: IntegrationType
): IntegrationConsent {
  return { ...absentConsent(integrationType), unreadable: true };
}

/**
 * Project a stored `consent_change` AuditLog row onto the history shape. A
 * row whose metadata does not decode is kept as an `unreadable` entry and
 * logged with {@link CORRUPT_CONSENT_AUDIT_MARKER} — ids only, never the raw
 * metadata content.
 */
export function toConsentAuditEntry(
  entity: Entity,
  integrationType: IntegrationType
): ConsentAuditEntry {
  const timestamp = entity.properties?.timestamp || entity.created_at;
  const metadata = decodeConsentAuditMetadata(entity.properties?.metadata_json);
  if (metadata) {
    return {
      id: entity.id,
      integration_type: integrationType,
      action: metadata.action,
      scopes: metadata.scopes,
      timestamp,
    };
  }
  logger.warn(
    `${CORRUPT_CONSENT_AUDIT_MARKER}: consent audit row ${entity.id} for ${integrationType} has unreadable metadata; listing it as unreadable`,
    { audit_id: entity.id, integration_type: integrationType }
  );
  return {
    id: entity.id,
    integration_type: integrationType,
    action: null,
    scopes: [],
    timestamp,
    unreadable: true,
  };
}

/** The `host_id` key a host consent carries; nothing for an integration. */
export function hostKeyOf(hostId: AssistantHostId | undefined): {
  host_id?: AssistantHostId;
} {
  return hostId ? { host_id: hostId } : {};
}
