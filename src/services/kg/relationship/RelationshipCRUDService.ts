// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import { RequestContext } from '../../../types/RequestContext';
import { RelationshipValidator } from '../validation/RelationshipValidator';
import { DUPLICATE_RELATION_CODE } from '../../../shared/relations/personRelationTypes';
import { RelationshipEventEmitter } from '../events/RelationshipEventEmitter';
import { RelationRepository } from '../../../repositories/RelationRepository';
import { EntityRepository } from '../../../repositories/EntityRepository';
import {
  RelationValidationHelper,
  RelationBuilderHelper,
  RelationDatabaseHelper,
  BatchOperationsHelper,
  QueryOperationsHelper,
} from './helpers';

// Import types from RelationshipService.types
import type {
  Relation,
  CreateRelationOptions,
  QueryRelationOptions,
  RelationType,
} from '../RelationshipService.types';

/**
 * Handles basic CRUD operations for relationships in the Knowledge Graph.
 * Extracted from RelationshipService following the facade pattern.
 */
export class RelationshipCRUDService extends BaseService {
  private readonly stmtCache: Map<string, any> = new Map();
  private readonly validator: RelationshipValidator;
  private validationEnabled: boolean = true;
  private readonly eventEmitter: RelationshipEventEmitter;
  private eventsEnabled: boolean = true;
  private validationHelper: RelationValidationHelper;
  private readonly builderHelper: RelationBuilderHelper;
  private readonly dbHelper: RelationDatabaseHelper;
  private readonly batchHelper: BatchOperationsHelper;
  private readonly queryHelper: QueryOperationsHelper;
  private readonly relationRepo: RelationRepository;
  private readonly entityRepo: EntityRepository;

  constructor(db: IDatabaseAccess) {
    super('RelationshipCRUDService', db as any);
    this.validator = new RelationshipValidator(db);
    this.eventEmitter = new RelationshipEventEmitter();
    this.validationHelper = new RelationValidationHelper(
      this.validator,
      this.validationEnabled
    );
    this.builderHelper = new RelationBuilderHelper();
    this.dbHelper = new RelationDatabaseHelper();
    this.batchHelper = new BatchOperationsHelper();
    this.queryHelper = new QueryOperationsHelper();
    this.relationRepo = new RelationRepository(db);
    this.entityRepo = new EntityRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize the relationship validator
    await this.validator.initialize();
  }

  /**
   * Get the validator instance
   */
  getValidator(): RelationshipValidator {
    return this.validator;
  }

  /**
   * Get the event emitter instance
   */
  getEventEmitter(): RelationshipEventEmitter {
    return this.eventEmitter;
  }

  /**
   * Enable or disable validation
   */
  setValidationEnabled(enabled: boolean): void {
    this.validationEnabled = enabled;
    // Update helper with new validation setting
    this.validationHelper = new RelationValidationHelper(
      this.validator,
      enabled
    );
  }

  /**
   * Enable or disable events
   */
  setEventsEnabled(enabled: boolean): void {
    this.eventsEnabled = enabled;
  }

  /**
   * Check if validation is enabled
   */
  isValidationEnabled(): boolean {
    return this.validationEnabled;
  }

  /**
   * Check if events are enabled
   */
  isEventsEnabled(): boolean {
    return this.eventsEnabled;
  }

