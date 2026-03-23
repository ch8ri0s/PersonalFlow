# RelationshipService API Contract

**Version**: 1.0.0
**Status**: Immutable during refactoring
**Source**: `/src/services/kg/RelationshipService.ts`

## Purpose

This contract defines the public API of RelationshipService that MUST remain unchanged during refactoring. All consumers depend on these method signatures.

## Lifecycle Methods

```typescript
interface RelationshipServiceLifecycle {
  initialize(): Promise<void>;
  isInitialized(): boolean;
  shutdown(): Promise<void>;
}
```

## CRUD Operations

```typescript
interface RelationshipCRUDAPI {
  /**
   * Create a relationship between two entities
   * @param fromEntityId - Source entity ID
   * @param toEntityId - Target entity ID
   * @param type - Relationship type (e.g., 'employee_of', 'has_email')
   * @param data - Additional relationship properties
   * @returns ServiceResult with created relation
   */
  createRelationship(
    fromEntityId: string,
    toEntityId: string,
    type: string,
    data?: Record<string, any>
  ): Promise<ServiceResult<Relation>>;

  /**
   * Get a relationship by ID
   * @param id - Relationship ID
   * @returns ServiceResult with relation or null
   */
  getRelationship(id: string): Promise<ServiceResult<Relation | null>>;

  /**
   * Update relationship properties
   * @param id - Relationship ID
   * @param updates - Properties to update
   * @returns ServiceResult with updated relation
   */
  updateRelationship(
    id: string,
    updates: Partial<Relation>
  ): Promise<ServiceResult<Relation>>;

  /**
   * Delete a relationship (soft delete)
   * @param id - Relationship ID
   * @returns ServiceResult indicating success
   */
  deleteRelationship(id: string): Promise<ServiceResult<boolean>>;

  /**
   * Hard delete a relationship
   * @param id - Relationship ID
   * @returns ServiceResult indicating success
   */
  hardDeleteRelationship(id: string): Promise<ServiceResult<boolean>>;
}
```

## Query Operations

```typescript
interface RelationshipQueryAPI {
  /**
   * Find all relationships for an entity
   * @param entityId - Entity to find relationships for
   * @param options - Query options
   * @returns ServiceResult with array of relations
   */
  findRelationships(
    entityId: string,
    options?: FindRelationshipOptions
  ): Promise<ServiceResult<Relation[]>>;

  /**
   * Find relationships between two entities
   * @param fromId - Source entity ID
   * @param toId - Target entity ID
   * @param type - Optional relationship type filter
   * @returns ServiceResult with matching relations
   */
  findBetween(
    fromId: string,
    toId: string,
    type?: string
  ): Promise<ServiceResult<Relation[]>>;

  /**
   * Get relationship statistics for an entity
   * @param entityId - Entity to get stats for
   * @returns ServiceResult with relationship statistics
   */
  getRelationshipStats(
    entityId: string
  ): Promise<ServiceResult<RelationshipStats>>;

  /**
   * Check if relationship exists
   * @param fromId - Source entity ID
   * @param toId - Target entity ID
   * @param type - Relationship type
   * @returns true if relationship exists
   */
  exists(
    fromId: string,
    toId: string,
    type: string
  ): Promise<boolean>;
}

interface FindRelationshipOptions {
  type?: string | string[];      // Filter by type(s)
  direction?: 'in' | 'out' | 'both';  // Relationship direction
  includeDeleted?: boolean;       // Include soft-deleted
  limit?: number;                 // Max results
  offset?: number;                // Pagination offset
}

interface RelationshipStats {
  total: number;
  byType: Record<string, number>;
  incoming: number;
  outgoing: number;
}
```

## Graph Traversal

