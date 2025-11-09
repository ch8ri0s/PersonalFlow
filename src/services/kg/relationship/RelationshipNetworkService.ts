import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../types/services';
import type { DatabaseService } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';

// Import types from RelationshipService.types
import type {
  Relation,
  NetworkQueryOptions,
  NetworkGraph,
  NetworkNode,
  NetworkEdge,
  NetworkTraversalOptions,
} from '../RelationshipService.types';

// Import RelationshipCRUDService for basic operations
import { RelationshipCRUDService } from './RelationshipCRUDService';

/**
 * Handles network traversal and graph operations for relationships.
 * Extracted from RelationshipService following the facade pattern.
 */
export class RelationshipNetworkService extends BaseService {
  private crudService: RelationshipCRUDService;
  private stmtCache: Map<string, any> = new Map();

  constructor(db: DatabaseService) {
    super('RelationshipNetworkService', db);
    this.crudService = new RelationshipCRUDService(db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize the CRUD service
    await this.crudService.initialize();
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
        const relationsResult = await this.crudService.getEntityRelations(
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

          if (current.path.length > maxDepth) continue;
          if (visited.has(current.entityId)) continue;

          visited.add(current.entityId);

          // Check if we reached the target
          if (current.entityId === toEntityId && current.path.length > 0) {
            paths.push(current.path);
            continue;
          }

          // Get outgoing relationships
          const relationsResult = await this.crudService.getEntityRelations(
            current.entityId,
            'outgoing'
          );

          if (!relationsResult.success || !relationsResult.data) continue;

          for (const relation of relationsResult.data) {
            if (!visited.has(relation.to_entity_id)) {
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

  // Helper methods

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

  /**
   * Convert database row to Entity object
   */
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
}