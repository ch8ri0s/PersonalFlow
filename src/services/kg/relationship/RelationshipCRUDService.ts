import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import { RequestContext } from '../../../types/RequestContext';
import { RelationshipValidator } from '../validation/RelationshipValidator';
import { RelationshipEventEmitter } from '../events/RelationshipEventEmitter';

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
  private stmtCache: Map<string, any> = new Map();
  private validator: RelationshipValidator;
  private validationEnabled: boolean = true;
  private eventEmitter: RelationshipEventEmitter;
  private eventsEnabled: boolean = true;

  constructor(db: DatabaseService) {
    super('RelationshipCRUDService', db);
    this.validator = new RelationshipValidator(db);
    this.eventEmitter = new RelationshipEventEmitter();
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
      const db = this.db!.db;
      if (!db) {
        throw new Error('Database not initialized');
      }
      this.stmtCache.set(sql, db.prepare(sql));
    }
    const stmt = this.stmtCache.get(sql);
    if (!stmt) {
      throw new Error(`Failed to retrieve prepared statement for query: ${sql.substring(0, 50)}...`);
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
   * Create a new relationship between entities
   */
  async createRelation(
    options: CreateRelationOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Relation>> {
    const reqContext =
      context || this.createDefaultContext('createRelation', options.userId);

    return this.withRetryAndContext(
      async () => {
        // ==========================================
        // VALIDATION: Comprehensive relationship validation
        // ==========================================
        if (this.validationEnabled) {
          const validationResult = await this.validator.validateRelationship({
            from_entity_id: options.from,
            to_entity_id: options.to,
            relation_type: options.type,
            properties: options.properties,
          });

          if (!validationResult.success || !validationResult.data) {
            throw new Error(
              `Relationship validation failed: ${validationResult.error || 'Unknown error'}`
            );
          }

          const validation = validationResult.data;

          if (!validation.valid) {
            throw new Error(
              `Relationship validation failed:\n${validation.errors.join('\n')}`
            );
          }

          // Log warnings if present
          if (validation.warnings && validation.warnings.length > 0) {
            console.warn(
              `Relationship validation warnings for ${options.type}:`,
              validation.warnings.join('\n')
            );
          }
        }

        const id = uuidv4();
        const now = new Date();

        // Additional lightweight existence check (validator already checks, but be defensive)
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const fromExists = db.prepare('SELECT 1 FROM entities WHERE id = ? AND is_current = 1').get(options.from);
        const toExists = db.prepare('SELECT 1 FROM entities WHERE id = ? AND is_current = 1').get(options.to);

        if (!fromExists) {
          throw new Error(`Foreign key constraint failed: from_entity_id ${options.from} does not exist`);
        }
        if (!toExists) {
          throw new Error(`Foreign key constraint failed: to_entity_id ${options.to} does not exist`);
        }

        // Merge properties with strength
        const properties = {
          ...(options.properties || {}),
        };

        // Store strength in properties if provided
        if (options.strength !== undefined) {
          properties.strength = options.strength;
        }

        const relation: Relation = {
          id,
          from_entity_id: options.from,
          to_entity_id: options.to,
          relation_type: options.type,
          properties,
          strength: options.strength, // Set for interface compatibility
          confidence: options.confidence || 1.0,
          source: options.source || 'manual',
          created_at: now,
          updated_at: now,
          created_by: options.userId,
        };

        // Insert into database (only columns that exist in the schema)
        const stmt = this.prepare(`
        INSERT INTO relations (
          id, from_entity_id, to_entity_id, relation_type, properties,
          confidence, source,
          is_current, valid_from, valid_to,
          created_at, updated_at, created_by
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, ?,
          ?, ?, ?,
          ?, ?, ?
        )
      `);

        const result = stmt.run(
          relation.id,
          relation.from_entity_id,
          relation.to_entity_id,
          relation.relation_type,
          JSON.stringify(properties),
          relation.confidence,
          relation.source,
          1, // is_current
          null, // valid_from
          null, // valid_to,
          relation.created_at?.toISOString() || new Date().toISOString(),
          relation.updated_at?.toISOString() || new Date().toISOString(),
          relation.created_by
        );

        // Verify insert succeeded
        if (result.changes === 0) {
          throw new Error('Failed to insert relation into database');
        }

        // Emit afterCreate event
        if (this.eventsEnabled) {
          await this.eventEmitter.emitAsync('afterCreate', {
            relation,
            userId: options.userId,
            timestamp: now,
          });
        }

        return relation;
      },
      'createRelation',
      reqContext
    );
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

        return this.rowToRelation(row);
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

        // 1. Validate relation exists and is_current with application-level filtering
        const checkStmt = this.prepare('SELECT * FROM relations WHERE id = ?');
        const existingRow = checkStmt.get(id) as any;

        // Application-level filtering for is_current
        if (!existingRow || existingRow.is_current !== 1) {
          throw new Error(`Relation ${id} not found`);
        }

        // 2. Soft delete - WORKAROUND: Remove is_current from WHERE due to better-sqlite3 bug
        // We already validated is_current in step 1 with application-level filtering
        const stmt = this.prepare(`
        UPDATE relations
        SET
          is_current = ?,
          valid_to = ?,
          updated_at = ?,
          created_by = ?
        WHERE id = ?
      `);

        const result = stmt.run(
          0, // is_current = 0
          new Date().toISOString(),
          new Date().toISOString(),
          userId,
          id
        );

        if (result.changes === 0) {
          throw new Error(`Relation ${id} not found or delete failed`);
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
        // First, get the existing relation
        const existingResult = await this.getRelation(id);
        if (!existingResult.data) {
          throw new Error(`Relation ${id} not found`);
        }

        const existing = existingResult.data;

        // Merge properties - include strength in properties JSON
        const updatedProperties = {
          ...(existing.properties || {}),
          ...(updates.properties || {}),
        };

        // Store strength in properties if provided
        if (updates.strength !== undefined) {
          updatedProperties.strength = updates.strength;
        } else if (existing.strength !== undefined) {
          updatedProperties.strength = existing.strength;
        }

        // Store source_metadata in properties if it exists
        if (existing.source_metadata) {
          updatedProperties.source_metadata = existing.source_metadata;
        }

        const stmt = this.prepare(`
          UPDATE relations
          SET
            properties = ?,
            valid_to = ?,
            confidence = ?,
            updated_at = ?,
            created_by = ?
          WHERE id = ?
        `);

        stmt.run(
          JSON.stringify(updatedProperties),
          updates.valid_to || existing.valid_to || null,
          updates.confidence !== undefined
            ? updates.confidence
            : existing.confidence,
          new Date().toISOString(),
          userId || existing.created_by,
          id
        );

        // Return updated relation
        const updatedResult = await this.getRelation(id);
        if (!updatedResult.data) {
          throw new Error('Failed to retrieve updated relation');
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
   * Query relationships with filters
   */
  async queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
        // Solution: Query without is_current filter, then filter in application code
        let query = 'SELECT * FROM relations WHERE 1=1';
        const params: any[] = [];

        if (options.from_entity_id) {
          query += ' AND from_entity_id = ?';
          params.push(options.from_entity_id);
        }

        if (options.to_entity_id) {
          query += ' AND to_entity_id = ?';
          params.push(options.to_entity_id);
        }

        if (options.relation_type) {
          query += ' AND relation_type = ?';
          params.push(options.relation_type);
        }

        // Note: NOT adding is_current to WHERE clause due to bug

        query += ' ORDER BY created_at DESC';

        if (options.limit) {
          query += ' LIMIT ?';
          params.push(options.limit);
        }

        if (options.offset) {
          query += ' OFFSET ?';
          params.push(options.offset);
        }

        // Bypass prepared statement cache to avoid parameter binding issues with dynamic queries
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const stmt = db.prepare(query);
        const rows = stmt.all(...params) as any[];

        // Application-level filtering for is_current
        const targetIsCurrent =
          options.is_current !== undefined ? options.is_current : true;
        const filteredRows = rows.filter(
          (row) => row.is_current === (targetIsCurrent ? 1 : 0)
        );

        return filteredRows.map((row) => this.rowToRelation(row));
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
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
        // Solution: Query without is_current filter, then filter in application code
        let query: string;
        const params: any[] = [];

        if (direction === 'outgoing') {
          query = 'SELECT * FROM relations WHERE from_entity_id = ?';
          params.push(entityId);
        } else if (direction === 'incoming') {
          query = 'SELECT * FROM relations WHERE to_entity_id = ?';
          params.push(entityId);
        } else {
          query =
            'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?)';
          params.push(entityId, entityId);
        }

        // Bypass prepared statement cache to avoid parameter binding issues with dynamic queries
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const stmt = db.prepare(query);
        const rows = stmt.all(...params) as any[];

        // Application-level filtering for is_current
        const filteredRows = rows.filter((row) => row.is_current === 1);

        return filteredRows.map((row) => this.rowToRelation(row));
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
        // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
        // Solution: Query without is_current filter, then filter in application code
        // Bypass cache for dynamic query
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const stmt = db.prepare(`
          SELECT COUNT(*) as count FROM relations
          WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
        `);

        const result = stmt.get(from, to, type) as any;

        // Application-level filtering for is_current
        // Since we're using COUNT, we need to query the actual row to check is_current
        if (result.count > 0) {
          const checkStmt = db.prepare(`
            SELECT is_current FROM relations
            WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
            LIMIT 1
          `);
          const row = checkStmt.get(from, to, type) as any;
          return row && row.is_current === 1;
        }

        return false;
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
        // Handle empty input
        if (!entityIds || entityIds.length === 0) {
          return {};
        }

        // Chunk large requests to prevent SQLite query planning issues
        // SQLite optimizes best with < 500 parameters
        const CHUNK_SIZE = 500;
        const results: Record<string, Relation[]> = {};

        // Initialize results for all entity IDs
        for (const entityId of entityIds) {
          // eslint-disable-next-line security/detect-object-injection
          results[entityId] = [];
        }

        // Process in chunks
        for (let i = 0; i < entityIds.length; i += CHUNK_SIZE) {
          const chunk = entityIds.slice(i, i + CHUNK_SIZE);
          const chunkResults = await this.fetchRelationChunk(
            chunk,
            relationTypes
          );

          // Merge chunk results
          for (const [entityId, relations] of Object.entries(chunkResults)) {
            // eslint-disable-next-line security/detect-object-injection
            results[entityId] = relations;
          }
        }

        return results;
      },
      {
        service: this.serviceName,
        operation: 'getBatchRelationships',
      }
    );
  }

  /**
   * Fetch a chunk of relationships (internal helper)
   */
  private async fetchRelationChunk(
    entityIds: string[],
    relationTypes?: string[]
  ): Promise<Record<string, Relation[]>> {
    // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
    // Solution: Query without is_current filter, then filter in application code
    const placeholders = entityIds.map(() => '?').join(',');
    let query = `
      SELECT * FROM relations
      WHERE from_entity_id IN (${placeholders})
    `;

    const params: any[] = [...entityIds];

    // Add relation type filter if provided
    if (relationTypes && relationTypes.length > 0) {
      const typePlaceholders = relationTypes.map(() => '?').join(',');
      query += ` AND relation_type IN (${typePlaceholders})`;
      params.push(...relationTypes);
    }

    query += ' ORDER BY from_entity_id, created_at DESC';

    // Bypass prepared statement cache to avoid parameter binding issues with dynamic queries
    const db = this.db!.db;
    if (!db) {
      throw new Error('Database not initialized');
    }
    const stmt = db.prepare(query);
    const rows = stmt.all(...params) as any[];

    // Application-level filtering for is_current
    const filteredRows = rows.filter((row) => row.is_current === 1);

    // Group results by entity ID
    const grouped: Record<string, Relation[]> = {};

    for (const entityId of entityIds) {
      // eslint-disable-next-line security/detect-object-injection
      grouped[entityId] = [];
    }

    for (const row of filteredRows) {
      const relation = this.rowToRelation(row);
      if (!grouped[relation.from_entity_id]) {
        grouped[relation.from_entity_id] = [];
      }
      grouped[relation.from_entity_id].push(relation);
    }

    return grouped;
  }

  /**
   * Convert database row to Relation object
   */
  private rowToRelation(row: any): Relation {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties,
      strength: properties.strength,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}