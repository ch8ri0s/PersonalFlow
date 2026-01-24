# EntityRepository API Contract

**Version**: 1.0.0
**Status**: Immutable during refactoring
**Source**: `/src/repositories/EntityRepository.ts`

## Purpose

This contract defines the public API of EntityRepository that MUST remain unchanged during refactoring. The repository implements IRepository interface and provides data access for all entity types.

## IRepository Interface (Required)

```typescript
interface IRepository<T> {
  /**
   * Create a new entity
   * @param data - Entity creation data
   * @returns Created entity
   */
  create(data: EntityCreateInput): Promise<T>;

  /**
   * Get entity by ID
   * @param id - Entity ID
   * @returns Entity or null if not found
   */
  get(id: string): Promise<T | null>;

  /**
   * Update an entity
   * @param id - Entity ID
   * @param data - Partial update data
   * @returns Updated entity
   */
  update(id: string, data: Partial<T>): Promise<T>;

  /**
   * Delete an entity (soft delete)
   * @param id - Entity ID
   * @returns true if deleted
   */
  delete(id: string): Promise<boolean>;

  /**
   * Find entities matching filter
   * @param filter - Query filter
   * @param options - Query options
   * @returns Array of matching entities
   */
  find(filter: EntityFilter, options?: QueryOptions): Promise<T[]>;

  /**
   * Count entities matching filter
   * @param filter - Query filter
   * @returns Count of matching entities
   */
  count(filter?: EntityFilter): Promise<number>;

  /**
   * Check if entity exists
   * @param id - Entity ID
   * @returns true if exists
   */
  exists(id: string): Promise<boolean>;
}
```

## Entity-Specific Operations

```typescript
interface EntityRepositoryAPI extends IRepository<Entity> {
  /**
   * Find entities by type
   * @param type - Entity type
   * @param options - Query options
   * @returns Array of entities of that type
   */
  findByType(type: EntityType, options?: QueryOptions): Promise<Entity[]>;

  /**
   * Find entity by email address
   * @param email - Email to search for
   * @returns Entity or null
   */
  findByEmail(email: string): Promise<Entity | null>;

  /**
   * Find entity by name (exact or fuzzy)
   * @param name - Name to search for
   * @param options - Search options
   * @returns Array of matching entities
   */
  findByName(name: string, options?: NameSearchOptions): Promise<Entity[]>;

  /**
   * Find entities created within date range
   * @param from - Start date
   * @param to - End date
   * @param type - Optional entity type filter
   * @returns Array of entities
   */
  findByDateRange(
    from: Date,
    to: Date,
    type?: EntityType
  ): Promise<Entity[]>;

  /**
   * Get entities with their relationships
   * @param ids - Entity IDs
   * @param options - Include options
   * @returns Entities with relations attached
   */
  getWithRelations(
    ids: string[],
    options?: RelationIncludeOptions
  ): Promise<EntityWithRelations[]>;
}

interface NameSearchOptions {
  fuzzy?: boolean;           // Use fuzzy matching
  threshold?: number;        // Similarity threshold
  limit?: number;            // Max results
}

interface RelationIncludeOptions {
  types?: string[];          // Relationship types to include
  depth?: number;            // Relation depth
  direction?: 'in' | 'out' | 'both';
}
```

## Embedding Operations