```typescript
interface GraphTraversalAPI {
  /**
   * Traverse graph from a starting entity
   * @param startId - Starting entity ID
   * @param depth - Max traversal depth
   * @param options - Traversal options
   * @returns ServiceResult with graph nodes
   */
  traverseGraph(
    startId: string,
    depth: number,
    options?: TraversalOptions
  ): Promise<ServiceResult<GraphNode[]>>;

  /**
   * Find shortest path between two entities
   * @param fromId - Source entity ID
   * @param toId - Target entity ID
   * @param options - Pathfinding options
   * @returns ServiceResult with path (array of nodes/edges)
   */
  findPath(
    fromId: string,
    toId: string,
    options?: PathfindingOptions
  ): Promise<ServiceResult<GraphPath>>;

  /**
   * Get network graph for visualization
   * @param entityId - Center entity ID
   * @param options - Network options
   * @returns ServiceResult with network graph data
   */
  getNetworkGraph(
    entityId: string,
    options?: NetworkGraphOptions
  ): Promise<ServiceResult<NetworkGraph>>;

  /**
   * Find connected components
   * @param options - Component detection options
   * @returns ServiceResult with component groups
   */
  findConnectedComponents(
    options?: ComponentOptions
  ): Promise<ServiceResult<EntityGroup[]>>;
}

interface TraversalOptions {
  types?: string[];           // Relationship types to follow
  direction?: 'in' | 'out' | 'both';
  entityTypes?: EntityType[]; // Entity types to include
  maxNodes?: number;          // Max nodes to return
}

interface NetworkGraphOptions {
  depth?: number;             // Traversal depth (default: 2)
  types?: string[];           // Relationship types
  includeStats?: boolean;     // Include node statistics
  layout?: 'force' | 'circular' | 'hierarchical';
}

interface GraphNode {
  id: string;
  type: EntityType;
  label: string;
  depth: number;
  properties?: Record<string, any>;
  relations?: Relation[];
}

interface NetworkGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
  metadata?: GraphMetadata;
}
```

## Batch Operations

```typescript
interface BatchRelationshipAPI {
  /**
   * Create multiple relationships in a transaction
   * @param relations - Array of relationship definitions
   * @param options - Batch options
   * @returns ServiceResult with batch result
   */
  createBatch(
    relations: CreateRelationInput[],
    options?: BatchOptions
  ): Promise<ServiceResult<BatchResult<Relation>>>;

  /**
   * Delete multiple relationships
   * @param ids - Relationship IDs to delete
   * @param options - Batch options
   * @returns ServiceResult with batch result
   */
  deleteBatch(
    ids: string[],
    options?: BatchOptions
  ): Promise<ServiceResult<BatchResult<boolean>>>;

  /**
   * Update multiple relationships
   * @param updates - Array of updates
   * @param options - Batch options
   * @returns ServiceResult with batch result
   */
  updateBatch(
    updates: UpdateRelationInput[],
    options?: BatchOptions
  ): Promise<ServiceResult<BatchResult<Relation>>>;
}

interface CreateRelationInput {
  fromEntityId: string;
  toEntityId: string;
  type: string;
  data?: Record<string, any>;
}

interface BatchOptions {
  transaction?: boolean;      // Use transaction (default: true)
  stopOnError?: boolean;      // Stop on first error
  validateFirst?: boolean;    // Validate all before executing
}
```

## Validation

```typescript
interface RelationshipValidationAPI {
  /**
   * Validate a relationship before creation
   * @param from - Source entity ID
   * @param to - Target entity ID
   * @param type - Relationship type
   * @returns ServiceResult with validation result
   */
  validateRelationship(
    from: string,
    to: string,
    type: string
  ): Promise<ServiceResult<ValidationResult>>;

  /**
   * Check if relationship type is valid
   * @param type - Relationship type to check
   * @returns true if valid
   */
  isValidType(type: string): boolean;

  /**
   * Get allowed relationship types for entity pair
   * @param fromType - Source entity type
   * @param toType - Target entity type
   * @returns Array of allowed relationship types
   */
  getAllowedTypes(
    fromType: EntityType,
    toType: EntityType
  ): string[];
}
```

## Backward Compatibility Requirements

1. **Method signatures**: ALL method signatures above MUST remain unchanged
2. **Return types**: ServiceResult<T> pattern MUST be preserved
3. **Error handling**: Existing error codes MUST continue to work
4. **Graph structure**: NetworkGraph format MUST remain compatible
5. **Options**: New options MAY be added but existing ones MUST NOT change
