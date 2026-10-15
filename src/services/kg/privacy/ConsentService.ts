// SPDX-License-Identifier: EUPL-1.2
/**
 * ConsentService - Manages per-integration consent in the Knowledge Graph
 *
 * Stores Consent entities and AuditLog entities for tracking user consent
 * decisions for each integration (Gmail, Mac Contacts, LinkedIn, etc.).
 *
 * Story 6-4: Manage Consent Per Integration
 */
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { EntityServiceFacade } from '../EntityServiceFacade';
import type { AuditLogService } from './AuditLogService';
import { extractEntitiesFromResult } from '../../../utils/extractEntities';
import { AsyncMutex } from '../../../utils/AsyncMutex';
import { TransactionManager } from '../TransactionManager';
import { decodeConsentRecord } from './consentInterlock';
import {
  decodeConsentAuditMetadata,
  type ConsentAuditAction,
} from './consentAuditMetadata';

export type { ConsentAuditAction } from './consentAuditMetadata';

/** Known integration types */
export type IntegrationType =
  | 'gmail'
  | 'mac_contacts'
  | 'linkedin'
  | 'outlook'
  | 'ai_cloud_anthropic'
  | 'ai_cloud_openai'
  | 'ai_cloud_mistral';

/**
 * How a consent record came to exist (Story 62.1, FR18).
 *
 * `user_granted` means a human clicked Allow. `grandfathered` means the
 * startup backfill inferred consent from an integration that was already
 * connected before consent-on-activation existed — the app must never claim
 * the user clicked something they did not.
 */
export type ConsentSource = 'user_granted' | 'grandfathered';

/**
 * Past participle per action. Replaces the `${action}ed` template, which
 * rendered "grandfathereded" and "declineed".
 */
const AUDIT_ACTION_VERB: Record<ConsentAuditAction, string> = {
  grant: 'granted',
  revoke: 'revoked',
  grandfather: 'grandfathered',
  decline: 'declined',
};

/**
 * Serialises check-then-write per `integration_type`. MODULE level on purpose:
 * a single host `ConsentService` is constructed in `ElectronAdapter` and
 * injected via `PluginContext.consentService` / privacy handlers. Plugins
 * and handlers must not `new` it. An instance field would only serialise one
 * copy if a second construction slipped in.
 *
 * Lock OUTER, transaction INNER (Epic 62 retro action 20). Inside the lock,
 * the lookup, the Consent create/update and the mandatory `consent_change`
 * audit run in ONE SQLite transaction (`runConsentWrite`), so a failed audit
 * rolls the Consent mutation back instead of leaving a committed decision
 * behind a reported failure. The async `TransactionManager.withTransaction`
 * is used because `IDatabaseAccess.withTransaction` takes a SYNCHRONOUS
 * callback and these writes are async. The transaction does not replace the
 * lock: async callers sharing one connection are not isolated from each other,
 * so check-then-write still needs this mutex.
 *
 * Consent transactions are additionally serialised on ONE global key
 * ({@link CONSENT_TRANSACTION_KEY}), taken inside the per-integration lock:
 * every transaction shares one connection-level depth counter, so two
 * interleaved consent writes — even for DIFFERENT integrations — would nest
 * as savepoints and pop each other's, committing a failed write or undoing
 * a reported success.
 *
 * Accepted residuals (the trade every async `withTransaction` user makes):
 * - rolled-back Consent/AuditLog creates and updates still emit their
 *   created/updated entity events, despite `PluginEntityChange`'s post-commit
 *   contract (`src/plugins/core/types.ts`); the only subscriber,
 *   `AppleWriteBackTap`, does nothing for these ids, and embeddings skip
 *   Consent/AuditLog;
 * - a rolled-back create leaves an unreachable entity-cache entry
 *   (`findConsentEntity` reads SQL, not the cache);
 * - a read interleaved between awaits on the shared connection can glimpse an
 *   uncommitted grant — far narrower than the committed-then-failed state
 *   this replaced;
 * - a NON-consent async write that interleaves while a consent transaction is
 *   open joins it and is rolled back with it. Accepted and deferred: a
 *   connection-level limitation the global key cannot reach.
 */