  /**
   * Prepare a statement with caching
   */
  private prepare(sql: string): any {
    if (!this.stmtCache.has(sql)) {
      // Single-hop IDatabaseAccess.prepare — no raw better-sqlite3 handle.
      this.stmtCache.set(sql, this.db!.prepare(sql));
    }
    const stmt = this.stmtCache.get(sql);
    if (!stmt) {
      throw new Error(
        `Failed to retrieve prepared statement for query: ${sql.substring(0, 50)}...`
      );
    }
    return stmt;
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Types of the given entities, keyed by id. Only current (not soft-deleted)
   * rows resolve; missing ids are absent from the map. Used to announce a
   * relation write on its endpoints (AD-28; Story 80.2).
   */
  getEntityTypes(ids: readonly string[]): Map<string, string> {
    return this.entityRepo.getTypesByIds(ids);
  }

  /**
   * Endpoints of a relation that is not soft-deleted, current or ended, or
   * null. The facade reads them before a delete so the write can be
   * announced on both endpoints (Story 95.2: ended rows can be deleted).
   */
  getUndeletedRelationEndpoints(
    id: string
  ): Pick<Relation, 'from_entity_id' | 'to_entity_id'> | null {
    const row = this.prepare(
      'SELECT from_entity_id, to_entity_id FROM relations WHERE id = ? AND deleted_at IS NULL'
    ).get(id) as Pick<Relation, 'from_entity_id' | 'to_entity_id'> | undefined;
    return row ?? null;
  }

  /**
   * Create a new relationship between entities
   */
  async createRelation(
    options: CreateRelationOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Relation>> {
    const reqContext =
      context || this.createDefaultContext('createRelation', options.userId);

    // Returned, not thrown: handleError would log the refusal, which can
    // name both contacts (PII). See findValidationRefusal.
    const refusal = await this.validationHelper.findValidationRefusal(options);
    if (refusal) {
      // A duplicate person fact also carries the stored relation, so the
      // app words the refusal itself (Story 95.2); MCP reads `error`.
      return refusal.duplicate
        ? {
            success: false,
            error: refusal.message,
            code: DUPLICATE_RELATION_CODE,
            details: { ...refusal.duplicate },
          }
        : { success: false, error: refusal.message };
    }

    return this.withRetryAndContext(
      async () => {
        this.validationHelper.verifyEntitiesExist(
          this.entityRepo,
          options.from,
          options.to
        );

        const id = uuidv4();
        const now = new Date();
        const properties = this.builderHelper.buildRelationProperties(options);
        const relation = this.builderHelper.buildRelationObject(
          id,
          now,
          options,
          properties
        );

        this.dbHelper.insertRelationToDatabase(
          this.prepare.bind(this),
          relation,
          properties
        );
        await this.emitAfterCreateEventIfEnabled(relation, options.userId, now);

        return relation;
      },
      'createRelation',
      reqContext
    );
  }

  /**
   * Emit afterCreate event if events are enabled
   */
  private async emitAfterCreateEventIfEnabled(
    relation: Relation,
    userId: string | undefined,
    timestamp: Date
  ): Promise<void> {
    if (!this.eventsEnabled) {
      return;
    }

    await this.eventEmitter.emitAsync('afterCreate', {
      relation,
      userId,
      timestamp,
    });
  }

  /**
   * Get a relationship by ID
   */
  async getRelation(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Relation | null>> {
    const reqContext = context || this.createDefaultContext('getRelation');

    return this.withRetryAndContext(
      async () => {
        // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
        // Solution: Query without is_current filter, then filter in application code
        const stmt = this.prepare(`
        SELECT * FROM relations WHERE id = ?
      `);

        const row = stmt.get(id) as any;

        // Application-level filtering for is_current
        if (!row || row.is_current !== 1) {
          return null;
        }

        return this.dbHelper.rowToRelation(row);
      },
      'getRelation',
      reqContext
    );
  }

  /**
   * Delete a relationship (soft delete)
   */
  async deleteRelation(
    id: string,
    userId?: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>> {
    const reqContext =
      context || this.createDefaultContext('deleteRelation', userId);

    return this.withRetryAndContext(
      async () => {
        // WORKAROUND: better-sqlite3 bug - UPDATE queries ignore is_current in WHERE clause
        // Solution: Pre-validate with application-level filtering, then UPDATE without is_current

        // 1. Validate the relation exists and is not already soft-deleted.
        // Ended rows (is_current = 0, deleted_at NULL) can be deleted too:
        // the profile's "Past" group offers Delete (Story 95.2).
        const checkStmt = this.prepare('SELECT * FROM relations WHERE id = ?');
        const existingRow = checkStmt.get(id) as any;

        if (!existingRow || existingRow.deleted_at != null) {
          throw new Error(`Relation ${id} not found`);
        }

        // 2. Soft delete. An ended row keeps its end date (valid_to); a
        // current row is closed now.
        //
        // ✅ TOMBSTONE CONSISTENCY: is_current, deleted_at, and valid_to are
        // written atomically here so the idx_relations_unique_active partial
        // UNIQUE index (keyed on `deleted_at IS NULL`) and other deleted_at
        // readers (orphan cleanup, restore) see this row as deleted.
        //
        // ✅ AUDIT TRAIL: created_by is NEVER overwritten on delete — it
        // records who created the relation, not who deleted it. Only
        // updated_by (the deleting user) and updated_at are stamped.
        const stmt = this.prepare(`
        UPDATE relations
        SET
          is_current = ?,
          deleted_at = ?,
          valid_to = ?,
          updated_at = ?,
          updated_by = ?
        WHERE id = ?
      `);

        const now = new Date().toISOString();
        const validTo =
          existingRow.is_current === 1 ? now : (existingRow.valid_to ?? now);
        const result = stmt.run(
          0, // is_current = 0
          now,
          validTo,
          now,
          userId,
          id
        );

        if (result.changes === 0) {
          throw new Error(`Relation ${id} not found or delete failed`);
        }

        if (this.eventsEnabled) {
          await this.eventEmitter.emitAsync('afterDelete', {
            relation: this.dbHelper.rowToRelation(existingRow),
            userId,
            timestamp: new Date(),
          });
        }
      },
      'deleteRelation',
      reqContext
    );
  }

  /**
   * Update a relationship's properties
   */
  async updateRelation(
    id: string,
    updates: {
      properties?: Record<string, any>;
      valid_to?: string;
      strength?: number;
      confidence?: number;
    },
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        const existingResult = await this.getRelation(id);
        if (!existingResult.data) {
          throw new Error(`Relation ${id} not found`);
        }
        const existing = existingResult.data;

        const updatedProperties = this.builderHelper.mergeRelationProperties(
          existing,
          updates
        );

        this.dbHelper.executeRelationUpdate(this.prepare.bind(this), {
          id,
          updatedProperties,
          updates,
          existing,
          userId,
        });

        const updatedResult = await this.getRelation(id);
        if (!updatedResult.data) {
          throw new Error('Failed to retrieve updated relation');
        }

        if (this.eventsEnabled) {
          await this.eventEmitter.emitAsync('afterUpdate', {
            relation: updatedResult.data,
            userId,
            timestamp: new Date(),
          });
        }

        return updatedResult.data;
      },
      {
        service: this.serviceName,
        operation: 'updateRelation',
      }
    );
  }

  /**
   * Atomically end a relation as of a given date.
   *
   * Sets `valid_to = asOfDate` AND `is_current = 0` AND stamps `updated_at`,
   * in a single SQL UPDATE. This is the canonical "close a temporal range"
   * primitive — `updateRelation` only writes `valid_to` (without flipping
   * `is_current`), and `deleteRelation` only flips `is_current` (without
   * stamping `valid_to`); neither matches the "ended as of <date>" semantic
   * required by call sites that supersede a temporal relation (e.g. employment
   * change in the Apple-contacts plugin).
   *
   * Emits `afterUpdate` (events-enabled) so downstream listeners observe a
   * single state transition.
   */
  async endRelation(
    id: string,
    asOfDate: string,
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        // Validate existence + active state via existing path
        const existingResult = await this.getRelation(id);
        if (!existingResult.data) {
          throw new Error(`Relation ${id} not found`);
        }

        const updated = this.dbHelper.endRelation(
          this.prepare.bind(this),
          id,
          asOfDate,
          userId
        );

        if (!updated) {
          throw new Error(`Relation ${id} could not be ended`);
        }

        // Re-read with is_current filter relaxed: getRelation() filters out
        // is_current=0 rows (which we just produced), so query the row directly.
        const stmt = this.prepare('SELECT * FROM relations WHERE id = ?');
        const row = stmt.get(id) as any;
        if (!row) {
          throw new Error(`Relation ${id} disappeared after endRelation`);
        }
        const ended = this.dbHelper.rowToRelation(row);

        if (this.eventsEnabled) {
          await this.eventEmitter.emitAsync('afterUpdate', {
            relation: ended,
            userId,
            timestamp: new Date(),
          });
        }

        return ended;
      },
      {
        service: this.serviceName,
        operation: 'endRelation',
      }
    );
  }

