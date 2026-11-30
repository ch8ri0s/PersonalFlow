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
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import {
  type ConsentAuditEntry,
  type ConsentDecline,
  type ConsentSource,
  type HostConsent,
  type IntegrationConsent,
  type IntegrationType,
} from './ConsentService.types';
import {
  AUDIT_ACTION_VERB,
  DEFAULT_SCOPES,
  DUPLICATE_CONSENT_MARKER,
  absentConsent,
  consentLockKey,
  hostKeyOf,
  isMoreRecentlyStamped,
  normalizeConsentSource,
  normalizeRevokedAt,
  parseConsentDate,
  refuseAgentHost,
  requireHostId,
  revokedHostConsent,
  toConsentAuditEntry,
  unreadableConsent,
} from './consentRecords';
import type { ConsentAuditAction } from './consentAuditMetadata';

export type { ConsentAuditAction } from './consentAuditMetadata';
export type {
  ConsentAuditEntry,
  ConsentDecline,
  ConsentSource,
  HostConsent,
  IntegrationConsent,
  IntegrationType,
} from './ConsentService.types';
export { AGENT_HOST_INTEGRATION } from './ConsentService.types';
export {
  CORRUPT_CONSENT_AUDIT_MARKER,
  DUPLICATE_CONSENT_MARKER,
} from './consentRecords';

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
        refuseAgentHost(integrationType);
        return this.runConsentWrite(consentLockKey(integrationType), () =>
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
    source: ConsentSource,
    hostId?: AssistantHostId
  ): Promise<IntegrationConsent> {
    const resolvedScopes = scopes || DEFAULT_SCOPES[integrationType] || [];
    const now = new Date().toISOString();
    const hostKey = hostKeyOf(hostId);

    const existing = await this.findConsentEntity(integrationType, hostId);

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
      ...hostKey,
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
      resolvedScopes,
      hostId
    );

    return {
      integration_type: integrationType,
      ...hostKey,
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
      async () => {
        refuseAgentHost(integrationType);
        return this.runConsentWrite(consentLockKey(integrationType), () =>
          this.writeRevoke(integrationType)
        );
      },
      {
        service: this.serviceName,
        operation: 'revokeConsent',
      }
    );
  }

  /** Revoke body. Callers MUST run it through {@link runConsentWrite}. */
  private async writeRevoke(
    integrationType: IntegrationType,
    hostId?: AssistantHostId
  ): Promise<IntegrationConsent> {
    const now = new Date().toISOString();
    const hostKey = hostKeyOf(hostId);
    const existing = await this.findConsentEntity(integrationType, hostId);

    if (!existing) {
      if (!hostId) return { ...absentConsent(integrationType), ...hostKey };
      // Story 71.4 (Ignore = revoke): a never-granted (pending) host gets a
      // revoked Consent, audited, so it reads `revoked`.
      const record = revokedHostConsent(hostId, now);
      const created = await this.entityService.createEntity('Consent', record);
      if (!created.success)
        throw new Error(created.error || 'Failed to revoke');
      await this.createAuditEntry(integrationType, 'revoke', [], hostId);
      return record;
    }

    const previousScopes = existing.properties?.scopes || [];
    const updateResult = await this.entityService.updateEntity(existing.id, {
      properties: {
        integration_type: integrationType,
        ...hostKey,
        granted: false,
        scopes: [],
        revoked_at: now,
      },
    });
    if (!updateResult.success) {
      throw new Error(updateResult.error || 'Failed to revoke consent');
    }

    await this.createAuditEntry(
      integrationType,
      'revoke',
      previousScopes,
      hostId
    );

    return {
      integration_type: integrationType,
      ...hostKey,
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
        refuseAgentHost(integrationType);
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
        refuseAgentHost(integrationType);
        return this.readConsent(integrationType);
      },
      {
        service: this.serviceName,
        operation: 'getConsent',
      }
    );
  }

  /** Strict read shared by {@link getConsent} and {@link getHostConsent}. */
  private async readConsent(
    integrationType: IntegrationType,
    hostId?: AssistantHostId
  ): Promise<IntegrationConsent> {
    const hostKey = hostKeyOf(hostId);
    const existing = await this.findConsentEntity(integrationType, hostId);
    if (!existing) {
      return { ...absentConsent(integrationType), ...hostKey };
    }
    if (decodeConsentRecord(existing.properties) === null) {
      throw new Error(
        `Consent record for ${integrationType} is unreadable: not an object or granted is not a boolean`
      );
    }
    return {
      ...this.toIntegrationConsent(existing, integrationType),
      ...hostKey,
    };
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
        // `agent_host` is not an integration of the Privacy panel (71.3).
        const integrations = (
          Object.keys(DEFAULT_SCOPES) as IntegrationType[]
        ).filter((integration) => integration !== 'agent_host');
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
        refuseAgentHost(integrationType);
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

  // ==================== Assistant Host consent (Story 71.3) ====================
  // One Consent per host, keyed on `(agent_host, host_id)`, audited with
  // `host_id` in the metadata, locked per host. Only AgentHostGrantService
  // calls these (pinned by agent-host-grants-single-writer.test.ts).

  /**
   * Enable a host: grant its Consent (`revoked_at: null`) and audit it, in
   * one transaction under the host lock. `options.prepare` runs first in the
   * same transaction, so the paired `agent_host_grants` row commits or rolls
   * back with the grant.
   */
  async grantHostConsent(
    hostId: AssistantHostId,
    options: { prepare?: () => void } = {}
  ): Promise<ServiceResult<HostConsent>> {
    return this.hostWrite('grantHostConsent', hostId, (id) => {
      options.prepare?.();
      return this.writeGrant('agent_host', undefined, 'user_granted', id);
    });
  }

  /** Revoke a host: stamp `revoked_at` and audit. No Consent → absent. */
  async revokeHostConsent(
    hostId: AssistantHostId
  ): Promise<ServiceResult<HostConsent>> {
    return this.hostWrite('revokeHostConsent', hostId, (id) =>
      this.writeRevoke('agent_host', id)
    );
  }

  /** One host's consent; strict like {@link getConsent} (fails closed). */
  async getHostConsent(
    hostId: AssistantHostId
  ): Promise<ServiceResult<HostConsent>> {
    return safeExecute(
      async () =>
        (await this.readConsent(
          'agent_host',
          requireHostId(hostId)
        )) as HostConsent,
      { service: this.serviceName, operation: 'getHostConsent' }
    );
  }

  /**
   * Run `body` under the host lock in one transaction, serialised with every
   * other consent transaction (a grant row and its audit, written together).
   */
  async runHostGrantWrite<T>(
    hostId: AssistantHostId,
    body: () => Promise<T>
  ): Promise<T> {
    const host = requireHostId(hostId);
    return this.runConsentWrite(consentLockKey('agent_host', host), body);
  }

  private hostWrite(
    operation: string,
    hostId: AssistantHostId,
    write: (id: AssistantHostId) => Promise<IntegrationConsent>
  ): Promise<ServiceResult<HostConsent>> {
    return safeExecute(
      async () =>
        (await this.runHostGrantWrite(hostId, () =>
          write(hostId)
        )) as HostConsent,
      { service: this.serviceName, operation }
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
    lockKey: string,
    body: () => Promise<T>
  ): Promise<T> {
    const releaseIntegration = await consentWriteMutex.acquire(lockKey);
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
    integrationType: IntegrationType,
    hostId?: AssistantHostId
  ): Promise<Entity | null> {
    // `host_id` is allowlisted in EntityQueryBuilder: an unlisted key would be
    // dropped silently and the lookup would widen to every host's row.
    const queryResult = await this.entityService.queryEntities({
      type: 'Consent',
      properties: hostId
        ? { integration_type: integrationType, host_id: hostId }
        : { integration_type: integrationType },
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
    scopes: string[],
    hostId?: AssistantHostId
  ): Promise<void> {
    if (!this.auditLogService) {
      throw new Error('AuditLogService is unavailable');
    }

    const result = await this.auditLogService.logEvent(
      'consent_change',
      hostId
        ? `Consent ${AUDIT_ACTION_VERB[action]} for ${integrationType} ${hostId}`
        : `Consent ${AUDIT_ACTION_VERB[action]} for ${integrationType}`,
      {
        integration: integrationType,
        processed_locally: true,
        metadata_json: JSON.stringify(
          hostId ? { action, scopes, host_id: hostId } : { action, scopes }
        ),
      }
    );
    if (result?.success !== true) {
      throw new Error(
        `Failed to create consent audit entry: ${result?.error ?? 'unknown'}`
      );
    }
  }
}