```typescript
interface EmbeddingRepositoryAPI {
  /**
   * Store embedding for an entity
   * @param entityId - Entity ID
   * @param embedding - Embedding vector
   * @returns true if stored
   */
  storeEmbedding(entityId: string, embedding: number[]): Promise<boolean>;

  /**
   * Get embedding for an entity
   * @param entityId - Entity ID
   * @returns Embedding vector or null
   */
  getEmbedding(entityId: string): Promise<number[] | null>;

  /**
   * Find similar entities by embedding
   * @param embedding - Query embedding
   * @param threshold - Similarity threshold (0-1)
   * @param options - Search options
   * @returns Array of similar entities with scores
   */
  findSimilar(
    embedding: number[],
    threshold: number,
    options?: SimilarityOptions
  ): Promise<SimilarityResult[]>;

  /**
   * Find similar entities to a given entity
   * @param entityId - Reference entity ID
   * @param threshold - Similarity threshold
   * @param limit - Max results
   * @returns Array of similar entities
   */
  findSimilarTo(
    entityId: string,
    threshold: number,
    limit?: number
  ): Promise<SimilarityResult[]>;

  /**
   * Check if entity has embedding
   * @param entityId - Entity ID
   * @returns true if has embedding
   */
  hasEmbedding(entityId: string): Promise<boolean>;

  /**
   * Delete embedding for an entity
   * @param entityId - Entity ID
   * @returns true if deleted
   */
  deleteEmbedding(entityId: string): Promise<boolean>;
}

interface SimilarityOptions {
  limit?: number;            // Max results (default: 10)
  type?: EntityType;         // Filter by entity type
  excludeIds?: string[];     // IDs to exclude
  includeScore?: boolean;    // Include similarity score
}

interface SimilarityResult {
  entity: Entity;
  score: number;
}
```

## Batch Operations

```typescript
interface BatchRepositoryAPI {
  /**
   * Create multiple entities
   * @param items - Array of entity creation data
   * @returns Created entities
   */
  batchCreate(items: EntityCreateInput[]): Promise<Entity[]>;

  /**
   * Get multiple entities by ID
   * @param ids - Entity IDs
   * @returns Array of entities (nulls for not found)
   */
  batchGet(ids: string[]): Promise<(Entity | null)[]>;

  /**
   * Update multiple entities
   * @param updates - Array of updates
   * @returns Updated entities
   */
  batchUpdate(
    updates: Array<{ id: string; data: Partial<Entity> }>
  ): Promise<Entity[]>;

  /**
   * Delete multiple entities
   * @param ids - Entity IDs
   * @returns Number of deleted entities
   */
  batchDelete(ids: string[]): Promise<number>;
}
```

## Query Building

```typescript
interface QueryBuilderAPI {
  /**
   * Build and execute a complex query
   * @param builder - Query builder function
   * @returns Query results
   */
  query<R>(
    builder: (qb: EntityQueryBuilder) => EntityQueryBuilder
  ): Promise<R[]>;

  /**
   * Execute raw SQL (for advanced queries)
   * @param sql - SQL query
   * @param params - Query parameters
   * @returns Query results
   */
  raw<R>(sql: string, params?: any[]): Promise<R[]>;
}

interface EntityQueryBuilder {
  select(...fields: string[]): EntityQueryBuilder;
  where(field: string, op: string, value: any): EntityQueryBuilder;
  whereIn(field: string, values: any[]): EntityQueryBuilder;
  orderBy(field: string, direction?: 'asc' | 'desc'): EntityQueryBuilder;
  limit(n: number): EntityQueryBuilder;
  offset(n: number): EntityQueryBuilder;
  join(table: string, on: string): EntityQueryBuilder;
}
```

## Data Types

```typescript
interface EntityCreateInput {
  type: EntityType;
  name?: string;
  properties: Record<string, any>;
  metadata?: Record<string, any>;
}

interface EntityFilter {
  type?: EntityType | EntityType[];
  name?: string;
  properties?: Record<string, any>;
  createdAfter?: Date;
  createdBefore?: Date;
  updatedAfter?: Date;
  isDeleted?: boolean;
}

interface QueryOptions {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
  includeDeleted?: boolean;
}
```

## Backward Compatibility Requirements

1. **IRepository interface**: ALL IRepository methods MUST be implemented unchanged
2. **Return types**: Promise-based returns MUST be preserved
3. **Error handling**: Database errors MUST be properly wrapped
4. **Transactions**: Transaction support MUST be maintained
5. **Embedding storage**: Vector storage format MUST remain compatible