  /**
   * Story 95.3 — reopen an ended, undeleted relation (`is_current = 1`,
   * `valid_to = NULL`). Used only for the "I know them" marker; emits
   * `afterUpdate` like {@link endRelation}.
   */
  async reopenRelation(id: string): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        if (!this.dbHelper.reopenRelation(this.prepare.bind(this), id)) {
          throw new Error(`Relation ${id} could not be reopened`);
        }
        const row: unknown = this.prepare(
          'SELECT * FROM relations WHERE id = ?'
        ).get(id);
        const reopened = this.dbHelper.rowToRelation(row);
        if (this.eventsEnabled) {
          await this.eventEmitter.emitAsync('afterUpdate', {
            relation: reopened,
            timestamp: new Date(),
          });
        }
        return reopened;
      },
      { service: this.serviceName, operation: 'reopenRelation' }
    );
  }

  /**
   * Story 95.3 — the single `User` entity's id, or null before one exists.
   */
  findUserEntityId(): string | null {
    return this.relationRepo.findUserEntityId();
  }

  /**
   * Story 95.3 — the undeleted User → contact `knows` marker, or null.
   */
  findKnownPersonallyMarker(
    contactId: string
  ): { id: string; from_entity_id: string; is_current: boolean } | null {
    return this.relationRepo.findKnownPersonallyMarker(contactId);
  }

  /**
   * Query relationships with filters
   */
  async queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        return this.queryHelper.queryRelations(
          this.relationRepo,
          options,
          this.dbHelper.rowToRelation.bind(this.dbHelper)
        );
      },
      {
        service: this.serviceName,
        operation: 'queryRelations',
      }
    );
  }

  /**
   * Get all relationships for an entity
   */
  async getEntityRelations(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both',
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        return this.queryHelper.getEntityRelations(
          this.relationRepo,
          entityId,
          direction,
          this.dbHelper.rowToRelation.bind(this.dbHelper),
          agent_scope
        );
      },
      {
        service: this.serviceName,
        operation: 'queryRelations',
      }
    );
  }

  /**
   * Check if relationship exists
   */
  async relationExists(
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        return this.queryHelper.relationExists(
          this.relationRepo,
          from,
          to,
          type
        );
      },
      {
        service: this.serviceName,
        operation: 'relationExists',
      }
    );
  }

  /**
   * Get relationships for multiple entities in a single query (batch operation)
   * Eliminates N+1 query problem by fetching all relationships at once
   *
   * @param entityIds - Array of entity IDs to fetch relationships for
   * @param relationTypes - Optional filter for specific relation types
   * @returns Record mapping entity IDs to their relationships
   *
   * @example
   * // Fetch emails and phones for 100 contacts in 1 query instead of 200
   * const relations = await relationshipService.getBatchRelationships(
   *   contactIds,
   *   ['has_email', 'has_phone']
   * );
   * // Returns: { contactId1: [Relation, ...], contactId2: [...] }
   */
  async getBatchRelationships(
    entityIds: string[],
    relationTypes?: string[]
  ): Promise<ServiceResult<Record<string, Relation[]>>> {
    return safeExecute(
      async () => {
        return this.batchHelper.processBatchRelationships(
          entityIds,
          relationTypes,
          (chunk, types) =>
            this.batchHelper.fetchRelationChunk(
              this.relationRepo,
              chunk,
              types,
              this.dbHelper.rowToRelation.bind(this.dbHelper)
            )
        );
      },
      {
        service: this.serviceName,
        operation: 'getBatchRelationships',
      }
    );
  }
}
