// SPDX-License-Identifier: EUPL-1.2
/**
 * EntitySensitivityService — the user's "Keep private from AI assistants"
 * flag on a Contact or Company (Story 72.1, AD-22).
 *
 * The flag lives in the `entity_sensitivity` satellite (row presence =
 * Sensitive). Story 72.5's `AgentReadScope` reads it; nothing on the Agent
 * Surface may write it — the only callers are the renderer's
 * `kg:sensitivity:set` IPC channel and the merge carry-over / undo restore.
 *
 * A change and its `consent_change` audit commit together: both run in ONE
 * async `TransactionManager` transaction (the audit writes an AuditLog entity
 * through the facade, an async write, so `IDatabaseAccess.withTransaction`'s
 * synchronous callback cannot hold it). A failed audit throws, so the flag
 * rolls back. The graph-change emit is buffered by the transaction scope:
 * delivered after COMMIT, dropped on ROLLBACK.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { EntitySensitivityRepository } from '../../../repositories/EntitySensitivityRepository';
import {
  SENSITIVITY_ENTITY_TYPES,
  type SensitivityEntityType,
} from '../../../repositories/EntitySensitivityRepository.types';
import type { AuditLogService } from './AuditLogService';
import type { GraphChangePort } from '../graphChange/GraphChangePort';
import { TransactionManager } from '../TransactionManager';
import { AsyncMutex } from '../../../utils/AsyncMutex';
import { logger } from '../../../utils/logger';

/** Audit `integration` value, distinct from integration consent history. */
export const SENSITIVITY_AUDIT_INTEGRATION = 'entity_sensitivity';

/**
 * Serialises every sensitivity transaction on ONE global key. Module level on
 * purpose: async transactions share one connection-level depth counter, so
 * two interleaved writes would nest as savepoints and pop each other's
 * (same reasoning as `ConsentService`'s `consentWriteMutex`). Lock OUTER,
 * transaction INNER.
 *
 * Accepted residual: a NON-sensitivity async write that interleaves while a
 * sensitivity transaction is open joins it — the connection-level limit
 * `ConsentService` documents.
 */
const sensitivityWriteMutex = new AsyncMutex();
const SENSITIVITY_TRANSACTION_KEY = 'entity_sensitivity:transaction';

export interface EntitySensitivityServiceDeps {
  db: IDatabaseAccess;
  repository: EntitySensitivityRepository;
  /** Mandatory for writes: absent means every write fails closed. */
  auditLogService: Pick<AuditLogService, 'logEvent'> | null;
  graphChangePort: GraphChangePort;
  now?: () => Date;
}

export interface SetSensitiveInput {
  entity_id: string;
  sensitive: boolean;
}

export interface EntitySensitivity {
  entity_id: string;
  sensitive: boolean;
}

export interface SetSensitiveResult extends EntitySensitivity {
  /** False when the entity already had the requested value (no-op). */
  changed: boolean;
}

function isSensitivityEntityType(type: string): type is SensitivityEntityType {
  return (SENSITIVITY_ENTITY_TYPES as readonly string[]).includes(type);
}

function failure<T>(error: string, code: string): ServiceResult<T> {
  return { success: false, error, code };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class EntitySensitivityService {
  constructor(private readonly deps: EntitySensitivityServiceDeps) {}

  getSensitivity(entityId: string): Promise<ServiceResult<EntitySensitivity>> {
    try {
      return Promise.resolve({
        success: true,
        data: {
          entity_id: entityId,
          sensitive: this.deps.repository.isSensitive(entityId),
        },
      });
    } catch (error) {
      return Promise.resolve(failure(errorMessage(error), 'DATABASE_ERROR'));
    }
  }

  /** The Sensitive subset of `entityIds` (batch read behind the list locks). */
  getSensitiveIds(
    entityIds: readonly string[]
  ): Promise<ServiceResult<string[]>> {
    try {
      return Promise.resolve({
        success: true,
        data: this.deps.repository.getSensitiveIds(entityIds),
      });
    } catch (error) {
      return Promise.resolve(failure(errorMessage(error), 'DATABASE_ERROR'));
    }
  }

  async setSensitive(
    input: SetSensitiveInput
  ): Promise<ServiceResult<SetSensitiveResult>> {
    const release = await sensitivityWriteMutex.acquire(
      SENSITIVITY_TRANSACTION_KEY
    );
    try {
      const entityType = this.deps.repository.getCurrentEntityType(
        input.entity_id
      );
      if (entityType === null) {
        return failure('Entity not found', 'NOT_FOUND');
      }
      if (!isSensitivityEntityType(entityType)) {
        return failure(
          'Only contacts and companies can be kept private from AI assistants',
          'VALIDATION_ERROR'
        );
      }

      const current = this.deps.repository.isSensitive(input.entity_id);
      if (current === input.sensitive) {
        return {
          success: true,
          data: { ...input, changed: false },
        };
      }

      await new TransactionManager(this.deps.db).withTransaction(() =>
        this.writeAndAudit(input, entityType)
      );
      return { success: true, data: { ...input, changed: true } };
    } catch (error) {
      logger.error('Failed to change entity sensitivity', {
        entity_id: input.entity_id,
        errorMessage: errorMessage(error),
      });
      return failure(errorMessage(error), 'SENSITIVITY_WRITE_FAILED');
    } finally {
      release();
    }
  }

  /**
   * Transaction body: flag write, then the mandatory audit (sequential,
   * DB-only awaits), then the emit the scope delivers after COMMIT.
   */
  private async writeAndAudit(
    input: SetSensitiveInput,
    entityType: SensitivityEntityType
  ): Promise<void> {
    const auditLogService = this.deps.auditLogService;
    if (!auditLogService) {
      throw new Error('AuditLogService is unavailable');
    }

    if (input.sensitive) {
      const now = (this.deps.now ?? (() => new Date()))();
      this.deps.repository.mark(input.entity_id, now.toISOString());
    } else {
      this.deps.repository.unmark(input.entity_id);
    }

    // PII-free: generic description, metadata holds only id + new value.
    const audit = await auditLogService.logEvent(
      'consent_change',
      input.sensitive
        ? 'Entity marked private from AI assistants'
        : 'Entity no longer private from AI assistants',
      {
        integration: SENSITIVITY_AUDIT_INTEGRATION,
        processed_locally: true,
        metadata_json: JSON.stringify({
          entity_id: input.entity_id,
          sensitive: input.sensitive,
        }),
      }
    );
    if (audit?.success !== true) {
      throw new Error(
        `Sensitivity audit failed: ${audit?.error ?? 'unknown error'}`
      );
    }

    this.deps.graphChangePort.emit({
      entity_type: entityType,
      operation: 'updated',
      entity_ids: [input.entity_id],
    });
  }
}
