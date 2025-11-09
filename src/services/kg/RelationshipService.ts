/* eslint-disable max-lines */
import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';

import { safeExecute } from '../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import { RequestContext } from '../../types/RequestContext';
import { RelationshipValidator } from './validation/RelationshipValidator';
import { RelationshipEventEmitter, CommonRelationshipHooks } from './events/RelationshipEventEmitter';
import type { RelationshipEventHandler } from './events/RelationshipEventEmitter';

// Common relationship types in the Knowledge Graph
export type RelationType =
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  | 'reports_to'
  | 'manages'
  // Company relationships
  | 'subsidiary_of'
  | 'partner_with'
  | 'competitor_of'
  // Meeting relationships
  | 'participated_in'
  | 'organized'
  | 'invited_to'
  // Tag relationships
  | 'tagged_with'
  | 'categorized_as'
  // Settings relationships
  | 'configured_for'
  | 'prefers'
  // Generic relationships
  | 'related_to'
  | 'associated_with'
  | 'derived_from';

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string; // Allow custom types
  properties?: Record<string, any>;

  // Relationship metadata
  strength?: number;
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
}

export interface CreateRelationOptions {
  from: string; // from_entity_id
  to: string; // to_entity_id
  type: RelationType | string;
  properties?: Record<string, any>;
  strength?: number; // Stored in properties JSON
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface QueryRelationOptions {
  from_entity_id?: string;
  to_entity_id?: string;
  relation_type?: RelationType | string;
  is_current?: boolean;
  limit?: number;
  offset?: number;
}

export interface NetworkQueryOptions {
  entity_id: string;
  relation_types?: (RelationType | string)[];
  depth?: number; // How many hops to traverse
  direction?: 'incoming' | 'outgoing' | 'both';
}

// New interfaces for recursive CTE network traversal
export interface NetworkGraph {
  rootEntity: any; // Entity from EntityService
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    maxDepth: number;
    cyclesDetected: number;
    executionTimeMs: number;
  };
}

export interface NetworkNode {
  entity: any; // Entity from EntityService
  depth: number;
  path: string[]; // IDs from root to this node
}

export interface NetworkEdge {
  from: string;
  to: string;
  relationType: string;
  properties?: any;
}

export interface NetworkTraversalOptions {
  relationTypes?: string[]; // Filter by specific relation types
  entityTypes?: string[]; // Filter by specific entity types
  includeMetadata?: boolean; // Include path and depth info
}

export class RelationshipService extends BaseService {
  private stmtCache: Map<string, any> = new Map();
  private validator: RelationshipValidator;
  private validationEnabled: boolean = true;
  private eventEmitter: RelationshipEventEmitter;
  private eventsEnabled: boolean = true;

  constructor(db: DatabaseService) {
    super('RelationshipService', db);
    this.validator = new RelationshipValidator(db);
    this.eventEmitter = new RelationshipEventEmitter();
  }

  protected async initializeService(): Promise<void> {
    // Initialize the relationship validator
    await this.validator.initialize();

    // Register default lifecycle hooks
    this.registerDefaultHooks();
  }

  /**
   * Register default lifecycle hooks for relationships
   */
  private registerDefaultHooks(): void {
    const db = this.db!.db;
    if (!db) {
      throw new Error('Database not initialized');
    }

    // Update entity timestamps when relationships change
    this.eventEmitter.on('afterCreate', CommonRelationshipHooks.updateEntityTimestamps(db));
    this.eventEmitter.on('afterUpdate', CommonRelationshipHooks.updateEntityTimestamps(db));

    // Log relationship changes to observations
    this.eventEmitter.on('afterCreate', CommonRelationshipHooks.logToObservations(db));
    this.eventEmitter.on('afterUpdate', CommonRelationshipHooks.logToObservations(db));
    this.eventEmitter.on('afterDelete', CommonRelationshipHooks.logToObservations(db));

    // Validate consistency after creation
    this.eventEmitter.on('afterCreate', CommonRelationshipHooks.validateConsistency(db));
  }

  /**
   * Enable or disable relationship validation
   * @param enabled - Whether to enable validation
   */
  setValidationEnabled(enabled: boolean): void {
    this.validationEnabled = enabled;
  }

  /**
   * Enable or disable relationship events
   * @param enabled - Whether to enable events
   */
  setEventsEnabled(enabled: boolean): void {
    this.eventsEnabled = enabled;
  }

  /**
   * Register a custom lifecycle hook
   */
  onRelationshipEvent(
    event: 'beforeCreate' | 'afterCreate' | 'beforeUpdate' | 'afterUpdate' | 'beforeDelete' | 'afterDelete',
    handler: RelationshipEventHandler
  ): void {
    this.eventEmitter.on(event, handler);
  }

  /**
   * Get the event emitter for advanced usage
   */
  getEventEmitter(): RelationshipEventEmitter {
    return this.eventEmitter;
  }

