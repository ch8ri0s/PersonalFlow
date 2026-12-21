// SPDX-License-Identifier: EUPL-1.2
import { DatabaseService as BaseDatabaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { boolToSqlite } from '../../../utils/sqliteBooleans';
import { v4 as uuidv4 } from 'uuid';
import type {
  Entity,
  EntityType,
  CreateEntityOptions,
  UpdateEntityOptions,
} from '../EntityService.types';
import { ValidationService } from '../ValidationService';
import { EntityEventEmitter } from '../events/EntityEventEmitter';
import { deferToCommit } from '../graphChange/graphChangeScope';
import { EntityEmbeddingRepository } from '../../../repositories/entity/EntityEmbeddingRepository';
import { writeEntityWithAudit } from '../audit/EntityAuditWriter';

export interface BatchCreateResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
  entities: Entity[];
}

export interface BatchUpdateResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
  entities: Entity[];
}

export interface BatchDeleteResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
}

export class EntityBatchService extends BaseDatabaseService {
  private readonly validationService: ValidationService;
  private readonly entityEventEmitter: EntityEventEmitter;
  /**
   * Cheap, absence-tolerant handle used only to keep vec_entities.is_current
   * in step with entities.is_current after deleteSingleEntity's soft-delete
   * (contract §B3b index hygiene). See EntityLifecycleService for the same
   * pattern — EntityEmbeddingRepository wraps nothing but `db`, so a private
   * instance here is the least invasive DI path.
   */
  private readonly embeddingRepo: EntityEmbeddingRepository;