const consentWriteMutex = new AsyncMutex();

/** Global {@link consentWriteMutex} key serialising every consent transaction. */
const CONSENT_TRANSACTION_KEY = 'consent:transaction';

/**
 * Records written before Story 62.1 carry no `source`. They pre-date the
 * backfill, so they can only have come from an explicit in-app grant.
 */
function normalizeConsentSource(value: unknown): ConsentSource {
  return value === 'grandfathered' ? 'grandfathered' : 'user_granted';
}

/** Parse a consent date string; null when absent or unparseable. */
function parseConsentDate(value: unknown): string | null {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
    ? value
    : null;
}

/**
 * FR30: a non-null revoked_at that fails Date.parse must still refuse when
 * granted is true. Nulling it would make the interlock allow — keep a sentinel.
 */
function normalizeRevokedAt(value: unknown): string | null {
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
function stampMillis(value: unknown): number {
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
function consentRecency(entity: Entity): number {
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
function isMoreRecentlyStamped(candidate: Entity, best: Entity): boolean {
  const candidateStamp = consentRecency(candidate);
  const bestStamp = consentRecency(best);
  if (candidateStamp !== bestStamp) return candidateStamp > bestStamp;
  return candidate.id > best.id;
}

/** Consent state for a single integration */
export interface IntegrationConsent {
  integration_type: IntegrationType;
  granted: boolean;
  scopes: string[];
  granted_at: string | null;
  revoked_at: string | null;
  /** Provenance of the grant (Story 62.1). */
  source: ConsentSource;
  /**
   * Set only by {@link ConsentService.getAllConsents} on a placeholder for an
   * integration whose stored row could not be read (Epic 62 retro item 23).
   * Its `granted: false` is NOT a decision. The renderer's status cards (via
   * `consentBlocked.ts`) and the Settings consent row map the marker to
   * `CONSENT_UNAVAILABLE` / "Could not verify", matching that integration's
   * own gate. `useConsent().hasConsent` does not read the marker and treats
   * the placeholder as not granted; it has no production caller, since the
   * connect disclosure gate reads `privacyClient.hasConsent` fresh.
   */
  unreadable?: boolean;
}

/** Outcome of an audit-only decline (Story 62.2). No Consent entity exists. */
export interface ConsentDecline {
  integration_type: IntegrationType;
  scopes: string[];
  declined_at: string;
}

/** Audit log entry for consent changes */
export interface ConsentAuditEntry {
  id: string;
  integration_type: IntegrationType;
  /** `null` only on an {@link ConsentAuditEntry.unreadable} row. */
  action: ConsentAuditAction | null;
  scopes: string[];
  timestamp: string;
  /**
   * Set only by {@link ConsentService.getConsentHistory} on a row whose stored
   * `metadata_json` could not be decoded (DW-183): missing, not a JSON object,
   * an unknown action, or scopes that are not a string array. Its
   * `action: null` and `scopes: []` are NOT a recorded decision — they only
   * fill the shape. The row is kept, not dropped: a missing corrupt `revoke`
   * after a `grant` would make the trail read as "still granted".
   */
  unreadable?: boolean;
}

/** Default scopes per integration */
const DEFAULT_SCOPES: Record<IntegrationType, string[]> = {
  gmail: ['read_emails', 'read_contacts', 'read_calendar'],
  mac_contacts: ['read_contacts', 'write_contacts'],
  linkedin: ['read_profile', 'read_connections'],
  outlook: ['read_contacts'],
  ai_cloud_anthropic: ['text_generation'],
  ai_cloud_openai: ['text_generation'],
  ai_cloud_mistral: ['text_generation'],
};

/** The record synthesised when no Consent entity exists for an integration. */
function absentConsent(integrationType: IntegrationType): IntegrationConsent {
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
 * The bulk-list placeholder for an integration whose stored row could not be
 * read: the absent shape plus `unreadable: true`, which is the part readers
 * must act on — `granted: false` only fills the shape.
 */
function unreadableConsent(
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
function toConsentAuditEntry(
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

export class ConsentService extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private readonly entityService: EntityServiceFacade,
    private readonly auditLogService?: AuditLogService
  ) {
    super('ConsentService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Grant consent for an integration
   * Creates or updates Consent entity and creates AuditLog entity
   */
  async grantConsent(
    integrationType: IntegrationType,
    scopes?: string[],
    source: ConsentSource = 'user_granted'
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        // The guard AND the write live inside one critical section — the
        // "already exists?" check is worthless if a concurrent call can slip
        // between it and the write (Story 62.1 AC12).
        return this.runConsentWrite(integrationType, () =>
          this.writeGrant(integrationType, scopes, source)
        );
      },
      {
        service: this.serviceName,
        operation: 'grantConsent',
      }
    );
  }

  /**
   * Check-then-write body of {@link grantConsent}. Callers MUST run it through
   * {@link runConsentWrite}.
   */
  private async writeGrant(
    integrationType: IntegrationType,
    scopes: string[] | undefined,
    source: ConsentSource
  ): Promise<IntegrationConsent> {
    const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];
    const now = new Date().toISOString();

    const existing = await this.findConsentEntity(integrationType);

    // AC3 — provenance never downgrades. A `grandfathered` write against an
    // existing record leaves it untouched and reports success: the update
    // branch below unconditionally restamps `granted_at`, which would rewrite
    // a genuine user grant as a machine inference. This is also what makes the
    // backfill idempotent (AC9) without a caller-side pre-check.
    if (existing && source === 'grandfathered') {
      const consent = this.toIntegrationConsent(existing, integrationType);
      if (consent.source === 'grandfathered') {
        await this.ensureAuditEntry(
          integrationType,
          'grandfather',
          consent.scopes
        );
      }
      return consent;
    }

    const properties = {
      integration_type: integrationType,
      granted: true,
      scopes: resolvedScopes,
      granted_at: now,
      revoked_at: null,
      source,
    };

    if (existing) {
      const updateResult = await this.entityService.updateEntity(existing.id, {
        properties,
      });
      if (!updateResult.success) {
        throw new Error(updateResult.error || 'Failed to update consent');
      }
    } else {
      const createResult = await this.entityService.createEntity(
        'Consent',
        properties
      );
      if (!createResult.success) {
        throw new Error(createResult.error || 'Failed to create consent');
      }
    }

    await this.createAuditEntry(
      integrationType,
      source === 'grandfathered' ? 'grandfather' : 'grant',
      resolvedScopes
    );

    return {
      integration_type: integrationType,
      granted: true,
      scopes: resolvedScopes,
      granted_at: now,
      revoked_at: null,
      source,
    };
  }

  /**
   * Revoke consent for an integration
   * Updates Consent entity and creates AuditLog entity
   */
  async revokeConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () =>
        this.runConsentWrite(integrationType, () =>
          this.writeRevoke(integrationType)
        ),
      {
        service: this.serviceName,
        operation: 'revokeConsent',
      }
    );
  }

  /** Revoke body. Callers MUST run it through {@link runConsentWrite}. */
  private async writeRevoke(
    integrationType: IntegrationType
  ): Promise<IntegrationConsent> {
    const now = new Date().toISOString();
    const existing = await this.findConsentEntity(integrationType);

    if (!existing) {
      return absentConsent(integrationType);
    }

    const previousScopes = existing.properties?.scopes || [];
    const updateResult = await this.entityService.updateEntity(existing.id, {
      properties: {
        integration_type: integrationType,
        granted: false,
        scopes: [],
        revoked_at: now,
      },
    });
    if (!updateResult.success) {
      throw new Error(updateResult.error || 'Failed to revoke consent');
    }

    await this.createAuditEntry(integrationType, 'revoke', previousScopes);

    return {
      integration_type: integrationType,
      granted: false,
      scopes: [],
      granted_at: existing.properties?.granted_at || null,
      revoked_at: now,
      source: normalizeConsentSource(existing.properties?.source),
    };
  }

  /**
   * Repair a grandfathered consent whose original audit write failed.
   * The backfill retries while unsealed, so this check makes that retry
   * idempotent without duplicating an audit that already persisted.
   */
  private async ensureAuditEntry(
    integrationType: IntegrationType,
    action: ConsentAuditAction,
    scopes: string[]
  ): Promise<void> {
    const rows = await this.queryConsentAuditRows(integrationType);
    // Deliberately matches on `action` alone, more leniently than
    // `getConsentHistory`'s strict decoder: this is an idempotency check. A
    // strict match would append a fresh, equally unreadable row on every
    // unsealed retry when the scopes come from a corrupt Consent row.
    const alreadyRecorded = rows.some((entity) => {
      try {
        const metadata = JSON.parse(
          String(entity.properties?.metadata_json ?? '')
        );
        return metadata.action === action;
      } catch {
        return false;
      }
    });
    if (!alreadyRecorded) {
      await this.createAuditEntry(integrationType, action, scopes);
    }
  }

  /**
   * Record that the user declined a consent disclosure (Story 62.2, FR20).
   *
   * Audit-only on purpose: a decline writes NO Consent entity. Minting a
   * `granted: false` record would make "a record exists" indistinguishable
   * from "the user answered Allow" for the activation gates 62.3/62.4 build
   * on, and would give the user a stored decision they never asked to keep.
   *
   * Audit persistence is authoritative: a failed write fails this operation.
   * The renderer may still close the dialog, but it receives/logs the failure.
   */
  async recordDecline(
    integrationType: IntegrationType,
    scopes?: string[]
  ): Promise<ServiceResult<ConsentDecline>> {
    return safeExecute(
      async () => {
        const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];

        await this.createAuditEntry(integrationType, 'decline', resolvedScopes);

        return {
          integration_type: integrationType,
          scopes: resolvedScopes,
          declined_at: new Date().toISOString(),
        };
      },
      {
        service: this.serviceName,
        operation: 'recordDecline',
      }
    );
  }

  /**
   * Get current consent state for a specific integration.
   *
   * Strict on a stored row (FR25): one whose properties are not an object, or
   * whose `granted` is not a boolean, is UNREADABLE and fails the read
   * (`success: false`), so every gate reports `CONSENT_UNAVAILABLE`.
   * Projecting it to `granted: false` would read as "declined" on a sealed
   * store and as absence-allows on an unsealed one.
   * `writeGrant`'s grandfather branch deliberately stays lenient (it reads the
   * row through `toIntegrationConsent`, not here) so one corrupt row cannot
   * block the backfill seal for every integration.
   */
  async getConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<IntegrationConsent>> {
    return safeExecute(
      async () => {
        const existing = await this.findConsentEntity(integrationType);

        if (!existing) {
          return absentConsent(integrationType);
        }

        if (decodeConsentRecord(existing.properties) === null) {
          throw new Error(
            `Consent record for ${integrationType} is unreadable: not an object or granted is not a boolean`
          );
        }

        return this.toIntegrationConsent(existing, integrationType);
      },
      {
        service: this.serviceName,
        operation: 'getConsent',
      }
    );
  }

  /**
   * Get all consent states for all integrations.
   *
   * Never drops a row and never fails the list on one bad integration (Epic 62
   * retro item 23). An integration whose `getConsent` fails — a malformed row
   * or a failed query — comes back as an {@link unreadableConsent} placeholder
   * flagged `unreadable: true`, so only that integration reads as
   * `CONSENT_UNAVAILABLE`. Dropping it would look absent ("declined" on a
   * sealed store, unblocked on an unsealed one); failing the list would make
   * every healthy integration look unknown and hide its Revoke control.
   */
  async getAllConsents(): Promise<ServiceResult<IntegrationConsent[]>> {
    return safeExecute(
      async () => {
        const integrations = Object.keys(DEFAULT_SCOPES) as IntegrationType[];
        const consents: IntegrationConsent[] = [];

        for (const integration of integrations) {
          const result = await this.getConsent(integration);
          if (result.success && result.data) {
            consents.push(result.data);
            continue;
          }
          logger.warn(
            `Consent for ${integration} is unreadable; listing it as unreadable: ${result.error ?? 'unknown error'}`,
            { integration_type: integration }
          );
          consents.push(unreadableConsent(integration));
        }

        return consents;
      },
      {
        service: this.serviceName,
        operation: 'getAllConsents',
      }
    );
  }

  /**
   * Get consent change history for an integration (audit trail), in query
   * order.
   *
   * A failed AuditLog query fails the read (`success: false`, DW-181): an
   * empty list would claim "no audit trail" when the trail could not be read.
   * A query that cannot parse a row (its stored `properties` column is not
   * valid JSON) fails the read like any other query failure. A row whose
   * `metadata_json` is corrupt does not fail the list and is never dropped or
   * defaulted (DW-183): it comes back flagged `unreadable: true` with
   * `action: null` (see {@link ConsentAuditEntry.unreadable}) and is logged
   * with {@link CORRUPT_CONSENT_AUDIT_MARKER}. Healthy rows carry no
   * `unreadable`.
   */
  async getConsentHistory(
    integrationType: IntegrationType
  ): Promise<ServiceResult<ConsentAuditEntry[]>> {
    return safeExecute(
      async () => {
        const rows = await this.queryConsentAuditRows(integrationType);
        return rows.map((entity) =>
          toConsentAuditEntry(entity, integrationType)
        );
      },
      {
        service: this.serviceName,
        operation: 'getConsentHistory',
      }
    );
  }

  /**
   * Check if consent is granted for a specific integration
   */
  async hasConsent(
    integrationType: IntegrationType
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const result = await this.getConsent(integrationType);
        return result.success && result.data?.granted === true;
      },
      {
        service: this.serviceName,
        operation: 'hasConsent',
      }
    );
  }

  // ==================== Private Helpers ====================

  /**
   * Run a consent write path — lookup, Consent create/update and its mandatory
   * audit — in ONE SQLite transaction, so any failure (audit `success:false`,
   * audit service absent, a failed write) rolls the Consent mutation back.
   *
   * Lock order: per-integration lock → global {@link CONSENT_TRANSACTION_KEY}
   * → transaction; both locks are released after commit/rollback. The global
   * key exists because transaction depth is per connection, not per
   * integration (see the comment on {@link consentWriteMutex}).
   *
   * Built per call from `this.db`: nesting depth lives in the database
   * service (savepoints), so a local `TransactionManager` is safe. Awaits in
   * `body` must stay sequential (no `Promise.all`) and DB-only — no network or
   * file I/O while the write transaction is open.
   */
  private async runConsentWrite<T>(
    integrationType: IntegrationType,
    body: () => Promise<T>
  ): Promise<T> {
    const releaseIntegration = await consentWriteMutex.acquire(
      `consent:${integrationType}`
    );
    try {
      const releaseTransaction = await consentWriteMutex.acquire(
        CONSENT_TRANSACTION_KEY
      );
      try {
        return await new TransactionManager(
          this.db as IDatabaseAccess
        ).withTransaction(body);
      } finally {
        releaseTransaction();
      }
    } finally {
      releaseIntegration();
    }
  }

  /**
   * Project a stored Consent entity onto the public shape. Date strings are
   * validated because stored values may be corrupt from earlier versions.
   */
  private toIntegrationConsent(
    entity: Entity,
    integrationType: IntegrationType
  ): IntegrationConsent {
    const granted = entity.properties?.granted === true;
    return {
      integration_type: entity.properties?.integration_type || integrationType,
      granted,
      scopes: entity.properties?.scopes || [],
      granted_at: parseConsentDate(entity.properties?.granted_at),
      revoked_at: normalizeRevokedAt(entity.properties?.revoked_at),
      source: normalizeConsentSource(entity.properties?.source),
    };
  }

  /**
   * Find the authoritative consent entity for an integration (FR31).
   *
   * `{ limit: 1 }` is deliberately NOT passed: with it, a duplicate condition
   * is invisible and cannot be logged, and the single row that comes back is
   * the newest-CREATED one under the builder's default `ORDER BY created_at
   * DESC` — which is not the same ordering as most recently STAMPED.
   *
   * Only genuinely distinct live rows can produce a count > 1:
   * `buildWhereClause` unconditionally adds `is_current = 1` and
   * `deleted_at IS NULL`, so superseded entity versions never surface here.
   */
  private async findConsentEntity(
    integrationType: IntegrationType
  ): Promise<Entity | null> {
    const queryResult = await this.entityService.queryEntities({
      type: 'Consent',
      properties: { integration_type: integrationType },
    });

    // AC5/FR25: a failed query must NOT look like "absent" (which sealed
    // installs map to CONSENT_REQUIRED). Propagate so safeExecute returns
    // success:false and the gate emits CONSENT_UNAVAILABLE.
    if (queryResult?.success !== true) {
      throw new Error(
        `Consent query failed for ${integrationType}: ${queryResult?.error ?? 'unknown'}`
      );
    }

    const entities = extractEntitiesFromResult(queryResult);
    if (entities.length === 0) return null;
    if (entities.length === 1) return entities[0];

    logger.warn(
      `${DUPLICATE_CONSENT_MARKER}: ${entities.length} live Consent entities for ${integrationType}; using the most recently stamped one`,
      { integration_type: integrationType, duplicate_count: entities.length }
    );

    return entities.reduce(
      (best, candidate) =>
        isMoreRecentlyStamped(candidate, best) ? candidate : best,
      entities[0]
    );
  }

  /**
   * Every live `consent_change` AuditLog row for an integration. A failed or
   * missing query result THROWS: `extractEntitiesFromResult` maps any result
   * without `data` to `[]`, which would read as "no audit trail" (DW-181).
   * Shared by {@link ensureAuditEntry} and {@link getConsentHistory}.
   */
  private async queryConsentAuditRows(
    integrationType: IntegrationType
  ): Promise<Entity[]> {
    const queryResult = await this.entityService.queryEntities({
      type: 'AuditLog',
      properties: {
        event_type: 'consent_change',
        integration: integrationType,
      },
    });
    if (queryResult?.success !== true) {
      throw new Error(
        `Consent audit query failed for ${integrationType}: ${queryResult?.error ?? 'unknown'}`
      );
    }
    return extractEntitiesFromResult(queryResult);
  }

  /**
   * Log a consent change to the audit log
   */
  private async createAuditEntry(
    integrationType: IntegrationType,
    action: ConsentAuditAction,
    scopes: string[]
  ): Promise<void> {
    if (!this.auditLogService) {
      throw new Error('AuditLogService is unavailable');
    }

    const result = await this.auditLogService.logEvent(
      'consent_change',
      `Consent ${AUDIT_ACTION_VERB[action]} for ${integrationType}`,
      {
        integration: integrationType,
        processed_locally: true,
        metadata_json: JSON.stringify({
          action,
          scopes,
        }),
      }
    );
    if (result?.success !== true) {
      throw new Error(
        `Failed to create consent audit entry: ${result?.error ?? 'unknown'}`
      );
    }
  }
}