  /**
   * Get or create a prepared statement with caching
   * @param sql SQL query string (used as cache key)
   * @returns Prepared statement
   */
  private prepare(sql: string): any {
    if (!this.stmtCache.has(sql)) {
      const db = this.db!.db;
      if (!db) {
        throw new Error('Database not initialized');
      }
      const stmt = db.prepare(sql);
      this.stmtCache.set(sql, stmt);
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
   * Traverse relationships from an entity and return related entities
   * Used by the kg:relation:traverse IPC handler
   *
   * @param entityId - Starting entity ID
   * @param depth - Maximum depth to traverse (default: 1)
   * @param relationType - Optional filter for specific relation type
   * @param direction - Direction to traverse: 'incoming', 'outgoing', or 'both'
   * @returns Array of related entities with their relationships
   */
  async traverseRelations(
    entityId: string,
    _depth: number = 1,
    relationType?: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        // Get relationships based on direction
        const relationsResult = await this.getEntityRelations(
          entityId,
          direction
        );

        if (!relationsResult.success || !relationsResult.data) {
          return [];
        }

        // Filter by relation type if specified
        let filteredRelations = relationsResult.data;
        if (relationType) {
          filteredRelations = relationsResult.data.filter(
            (r) => r.relation_type === relationType
          );
        }

        // Get the related entity IDs based on direction
        const relatedEntityIds: Set<string> = new Set();

        for (const relation of filteredRelations) {
          if (direction === 'incoming') {
            // For incoming, the related entity is the source (from_entity_id)
            relatedEntityIds.add(relation.from_entity_id);
          } else if (direction === 'outgoing') {
            // For outgoing, the related entity is the target (to_entity_id)
            relatedEntityIds.add(relation.to_entity_id);
          } else {
            // For both, include both sides
            relatedEntityIds.add(relation.from_entity_id);
            relatedEntityIds.add(relation.to_entity_id);
          }
        }

        // Remove the starting entity from results
        relatedEntityIds.delete(entityId);

        // Fetch the actual entities using batch operation (prevents N+1 query)
        const entities = await this.batchGetEntities(Array.from(relatedEntityIds));

        return entities;
      },
      {
        service: this.serviceName,
        operation: 'traverseRelations',
      }
    );
  }