  constructor(
    db: IDatabaseAccess,
    entityEventEmitter: EntityEventEmitter = new EntityEventEmitter()
  ) {
    super('EntityBatchService', db as any);
    this.validationService = new ValidationService();
    this.entityEventEmitter = entityEventEmitter;
    this.embeddingRepo = new EntityEmbeddingRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  async batchCreate(
    entities: CreateEntityOptions[]
  ): Promise<ServiceResult<BatchCreateResult>> {
    return safeExecute(
      async () => {
        const result: BatchCreateResult = {
          total: entities.length,
          successful: 0,
          failed: 0,
          errors: [],
          entities: [],
        };

        // Validate ALL entities BEFORE transaction; entities that fail
        // validation must be skipped by the insert loop below, not persisted.
        const failedIndices = new Set<number>();
        for (let i = 0; i < entities.length; i++) {
          const validationResult = await this.validationService.validateEntity(
            entities[i].type,
            entities[i].data
          );
          if (!validationResult.success) {
            failedIndices.add(i);
            result.failed++;
            result.errors.push({
              index: i,
              error: `Validation failed: ${validationResult.error || 'Unknown validation error'}`,
            });
          }
        }

        // Canonical IDatabaseAccess transaction — no raw better-sqlite3 handle.
        // withTransaction runs the callback synchronously inside a transaction,
        // matching the prior db.transaction() semantics (commit on success,
        // rollback on a thrown error). Per-item errors are caught in the loop,
        // so the whole batch commits, exactly as before.
        const idb = this.db as IDatabaseAccess;
        idb.withTransaction(() => {
          for (let i = 0; i < entities.length; i++) {
            if (failedIndices.has(i)) {
              continue; // already counted as failed during validation
            }
            try {
              const entityData = entities[i];
              const entity = this.createSingleEntity(entityData);
              result.entities.push(entity);
              result.successful++;
            } catch (error) {
              result.failed++;
              result.errors.push({
                index: i,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
        });

        // Emit one 'created' event per successfully-committed entity (Story 45.1).
        // AFTER the transaction commits — never for rolled-back entities (FR-SE2).
        // Inside an enclosing scope, after the outermost COMMIT (DW-365).
        // Not awaited, to avoid blocking the batch response (NFR-SE1).
        for (const entity of result.entities) {
          deferToCommit(
            () =>
              this.entityEventEmitter.emitAsync('created', {
                entity,
                timestamp: new Date(),
              }),
            'entity created event'
          );
        }

        return result;
      },
      { service: this.serviceName, operation: 'batchCreate' }
    );
  }

  private createSingleEntity(options: CreateEntityOptions): Entity {
    const { type, data, confidence = 1.0, source, userId } = options;

    // Validation happens BEFORE transaction - no validation here

    const id = uuidv4();
    const name = this.extractName(type, data);
    const now = new Date().toISOString();

    const entity: Entity = {
      id,
      type,
      name,
      properties: data,
      confidence,
      source,
      is_current: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      created_by: userId,
    };

    // Insert into database using helper method
    this.executeStatement(
      `
      INSERT INTO entities (
        id, type, name, properties, confidence, source,
        is_current, created_at, updated_at, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      [
        entity.id,
        entity.type,
        entity.name,
        JSON.stringify(entity.properties),
        entity.confidence,
        entity.source || null,
        boolToSqlite(entity.is_current),
        now,
        now,
        entity.created_by || null,
      ]
    );

    return entity;
  }

  private extractName(type: EntityType, data: Record<string, any>): string {
    const extractors: Partial<Record<EntityType, () => string>> = {
      Contact: () =>
        [data.first_name, data.last_name].filter(Boolean).join(' ') ||
        'Unknown Contact',
      Company: () => data.name || 'Unknown Company',
      Email: () => data.address || 'Unknown Email',
      Phone: () => data.number || 'Unknown Phone',
      Meeting: () => data.title || 'Untitled Meeting',
      Tag: () => data.name || 'Unnamed Tag',
      Note: () => data.title || 'Untitled Note',
      User: () => data.name || data.email || 'Unknown User',
      SocialProfile: () => data.url || data.username || 'Unknown Profile',
      Call: () => data.title || 'Untitled Call',
      Activity: () => data.title || data.description || 'Unknown Activity',
      Setting: () => data.key || 'Unknown Setting',
      Preference: () => data.key || 'Unknown Preference',
      Consent: () => data.type || 'Unknown Consent',
      Integration: () => data.name || data.provider || 'Unknown Integration',
      SyncState: () => data.provider || 'Unknown Sync',
      SyncConfig: () => data.provider || 'Unknown Config',
      VideoConferencePlatform: () => data.name || 'Unknown Platform',
      EmailProvider: () => data.name || data.provider || 'Unknown Provider',
    };

    const extractor = extractors[type];
    return extractor ? extractor() : data.name || `${type} Entity`;
  }

  async batchUpdate(
    updates: UpdateEntityOptions[]
  ): Promise<ServiceResult<BatchUpdateResult>> {
    return safeExecute(
      async () => {
        const result: BatchUpdateResult = {
          total: updates.length,
          successful: 0,
          failed: 0,
          errors: [],
          entities: [],
        };

        // Canonical IDatabaseAccess transaction — no raw better-sqlite3 handle.
        // withTransaction runs the callback synchronously inside a transaction,
        // matching the prior db.transaction() semantics. Per-item errors are
        // caught in the loop, so the whole batch commits, exactly as before.
        // Story 40.2: each item runs in its own nested transaction (savepoint),
        // so a failing item rolls back its own field_update observations
        // instead of committing them without the entity write.
        const idb = this.db as IDatabaseAccess;
        idb.withTransaction(() => {
          for (let i = 0; i < updates.length; i++) {
            try {
              const updateData = updates[i];
              const entity = idb.withTransaction(() =>
                this.updateSingleEntity(updateData)
              );
              if (entity) {
                result.entities.push(entity);
                result.successful++;
              } else {
                result.failed++;
                result.errors.push({
                  index: i,
                  error: 'Entity not found',
                });
              }
            } catch (error) {
              result.failed++;
              result.errors.push({
                index: i,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
        });

        return result;
      },
      { service: this.serviceName, operation: 'batchUpdate' }
    );
  }

  private updateSingleEntity(options: UpdateEntityOptions): Entity | null {
    const { id, name, data, confidence, userId, source } = options;

    // Get existing entity using helper method
    const existing = this.executeQuerySingle<any>(
      `SELECT * FROM entities WHERE id = ? AND is_current = 1`,
      [id]
    );

    if (!existing) {
      return null;
    }

    const now = new Date().toISOString();
    const updatedProperties = data
      ? { ...JSON.parse(existing.properties), ...data }
      : JSON.parse(existing.properties);

    const updatedName =
      name || this.extractName(existing.type, updatedProperties);

    // Story 40.2: the UPDATE plus one field_update observation per changed
    // property, in the caller's transaction (ADR-0048).
    writeEntityWithAudit(this.db as IDatabaseAccess, {
      entityId: id,
      entityType: existing.type,
      before: JSON.parse(existing.properties),
      after: updatedProperties,
      source: source ?? 'system',
      update: {
        sql: `
      UPDATE entities
      SET
        name = ?,
        properties = ?,
        confidence = ?,
        updated_at = ?,
        updated_by = ?
      WHERE id = ? AND is_current = 1
    `,
        params: [
          updatedName,
          JSON.stringify(updatedProperties),
          confidence ?? existing.confidence,
          now,
          userId || null,
          id,
        ],
      },
    });

    return {
      id,
      type: existing.type,
      name: updatedName,
      properties: updatedProperties,
      confidence: confidence ?? existing.confidence,
      source: existing.source,
      is_current: 1,
      created_at: existing.created_at,
      updated_at: now,
      deleted_at: null,
      created_by: existing.created_by,
      updated_by: userId,
    };
  }

  async batchDelete(ids: string[]): Promise<ServiceResult<BatchDeleteResult>> {
    return safeExecute(
      async () => {
        const result: BatchDeleteResult = {
          total: ids.length,
          successful: 0,
          failed: 0,
          errors: [],
        };

        // Canonical IDatabaseAccess transaction — no raw better-sqlite3 handle.
        // withTransaction runs the callback synchronously inside a transaction,
        // matching the prior db.transaction() semantics. Per-item errors are
        // caught in the loop, so the whole batch commits, exactly as before.
        const idb = this.db as IDatabaseAccess;
        idb.withTransaction(() => {
          for (let i = 0; i < ids.length; i++) {
            try {
              const id = ids[i];
              const deleted = this.deleteSingleEntity(id);
              if (deleted) {
                result.successful++;
              } else {
                result.failed++;
                result.errors.push({
                  index: i,
                  error: 'Entity not found',
                });
              }
            } catch (error) {
              result.failed++;
              result.errors.push({
                index: i,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          }
        });

        return result;
      },
      { service: this.serviceName, operation: 'batchDelete' }
    );
  }

  private deleteSingleEntity(id: string): boolean {
    // Mirror EntityLifecycleService.delete: write the full tombstone and
    // cascade to relations. Setting only is_current used to leave the entity
    // visible to reads filtering on deleted_at (e.g. EntityReadService.getById)
    // and its relations dangling as active.
    const now = new Date().toISOString();

    const result = this.executeStatement(
      `
      UPDATE entities
      SET deleted_at = ?, is_current = 0, valid_to = ?, updated_at = ?
      WHERE id = ? AND deleted_at IS NULL
    `,
      [now, now, now, id]
    );

    if (result.changes === 0) {
      return false;
    }

    this.executeStatement(
      `
      UPDATE relations
      SET deleted_at = ?, is_current = 0, valid_to = ?, updated_at = ?
      WHERE (from_entity_id = ? OR to_entity_id = ?) AND deleted_at IS NULL
    `,
      [now, now, now, id, id]
    );

    // Index hygiene (contract §B3b): keep vec_entities.is_current in step
    // with the entity. No-op if the entity was never embedded/synced, or if
    // vec_entities/sqlite-vec is unavailable.
    this.embeddingRepo.syncVecCurrentFlag(id);

    return true;
  }

  async batchGet(ids: string[]): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        if (ids.length === 0) {
          return [];
        }

        const placeholders = ids.map(() => '?').join(',');
        const rows = this.executeQuery<any>(
          `
          SELECT * FROM entities
          WHERE id IN (${placeholders})
            AND is_current = 1
          ORDER BY created_at DESC
        `,
          ids
        );

        return rows.map((row) => ({
          id: row.id,
          type: row.type,
          name: row.name,
          properties: row.properties ? JSON.parse(row.properties) : null,
          embedding: row.embedding,
          confidence: row.confidence,
          source: row.source,
          // valid_from column dropped by migration 20260712000000 (Story 56.1).
          valid_to: row.valid_to,
          is_current: row.is_current,
          created_at: row.created_at,
          updated_at: row.updated_at,
          deleted_at: row.deleted_at,
          created_by: row.created_by,
          updated_by: row.updated_by,
        }));
      },
      { service: this.serviceName, operation: 'batchGet' }
    );
  }
}
