# IntelligenceService API Contract

**Version**: 1.0.0
**Status**: Immutable during refactoring
**Source**: `/src/services/kg/IntelligenceService.ts`

## Purpose

This contract defines the public API of IntelligenceService that MUST remain unchanged during refactoring. All consumers depend on these method signatures.

## Lifecycle Methods

```typescript
interface IntelligenceServiceLifecycle {
  /**
   * Initialize the service and all dependencies
   * @returns Promise that resolves when initialization is complete
   */
  initialize(): Promise<void>;

  /**
   * Check if service is ready for use
   * @returns true if initialized and ready
   */
  isInitialized(): boolean;

  /**
   * Get current service status
   * @returns ServiceStatus object with health information
   */
  getStatus(): ServiceStatus;

  /**
   * Graceful shutdown
   * @returns Promise that resolves when shutdown is complete
   */
  shutdown(): Promise<void>;
}
```

## Entity Extraction

```typescript
interface EntityExtractionAPI {
  /**
   * Extract entities from text or parsed HTML content
   * @param input - Raw text string or ParsedHTML object
   * @param options - Extraction options (confidence threshold, entity types)
   * @returns ServiceResult with array of extracted entities
   */
  extractEntities(
    input: string | ParsedHTML,
    options?: ExtractEntityOptions
  ): Promise<ServiceResult<ExtractedEntity[]>>;

  /**
   * Extract entities with relationship inference
   * @param input - Content to analyze
   * @param context - Additional context for extraction
   * @returns ServiceResult with entities and inferred relationships
   */
  extractWithRelationships(
    input: string | ParsedHTML,
    context?: ExtractionContext
  ): Promise<ServiceResult<ExtractionResult>>;
}

interface ExtractEntityOptions {
  confidenceThreshold?: number;  // Default: 0.7
  entityTypes?: EntityType[];    // Filter to specific types
  includeMetadata?: boolean;     // Include extraction metadata
  validateResults?: boolean;     // Run validation on extracted entities
}

interface ExtractedEntity {
  type: EntityType;
  name: string;
  confidence: number;
  properties: Record<string, any>;
  source?: string;
  metadata?: Record<string, any>;
}
```

## Embedding Generation

```typescript
interface EmbeddingAPI {
  /**
   * Generate embedding vector for text
   * @param text - Text to embed
   * @param options - Embedding options
   * @returns ServiceResult with embedding vector (number[])
   */
  generateEmbedding(
    text: string,
    options?: EmbeddingOptions
  ): Promise<ServiceResult<number[]>>;

  /**
   * Generate embeddings for multiple texts
   * @param texts - Array of texts to embed
   * @param options - Batch embedding options
   * @returns ServiceResult with array of embedding vectors
   */
  generateEmbeddings(
    texts: string[],
    options?: BatchEmbeddingOptions
  ): Promise<ServiceResult<number[][]>>;

  /**
   * Store embedding for an entity
   * @param entityId - Entity to store embedding for
   * @param embedding - Embedding vector
   * @returns ServiceResult indicating success
   */
  storeEmbedding(
    entityId: string,
    embedding: number[]
  ): Promise<ServiceResult<boolean>>;
}

interface EmbeddingOptions {
  dimensions?: number;  // Default: 384 (all-MiniLM-L6-v2)
  normalize?: boolean;  // Normalize vector
}
```

## Duplicate Detection

```typescript
interface DuplicateDetectionAPI {
  /**
   * Find potential duplicates for an entity
   * @param entityId - Entity to find duplicates for
   * @param options - Detection options
   * @returns ServiceResult with duplicate matches
   */
  findDuplicates(
    entityId: string,
    options?: DuplicateOptions
  ): Promise<ServiceResult<DuplicateMatch[]>>;

  /**
   * Find duplicates by content (without existing entity)
   * @param content - Content to search for duplicates
   * @param entityType - Type of entity to search
   * @returns ServiceResult with duplicate matches
   */
  findDuplicatesByContent(
    content: string,
    entityType: EntityType
  ): Promise<ServiceResult<DuplicateMatch[]>>;

  /**
   * Calculate similarity score between two entities
   * @param entityId1 - First entity
   * @param entityId2 - Second entity
   * @returns ServiceResult with similarity score (0-1)
   */
  calculateSimilarity(
    entityId1: string,
    entityId2: string
  ): Promise<ServiceResult<number>>;
}

interface DuplicateMatch {
  entityId: string;
  score: number;
  matchedFields: string[];
  confidence: number;
}

interface DuplicateOptions {
  threshold?: number;     // Similarity threshold (default: 0.85)
  limit?: number;         // Max results (default: 10)
  includeArchived?: boolean;
}
```

## Entity Enrichment

```typescript
interface EnrichmentAPI {
  /**
   * Enrich entity with additional data
   * @param entityId - Entity to enrich
   * @param sources - Data sources to use
   * @returns ServiceResult with enriched entity
   */
  enrichEntity(
    entityId: string,
    sources?: EnrichmentSource[]
  ): Promise<ServiceResult<Entity>>;

  /**
   * Get enrichment suggestions for an entity
   * @param entityId - Entity to get suggestions for
   * @returns ServiceResult with enrichment suggestions
   */
  getEnrichmentSuggestions(
    entityId: string
  ): Promise<ServiceResult<EnrichmentSuggestion[]>>;
}
```

## Backward Compatibility Requirements

1. **Method signatures**: ALL method signatures above MUST remain unchanged
2. **Return types**: ServiceResult<T> pattern MUST be preserved
3. **Error codes**: Existing error codes MUST continue to work
4. **Options**: New options MAY be added but existing ones MUST NOT change
5. **Defaults**: Default values MUST remain the same