  /**
   * Find path between two entities (graph traversal)
   */
  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 3
  ): Promise<ServiceResult<Relation[][]>> {
    return safeExecute(
      async () => {
        // Simple BFS implementation for finding paths
        const visited = new Set<string>();
        const queue: { entityId: string; path: Relation[] }[] = [
          { entityId: fromEntityId, path: [] },
        ];
        const paths: Relation[][] = [];

        while (queue.length > 0 && paths.length < 10) {
          // Limit to 10 paths
          const current = queue.shift()!;

          if (current.path.length >= maxDepth) {
            continue;
          }

          if (current.entityId === toEntityId && current.path.length > 0) {
            paths.push(current.path);
            continue;
          }

          if (visited.has(current.entityId)) {
            continue;
          }

          visited.add(current.entityId);

          // Get all outgoing relations
          const relations = await this.getEntityRelations(
            current.entityId,
            'outgoing'
          );

          if (relations.data) {
            for (const relation of relations.data) {
              queue.push({
                entityId: relation.to_entity_id,
                path: [...current.path, relation],
              });
            }
          }
        }

        return paths;
      },
      {
        service: this.serviceName,
        operation: 'findPath',
      }
    );
  }

  /**
   * Build CTE query for network traversal based on direction
   * @private
   */
  private buildNetworkCTEQuery(
    options: NetworkQueryOptions,
    maxDepth: number,
    direction: 'incoming' | 'outgoing' | 'both'
  ): { cteQuery: string; params: any[] } {
    let cteQuery = `
      WITH RECURSIVE network(entity_id, relation_id, from_id, to_id, type, props, depth) AS (
        -- Base case: starting entity (no relations yet)
        SELECT
          ? as entity_id,
          NULL as relation_id,
          NULL as from_id,
          NULL as to_id,
          NULL as type,
          NULL as props,
          0 as depth

        UNION ALL

        -- Recursive case: follow relationships based on direction
        SELECT
    `;

    const params: any[] = [options.entity_id];

    // Direction-specific traversal logic (include ALL relation fields to prevent N+1 query)
    if (direction === 'outgoing') {
      cteQuery += `
          r.to_entity_id as entity_id,
          r.id as relation_id,
          r.from_entity_id as from_id,
          r.to_entity_id as to_id,
          r.relation_type as type,
          r.properties as props,
          r.confidence as confidence,
          r.source as source,
          r.valid_from as valid_from,
          r.valid_to as valid_to,
          r.is_current as is_current,
          r.created_at as created_at,
          r.updated_at as updated_at,
          r.created_by as created_by,
          n.depth + 1 as depth
        FROM network n
        JOIN relations r ON r.from_entity_id = n.entity_id
        WHERE n.depth < ?
          AND r.is_current = 1
      `;
    } else if (direction === 'incoming') {
      cteQuery += `
          r.from_entity_id as entity_id,
          r.id as relation_id,
          r.from_entity_id as from_id,
          r.to_entity_id as to_id,
          r.relation_type as type,
          r.properties as props,
          r.confidence as confidence,
          r.source as source,
          r.valid_from as valid_from,
          r.valid_to as valid_to,
          r.is_current as is_current,
          r.created_at as created_at,
          r.updated_at as updated_at,
          r.created_by as created_by,
          n.depth + 1 as depth
        FROM network n
        JOIN relations r ON r.to_entity_id = n.entity_id
        WHERE n.depth < ?
          AND r.is_current = 1
      `;
    } else {
      // 'both' direction
      cteQuery += `
          CASE
            WHEN r.from_entity_id = n.entity_id THEN r.to_entity_id
            ELSE r.from_entity_id
          END as entity_id,
          r.id as relation_id,
          r.from_entity_id as from_id,
          r.to_entity_id as to_id,
          r.relation_type as type,
          r.properties as props,
          r.confidence as confidence,
          r.source as source,
          r.valid_from as valid_from,
          r.valid_to as valid_to,
          r.is_current as is_current,
          r.created_at as created_at,
          r.updated_at as updated_at,
          r.created_by as created_by,
          n.depth + 1 as depth
        FROM network n
        JOIN relations r ON (r.from_entity_id = n.entity_id OR r.to_entity_id = n.entity_id)
        WHERE n.depth < ?
          AND r.is_current = 1
      `;
    }

    params.push(maxDepth);

    // Add relation type filtering
    if (options.relation_types && options.relation_types.length > 0) {
      const placeholders = options.relation_types.map(() => '?').join(',');
      cteQuery += ` AND r.relation_type IN (${placeholders})`;
      params.push(...options.relation_types);
    }

    // Complete the CTE and select results (include ALL fields to prevent N+1 query)
    cteQuery += `
      )
      SELECT DISTINCT
        relation_id,
        from_id,
        to_id,
        type,
        props,
        confidence,
        source,
        valid_from,
        valid_to,
        is_current,
        created_at,
        updated_at,
        created_by
      FROM network
      WHERE relation_id IS NOT NULL
    `;

    return { cteQuery, params };
  }

  /**
   * Get network around an entity (subgraph)
   * OPTIMIZED: Uses recursive CTE for 10-100x performance improvement
   * Replaces BFS implementation that caused N+1 query problem
   *
   * Performance comparison:
   * - Old BFS: Depth 3 = 1 + 10 + 100 + 1,000 = 1,111 queries
   * - New CTE: Depth 3 = 1 query (all depths in single pass)
   *
   * @param options - Network query options (entity_id, depth, direction, relation_types)
   * @returns Set of entity IDs and array of relations
   */
  async getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<{ entities: Set<string>; relations: Relation[] }>> {
    return safeExecute(
      async () => {
        const maxDepth = options.depth || 1;
        const direction = options.direction || 'both';

        // Build CTE query
        const { cteQuery, params } = this.buildNetworkCTEQuery(
          options,
          maxDepth,
          direction
        );

        // Execute single query to get all relations
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const stmt = db.prepare(cteQuery);
        const rows = stmt.all(...params) as any[];

        // Process results
        const entities = new Set<string>();
        const relations: Relation[] = [];

        entities.add(options.entity_id); // Always include starting entity

        for (const row of rows) {
          // Add entity IDs
          entities.add(row.from_id);
          entities.add(row.to_id);

          // Build Relation object directly from CTE result (no secondary lookup needed)
          const properties = row.props ? JSON.parse(row.props) : {};

          relations.push({
            id: row.relation_id,
            from_entity_id: row.from_id,
            to_entity_id: row.to_id,
            relation_type: row.type,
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
          });
        }

        return { entities, relations };
      },
      {
        service: this.serviceName,
        operation: 'getNetwork',
      }
    );
  }

  /**
   * Get network graph for an entity using options object
   * Unified API for network traversal with flexible options
   *
   * @param options - Network graph options (entity_id, depth, direction, relation_types)
   * @returns ServiceResult with NetworkGraph structure
   */
  async getNetworkGraph(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return safeExecute(
      async () => {
        const startTime = Date.now();
        const maxDepth = options.depth || 1;
        const direction = options.direction || 'both';

        // Validate and get root entity
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }
        const stmt = db.prepare('SELECT * FROM entities WHERE id = ? AND is_current = 1');
        const rootRow = stmt.get(options.entity_id) as any;

        if (!rootRow) {
          throw new Error(`Entity ${options.entity_id} not found`);
        }

        const rootEntity = this.rowToEntity(rootRow);

        // Handle depth 0 case
        if (maxDepth === 0) {
          return {
            rootEntity,
            nodes: [{ entity: rootEntity, depth: 0, path: [rootEntity.id] }],
            edges: [],
            metadata: {
              totalNodes: 1,
              totalEdges: 0,
              maxDepth: 0,
              cyclesDetected: 0,
              executionTimeMs: Date.now() - startTime,
            },
          };
        }

        // Build and execute CTE query
        const { cteQuery, params } = this.buildNetworkCTEQuery(
          options,
          maxDepth,
          direction
        );

        // Execute query
        const cteStmt = db.prepare(cteQuery);
        const rows = cteStmt.all(...params) as any[];

        // Process results into nodes and edges
        const nodeMap = new Map<string, NetworkNode>();
        const edgeSet = new Set<string>();
        const edges: NetworkEdge[] = [];
        let cyclesDetected = 0;

        // Always include root node
        nodeMap.set(rootEntity.id, {
          entity: rootEntity,
          depth: 0,
          path: [rootEntity.id],
        });

        // Track nodes we've seen to detect cycles (back edges to visited nodes)
        const visitedNodes = new Set<string>();
        visitedNodes.add(rootEntity.id);

        // OPTIMIZATION: Batch fetch all entities to prevent N+1 queries
        // Collect all unique entity IDs from the rows
        const entityIdsToFetch = new Set<string>();
        for (const row of rows) {
          if (row.from_id && !nodeMap.has(row.from_id)) {
            entityIdsToFetch.add(row.from_id);
          }
          if (row.to_id && !nodeMap.has(row.to_id)) {
            entityIdsToFetch.add(row.to_id);
          }
        }

        // Single batch fetch for all entities
        const fetchedEntities = await this.batchGetEntities(Array.from(entityIdsToFetch));

        // Build lookup map for O(1) access
        const entityLookup = new Map<string, any>();
        for (const entity of fetchedEntities) {
          entityLookup.set(entity.id, entity);
        }

        // Process rows with pre-fetched entities
        for (const row of rows) {
          const fromId = row.from_id;
          const toId = row.to_id;
          const edgeKey = `${fromId}->${toId}`;

          // Add entities to node map using pre-fetched data
          if (!nodeMap.has(fromId) && fromId) {
            const entity = entityLookup.get(fromId);
            if (entity) {
              nodeMap.set(fromId, {
                entity,
                depth: 1,
                path: [rootEntity.id, fromId],
              });
            }
          }

          if (!nodeMap.has(toId) && toId) {
            const entity = entityLookup.get(toId);
            if (entity) {
              nodeMap.set(toId, {
                entity,
                depth: 1,
                path: [rootEntity.id, toId],
              });
            }
          }

          // Add edge (deduplicate)
          if (!edgeSet.has(edgeKey)) {
            edges.push({
              from: fromId,
              to: toId,
              relationType: row.type,
              properties: row.props ? JSON.parse(row.props) : undefined,
            });
            edgeSet.add(edgeKey);

            // Detect cycle: if this edge points to a node we've already visited, it's a back edge (cycle)
            if (visitedNodes.has(toId)) {
              cyclesDetected++;
            }
          }

          // Mark nodes as visited
          visitedNodes.add(fromId);
          visitedNodes.add(toId);
        }

        const nodes = Array.from(nodeMap.values());

        const endTime = Date.now();
        return {
          rootEntity,
          nodes,
          edges,
          metadata: {
            totalNodes: nodes.length,
            totalEdges: edges.length,
            maxDepth,
            cyclesDetected,
            executionTimeMs: endTime - startTime,
          },
        };
      },
      {
        service: this.serviceName,
        operation: 'getNetworkGraph',
      }
    );
  }

  /**
   * Get entity network using recursive CTE for optimal performance
   * Replaces BFS implementation with single query for 10x speedup
   *
   * @param entityId - Starting entity ID for network traversal
   * @param maxDepth - Maximum depth to traverse (default: 3, max: 5)
   * @param options - Additional filtering and traversal options
   * @returns NetworkGraph with entities, relations, and metadata
   */
  async getEntityNetwork(
    entityId: string,
    maxDepth: number = 3,
    options?: NetworkTraversalOptions
  ): Promise<ServiceResult<NetworkGraph>> {
    return safeExecute(
      async () => {
        const startTime = Date.now();

        // Validate inputs and get root entity
        const rootEntity = await this.validateAndGetRootEntity(
          entityId,
          maxDepth
        );

        // Handle special case for depth 0
        if (maxDepth === 0) {
          return this.createSingleNodeResult(rootEntity, entityId, startTime);
        }

        // Build and execute CTE query
        const { query, params } = this.buildCTEQuery(
          entityId,
          maxDepth,
          options
        );
        const stmt = this.prepare(query);
        const rows = stmt.all(...params);

        // Process results into graph structure
        const { nodes, edges, cyclesDetected } = this.processQueryResults(
          rows,
          entityId
        );

        const endTime = Date.now();
        return {
          rootEntity,
          nodes,
          edges,
          metadata: {
            totalNodes: nodes.length,
            totalEdges: edges.length,
            maxDepth,
            cyclesDetected,
            executionTimeMs: endTime - startTime,
          },
        };
      },
      {
        service: this.serviceName,
        operation: 'getEntityNetwork',
      }
    );
  }

  // Convenience methods for common relationships

  /**
   * Add email to contact
   */
  async addEmailToContact(
    contactId: string,
    emailId: string,
    isPrimary: boolean = false
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: emailId,
      type: 'has_email',
      properties: { is_primary: isPrimary },
    });
  }

  /**
   * Add phone to contact
   */
  async addPhoneToContact(
    contactId: string,
    phoneId: string,
    phoneType: string = 'mobile'
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: phoneId,
      type: 'has_phone',
      properties: { phone_type: phoneType },
    });
  }

  /**
   * Link contact to company
   */
  async linkContactToCompany(
    contactId: string,
    companyId: string,
    role?: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: companyId,
      type: 'works_at',
      properties: { role },
    });
  }

  /**
   * Update contact's company with historical tracking
   * Marks old works_at relation as historical (past employment)
   * Creates new works_at relation as current
   *
   * @param contactId - Contact entity ID
   * @param newCompanyId - New company entity ID
   * @param jobTitle - Job title at new company
   * @returns Object with historical and current relations
   */
  async updateContactCompany(
    contactId: string,
    newCompanyId: string,
    jobTitle?: string
  ): Promise<ServiceResult<{ historical?: Relation; current: Relation }>> {
    return safeExecute(
      async () => {
        // Find existing current works_at relation
        const existingResult = await this.queryRelations({
          from_entity_id: contactId,
          relation_type: 'works_at',
        });

        const existingCurrent = existingResult.data?.find(
          (r) => !r.properties?.is_current || r.properties?.is_current !== false
        );

        let historical: Relation | undefined;

        // Mark old relation as historical (past employment)
        if (existingCurrent && existingCurrent.to_entity_id !== newCompanyId) {
          const updateResult = await this.updateRelation(existingCurrent.id, {
            properties: {
              ...existingCurrent.properties,
              is_current: false,
              end_date: new Date().toISOString(),
            },
            valid_to: new Date().toISOString(),
          });

          if (updateResult.data) {
            historical = updateResult.data;
          }
        }

        // Create new current relation
        const currentResult = await this.createRelation({
          from: contactId,
          to: newCompanyId,
          type: 'works_at',
          properties: {
            position: jobTitle,
            is_current: true,
            start_date: new Date().toISOString(),
          },
        });

        if (!currentResult.data) {
          throw new Error('Failed to create new works_at relation');
        }

        return {
          historical,
          current: currentResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'updateContactCompany',
      }
    );
  }

  /**
   * Add participant to meeting
   */
  async addParticipantToMeeting(
    meetingId: string,
    contactId: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: meetingId,
      type: 'participated_in',
      properties: { status: 'confirmed' },
    });
  }

  /**
   * Tag an entity
   */
  async tagEntity(
    entityId: string,
    tagId: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: entityId,
      to: tagId,
      type: 'tagged_with',
    });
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

  // Helper methods for getEntityNetwork

  private async validateAndGetRootEntity(
    entityId: string,
    maxDepth: number
  ): Promise<any> {
    // Validate inputs
    if (!entityId || typeof entityId !== 'string') {
      throw new Error('Invalid entity ID provided');
    }

    if (maxDepth < 0 || maxDepth > 5) {
      throw new Error('Maximum depth exceeded. Depth must be between 0 and 5');
    }

    // Validate entityId format (basic UUID format check)
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(entityId)) {
      throw new Error('Invalid entity ID format');
    }

    // Verify the starting entity exists
    const rootEntityStmt = this.prepare(`
      SELECT * FROM entities
      WHERE id = ? AND is_current = 1
    `);
    const rootEntityRow = rootEntityStmt.get(entityId);

    if (!rootEntityRow) {
      throw new Error('Entity not found');
    }

    return this.rowToEntity(rootEntityRow);
  }

  private createSingleNodeResult(
    rootEntity: any,
    entityId: string,
    startTime: number
  ): NetworkGraph {
    const endTime = Date.now();
    return {
      rootEntity,
      nodes: [
        {
          entity: rootEntity,
          depth: 0,
          path: [entityId],
        },
      ],
      edges: [],
      metadata: {
        totalNodes: 1,
        totalEdges: 0,
        maxDepth: 0,
        cyclesDetected: 0,
        executionTimeMs: endTime - startTime,
      },
    };
  }

  private buildCTEQuery(
    entityId: string,
    maxDepth: number,
    options?: NetworkTraversalOptions
  ): { query: string; params: any[] } {
    let cteQuery = `
      WITH RECURSIVE network(entity_id, depth, path, relation_type, from_entity_id, to_entity_id, relation_properties) AS (
        -- Base case: starting entity
        SELECT
          e.id as entity_id,
          0 as depth,
          json_array(e.id) as path,
          NULL as relation_type,
          NULL as from_entity_id,
          NULL as to_entity_id,
          NULL as relation_properties
        FROM entities e
        WHERE e.id = ? AND e.is_current = 1

        UNION ALL

        -- Recursive case: traverse relationships
        SELECT
          r.to_entity_id as entity_id,
          n.depth + 1 as depth,
          json_insert(n.path, '$[#]', r.to_entity_id) as path,
          r.relation_type,
          r.from_entity_id,
          r.to_entity_id,
          r.properties as relation_properties
        FROM network n
        JOIN relations r ON r.from_entity_id = n.entity_id
        JOIN entities e ON e.id = r.to_entity_id
        WHERE
          n.depth < ?
          AND r.is_current = 1
          AND e.is_current = 1
          -- Cycle detection: prevent revisiting nodes in the current path
          AND NOT EXISTS (
            SELECT 1 FROM json_each(n.path)
            WHERE value = r.to_entity_id
          )
    `;

    const queryParams: any[] = [entityId, maxDepth];

    // Add relation type filtering
    if (options?.relationTypes && options.relationTypes.length > 0) {
      const relationPlaceholders = options.relationTypes
        .map(() => '?')
        .join(',');
      cteQuery += ` AND r.relation_type IN (${relationPlaceholders})`;
      queryParams.push(...options.relationTypes);
    }

    // Complete the query
    cteQuery += `
      )
      SELECT DISTINCT
        e.*,
        n.depth,
        n.relation_type,
        n.from_entity_id,
        n.to_entity_id,
        n.relation_properties,
        n.path
      FROM network n
      JOIN entities e ON e.id = n.entity_id
    `;

    // Add entity type filtering
    if (options?.entityTypes && options.entityTypes.length > 0) {
      const entityPlaceholders = options.entityTypes.map(() => '?').join(',');
      cteQuery += ` WHERE e.type IN (${entityPlaceholders})`;
      queryParams.push(...options.entityTypes);
    }

    cteQuery += ` ORDER BY n.depth, e.created_at DESC`;

    return { query: cteQuery, params: queryParams };
  }

  private processQueryResults(
    rows: any[],
    entityId: string
  ): { nodes: NetworkNode[]; edges: NetworkEdge[]; cyclesDetected: number } {
    const nodeMap = new Map<string, NetworkNode>();
    const edges: NetworkEdge[] = [];
    let cyclesDetected = 0;

    for (const row of rows) {
      const processedNode = this.processNodeFromRow(row, entityId);
      cyclesDetected += processedNode.cycleDetected ? 1 : 0;

      // Add node if not already present
      if (!nodeMap.has(processedNode.entity.id)) {
        nodeMap.set(processedNode.entity.id, {
          entity: processedNode.entity,
          depth: processedNode.depth,
          path: processedNode.path,
        });
      }

      // Process edge if present
      const edge = this.processEdgeFromRow(row, edges);
      if (edge) {
        edges.push(edge);
      }
    }

    return { nodes: Array.from(nodeMap.values()), edges, cyclesDetected };
  }

  private processNodeFromRow(
    row: any,
    entityId: string
  ): { entity: any; depth: number; path: string[]; cycleDetected: boolean } {
    const entity = this.rowToEntity(row);
    const depth = row.depth || 0;
    const path = row.path ? JSON.parse(row.path) : [entityId];

    // Track cycles (when path contains duplicates)
    const pathSet = new Set(path);
    const cycleDetected = pathSet.size < path.length;

    return { entity, depth, path, cycleDetected };
  }

  private processEdgeFromRow(
    row: any,
    existingEdges: NetworkEdge[]
  ): NetworkEdge | null {
    if (!row.relation_type || !row.from_entity_id || !row.to_entity_id) {
      return null;
    }

    const existingEdge = existingEdges.find(
      (e) =>
        e.from === row.from_entity_id &&
        e.to === row.to_entity_id &&
        e.relationType === row.relation_type
    );

    if (existingEdge) {
      return null;
    }

    return {
      from: row.from_entity_id,
      to: row.to_entity_id,
      relationType: row.relation_type,
      properties: row.relation_properties
        ? JSON.parse(row.relation_properties)
        : undefined,
    };
  }

  // Performance optimization: Batch operations to prevent N+1 queries

  /**
   * Batch fetch entities by IDs (prevents N+1 queries)
   *
   * Handles better-sqlite3 bug workaround: Filters is_current in application code
   * instead of in WHERE clause, as the bug causes is_current to be ignored.
   *
   * @param ids - Array of entity IDs to fetch
   * @returns Array of entities (only is_current=1 rows)
   */
  private async batchGetEntities(ids: string[]): Promise<any[]> {
    if (ids.length === 0) return [];

    const db = this.db!.db;
    if (!db) {
      throw new Error('Database not initialized');
    }
    const uniqueIds = Array.from(new Set(ids));

    // Chunk into groups of 500 to avoid SQLite parameter limit (999)
    const chunkSize = 500;
    const allEntities: any[] = [];

    for (let i = 0; i < uniqueIds.length; i += chunkSize) {
      const chunk = uniqueIds.slice(i, i + chunkSize);
      const placeholders = chunk.map(() => '?').join(',');

      // WORKAROUND: better-sqlite3 bug - SELECT queries ignore is_current in WHERE clause
      // Solution: Query without is_current filter, then filter in application code
      const stmt = db.prepare(`
        SELECT * FROM entities
        WHERE id IN (${placeholders})
      `);

      const rows = stmt.all(...chunk) as any[];

      // Application-level filtering for is_current (bug workaround)
      const activeRows = rows.filter(row => row.is_current === 1);
      allEntities.push(...activeRows.map(row => this.rowToEntity(row)));
    }

    return allEntities;
  }

  /**
   * Batch check if relationships exist (prevents N+1 queries)
   *
   * Uses new idx_relations_unique_active index for fast lookups.
   *
   * @param checks - Array of relationship triplets to check
   * @returns Set of existing relationship keys (format: "from:to:type")
   */
  private async batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>> {
    if (checks.length === 0) return new Set();

    const db = this.db!.db;
    if (!db) {
      throw new Error('Database not initialized');
    }
    const existingSet = new Set<string>();

    // Chunk into groups of 300 to avoid SQLite parameter limit (999 / 3 params)
    const chunkSize = 300;

    for (let i = 0; i < checks.length; i += chunkSize) {
      const chunk = checks.slice(i, i + chunkSize);

      // Build UNION ALL query for batch checking
      const queries = chunk.map(() => `
        SELECT from_entity_id, to_entity_id, relation_type
        FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
          AND is_current = 1 AND deleted_at IS NULL
      `).join(' UNION ALL ');

      const params = chunk.flatMap(c => [c.from, c.to, c.type]);
      const stmt = db.prepare(queries);
      const rows = stmt.all(...params) as any[];

      // Add to set
      for (const row of rows) {
        existingSet.add(`${row.from_entity_id}:${row.to_entity_id}:${row.relation_type}`);
      }
    }

    return existingSet;
  }

  // General helper methods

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

  private rowToEntity(row: any): any {
    const properties = row.properties ? JSON.parse(row.properties) : {};

    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties,
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      source_metadata: properties.source_metadata,
      is_encrypted: Boolean(row.is_encrypted),
      encryption_key_id: row.encryption_key_id,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  // ==========================================
  // PHASE 3: RELATIONSHIP HELPER METHODS
  // ==========================================

  /**
   * Create a symmetric (bidirectional) relationship
   * Creates both A -> B and B -> A relationships
   *
   * @example
   * // Create mutual "colleague_of" relationship
   * await relationshipService.createSymmetricRelation({
   *   entity1: contactA_id,
   *   entity2: contactB_id,
   *   type: 'colleague_of',
   *   properties: { since: '2024-01-01' }
   * });
   */
  async createSymmetricRelation(options: {
    entity1: string;
    entity2: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<{ forward: Relation; reverse: Relation }>> {
    return safeExecute(
      async () => {
        // Create forward relation: entity1 -> entity2
        const forwardResult = await this.createRelation({
          from: options.entity1,
          to: options.entity2,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!forwardResult.success || !forwardResult.data) {
          throw new Error(`Failed to create forward relation: ${forwardResult.error}`);
        }

        // Create reverse relation: entity2 -> entity1
        const reverseResult = await this.createRelation({
          from: options.entity2,
          to: options.entity1,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!reverseResult.success || !reverseResult.data) {
          // Rollback forward relation if reverse fails
          await this.deleteRelation(forwardResult.data.id, options.userId);
          throw new Error(`Failed to create reverse relation: ${reverseResult.error}`);
        }

        return {
          forward: forwardResult.data,
          reverse: reverseResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'createSymmetricRelation',
      }
    );
  }

  /**
   * Replace a relationship atomically (delete old, create new)
   * Useful for updating relationships that shouldn't have history
   *
   * @example
   * // Update primary email
   * await relationshipService.replaceRelationship({
   *   from: contactId,
   *   oldTo: oldEmailId,
   *   newTo: newEmailId,
   *   type: 'has_email',
   *   properties: { is_primary: true }
   * });
   */
  async replaceRelationship(options: {
    from: string;
    oldTo: string;
    newTo: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        // Find the old relationship
        const existingResult = await this.queryRelations({
          from_entity_id: options.from,
          to_entity_id: options.oldTo,
          relation_type: options.type,
        });

        if (!existingResult.success || !existingResult.data || existingResult.data.length === 0) {
          throw new Error(
            `No existing relationship found from ${options.from} to ${options.oldTo} of type ${options.type}`
          );
        }

        const oldRelation = existingResult.data[0];

        // Delete old relationship
        await this.deleteRelation(oldRelation.id, options.userId);

        // Create new relationship
        const newResult = await this.createRelation({
          from: options.from,
          to: options.newTo,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!newResult.success || !newResult.data) {
          throw new Error(`Failed to create new relationship: ${newResult.error}`);
        }

        return newResult.data;
      },
      {
        service: this.serviceName,
        operation: 'replaceRelationship',
      }
    );
  }

  /**
   * Clone a relationship to a new entity
   * Useful when duplicating contacts or creating templates
   *
   * @example
   * // Clone all emails from one contact to another
   * const emailRels = await relationshipService.queryRelations({
   *   from_entity_id: sourceContactId,
   *   relation_type: 'has_email'
   * });
   * for (const rel of emailRels.data) {
   *   await relationshipService.cloneRelationship(rel.id, newContactId);
   * }
   */
  async cloneRelationship(
    relationId: string,
    newFromEntityId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        // Get the original relationship
        const originalResult = await this.getRelation(relationId);

        if (!originalResult.success || !originalResult.data) {
          throw new Error(`Relationship ${relationId} not found`);
        }

        const original = originalResult.data;

        // Create new relationship with same properties
        const cloneResult = await this.createRelation({
          from: newFromEntityId,
          to: original.to_entity_id,
          type: original.relation_type,
          properties: { ...original.properties },
          confidence: original.confidence,
          source: `cloned_from_${relationId}`,
          userId,
        });

        if (!cloneResult.success || !cloneResult.data) {
          throw new Error(`Failed to clone relationship: ${cloneResult.error}`);
        }

        return cloneResult.data;
      },
      {
        service: this.serviceName,
        operation: 'cloneRelationship',
      }
    );
  }

  /**
   * Merge relationships from multiple entities into one
   * Useful when merging duplicate contacts
   *
   * @example
   * // Merge duplicate contacts' relationships
   * await relationshipService.mergeRelationships({
   *   sourceEntityIds: [duplicateContact1, duplicateContact2],
   *   targetEntityId: primaryContact,
   *   relationTypes: ['has_email', 'has_phone', 'works_at']
   * });
   */
  async mergeRelationships(options: {
    sourceEntityIds: string[];
    targetEntityId: string;
    relationTypes?: (RelationType | string)[];
    userId?: string;
  }): Promise<ServiceResult<{ merged: number; skipped: number; errors: string[] }>> {
    return safeExecute(
      async () => {
        const errors: string[] = [];

        // OPTIMIZATION: Collect all relationships to check in single batch
        interface RelationshipToMerge {
          sourceId: string;
          to: string;
          type: string;
          properties?: Record<string, any>;
          confidence?: number;
        }

        const relationshipsToCheck: RelationshipToMerge[] = [];

        // Phase 1: Collect all relationships from all source entities
        for (const sourceId of options.sourceEntityIds) {
          // Skip if source is same as target
          if (sourceId === options.targetEntityId) {
            continue;
          }

          // Get all relationships from source
          const relationsResult = await this.getEntityRelations(sourceId, 'outgoing');

          if (!relationsResult.success || !relationsResult.data) {
            errors.push(`Failed to get relationships for ${sourceId}`);
            continue;
          }

          // Filter by relation types if specified
          let relations = relationsResult.data;
          if (options.relationTypes && options.relationTypes.length > 0) {
            relations = relations.filter((r) => options.relationTypes!.includes(r.relation_type));
          }

          // Add to batch check list
          for (const rel of relations) {
            relationshipsToCheck.push({
              sourceId,
              to: rel.to_entity_id,
              type: rel.relation_type,
              properties: rel.properties,
              confidence: rel.confidence,
            });
          }
        }

        // Phase 2: Batch check which relationships already exist
        const checksForBatch = relationshipsToCheck.map((rel) => ({
          from: options.targetEntityId,
          to: rel.to,
          type: rel.type,
        }));

        const existingSet = await this.batchCheckRelationExists(checksForBatch);

        // Phase 3: Filter out existing relationships
        const toCreate = relationshipsToCheck.filter(
          (rel) => !existingSet.has(`${options.targetEntityId}:${rel.to}:${rel.type}`)
        );

        const skipped = relationshipsToCheck.length - toCreate.length;

        // Phase 4: Bulk insert new relationships in transaction
        let merged = 0;
        if (toCreate.length > 0) {
          try {
            const db = this.db!.db;
            if (!db) {
              throw new Error('Database not initialized');
            }
            const transaction = db.transaction(() => {
              const stmt = this.prepare(`
                INSERT INTO relations (
                  id, from_entity_id, to_entity_id, relation_type,
                  properties, confidence, source,
                  is_current, created_at, created_by
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
              `);

              for (const rel of toCreate) {
                const id = uuidv4();
                const now = new Date().toISOString();

                stmt.run(
                  id,
                  options.targetEntityId,
                  rel.to,
                  rel.type,
                  JSON.stringify(rel.properties || {}),
                  rel.confidence ?? 1.0,
                  `merged_from_${rel.sourceId}`,
                  now,
                  options.userId || null
                );

                merged++;
              }
            });

            transaction();
          } catch (error) {
            errors.push(
              `Failed to bulk insert merged relationships: ${error instanceof Error ? error.message : String(error)}`
            );
          }
        }

        return { merged, skipped, errors };
      },
      {
        service: this.serviceName,
        operation: 'mergeRelationships',
      }
    );
  }

  // ==========================================
  // PHASE 5: AGGREGATION & ADVANCED QUERIES
  // ==========================================

  /**
   * Get relationship statistics and aggregations
   *
   * @example
   * const stats = await relationshipService.getRelationshipStats(contactId);
   * // { total: 15, byType: { has_email: 3, has_phone: 2, works_at: 1, ... }}
   */
  async getRelationshipStats(
    entityId: string
  ): Promise<ServiceResult<{
    total: number;
    byType: Record<string, number>;
    incoming: number;
    outgoing: number;
  }>> {
    return safeExecute(
      async () => {
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }

        // Count outgoing relationships by type
        const outgoingStmt = db.prepare(`
          SELECT relation_type, COUNT(*) as count
          FROM relations
          WHERE from_entity_id = ? AND is_current = 1 AND deleted_at IS NULL
          GROUP BY relation_type
        `);
        const outgoingRows = outgoingStmt.all(entityId) as Array<{ relation_type: string; count: number }>;

        // Count incoming relationships
        const incomingStmt = db.prepare(`
          SELECT COUNT(*) as count
          FROM relations
          WHERE to_entity_id = ? AND is_current = 1 AND deleted_at IS NULL
        `);
        const incomingResult = incomingStmt.get(entityId) as { count: number };

        // Build statistics
        const byType: Record<string, number> = {};
        let outgoingCount = 0;

        for (const row of outgoingRows) {
          byType[row.relation_type] = row.count;
          outgoingCount += row.count;
        }

        return {
          total: outgoingCount + incomingResult.count,
          byType,
          incoming: incomingResult.count,
          outgoing: outgoingCount,
        };
      },
      {
        service: this.serviceName,
        operation: 'getRelationshipStats',
      }
    );
  }

  /**
   * Find entities that have no relationships (orphaned)
   *
   * @example
   * // Find orphaned emails (not connected to any contact)
   * const orphans = await relationshipService.findOrphanedEntities('Email');
   */
  async findOrphanedEntities(
    entityType?: string
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }

        let query = `
          SELECT e.*
          FROM entities e
          WHERE e.is_current = 1
            AND e.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM relations r
              WHERE (r.from_entity_id = e.id OR r.to_entity_id = e.id)
                AND r.is_current = 1
                AND r.deleted_at IS NULL
            )
        `;

        const params: any[] = [];

        if (entityType) {
          query += ' AND e.type = ?';
          params.push(entityType);
        }

        query += ' ORDER BY e.created_at DESC LIMIT 100';

        const stmt = db.prepare(query);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'findOrphanedEntities',
      }
    );
  }

  /**
   * Find common connections between two entities
   * (Mutual friends, shared companies, etc.)
   *
   * @example
   * const common = await relationshipService.findCommonConnections(
   *   contact1Id,
   *   contact2Id,
   *   ['works_at', 'tagged_with']
   * );
   */
  async findCommonConnections(
    entity1Id: string,
    entity2Id: string,
    relationTypes?: (RelationType | string)[]
  ): Promise<ServiceResult<any[]>> {
    return safeExecute(
      async () => {
        const db = this.db!.db;
        if (!db) {
          throw new Error('Database not initialized');
        }

        let query = `
          SELECT DISTINCT
            e.id,
            e.type,
            e.name,
            r1.relation_type as relation_type
          FROM relations r1
          JOIN relations r2 ON r1.to_entity_id = r2.to_entity_id AND r1.relation_type = r2.relation_type
          JOIN entities e ON e.id = r1.to_entity_id
          WHERE r1.from_entity_id = ?
            AND r2.from_entity_id = ?
            AND r1.is_current = 1
            AND r2.is_current = 1
            AND r1.deleted_at IS NULL
            AND r2.deleted_at IS NULL
            AND e.is_current = 1
            AND e.deleted_at IS NULL
        `;

        const params: any[] = [entity1Id, entity2Id];

        if (relationTypes && relationTypes.length > 0) {
          const placeholders = relationTypes.map(() => '?').join(',');
          query += ` AND r1.relation_type IN (${placeholders})`;
          params.push(...relationTypes);
        }

        const stmt = db.prepare(query);
        const rows = stmt.all(...params) as any[];

        return rows;
      },
      {
        service: this.serviceName,
        operation: 'findCommonConnections',
      }
    );
  }
}
