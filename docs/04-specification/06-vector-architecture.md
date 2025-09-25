# Vector Database Architecture for PersonalFlow CRM

## Executive Summary

This document defines the vector database implementation for PersonalFlow CRM's Knowledge Graph architecture. The design provides elegant semantic search, entity similarity detection, and intelligent deduplication while maintaining KG-first principles.

## Architecture Overview

```mermaid
graph TB
    subgraph "Entity Layer"
        E1[Contact Entity]
        E2[Company Entity]
        E3[Any Entity Type]
    end

    subgraph "Embedding Generation"
        EG1[Text Processor]
        EG2[Field Extractor]
        EG3[Embedding Model]
    end

    subgraph "Vector Storage"
        VS1[Vectra Local Index]
        VS2[SQLite Embedding BLOB]
        VS3[Embedding Cache]
    end

    subgraph "Similarity Operations"
        SO1[Semantic Search]
        SO2[Duplicate Detection]
        SO3[Entity Matching]
    end

    E1 --> EG1
    E2 --> EG1
    E3 --> EG1
    EG1 --> EG2
    EG2 --> EG3
    EG3 --> VS1
    EG3 --> VS2
    VS1 --> SO1
    VS1 --> SO2
    VS1 --> SO3
```

## 1. Embedding Strategy

### 1.1 Entity Embedding Generation

```typescript
interface EntityEmbeddingStrategy {
  // Core embedding generation
  generateEmbedding(entity: Entity): Promise<Float32Array>;

  // Composite embeddings for complex entities
  generateCompositeEmbedding(
    entity: Entity,
    relations?: Relation[]
  ): Promise<Float32Array>;

  // Field-specific embeddings
  generateFieldEmbedding(
    entity: Entity,
    field: string
  ): Promise<Float32Array>;
}
```

### 1.2 Contact Entity Embeddings

```typescript
class ContactEmbeddingStrategy {
  // Generate rich contact embedding combining multiple signals
  async generateContactEmbedding(contact: Entity): Promise<Float32Array> {
    const textParts = [];

    // Name components (highest weight)
    if (contact.properties.first_name) {
      textParts.push(`name:${contact.properties.first_name}`);
    }
    if (contact.properties.last_name) {
      textParts.push(`surname:${contact.properties.last_name}`);
    }

    // Professional context
    if (contact.properties.title) {
      textParts.push(`role:${contact.properties.title}`);
    }
    if (contact.properties.company) {
      textParts.push(`company:${contact.properties.company}`);
    }

    // Bio and description
    if (contact.properties.bio) {
      textParts.push(`bio:${contact.properties.bio}`);
    }

    // Location signals
    if (contact.properties.city) {
      textParts.push(`location:${contact.properties.city}`);
    }

    // Skills and expertise
    if (contact.properties.skills) {
      textParts.push(`skills:${contact.properties.skills.join(' ')}`);
    }

    // Generate embedding from composite text
    return this.model.encode(textParts.join(' '));
  }
}
```

### 1.3 Company Entity Embeddings

```typescript
class CompanyEmbeddingStrategy {
  async generateCompanyEmbedding(company: Entity): Promise<Float32Array> {
    const textParts = [];

    // Company name and aliases
    textParts.push(`name:${company.name}`);
    if (company.properties.legal_name) {
      textParts.push(`legal:${company.properties.legal_name}`);
    }

    // Industry and sector
    if (company.properties.industry) {
      textParts.push(`industry:${company.properties.industry}`);
    }
    if (company.properties.sector) {
      textParts.push(`sector:${company.properties.sector}`);
    }

    // Description and mission
    if (company.properties.description) {
      textParts.push(`about:${company.properties.description}`);
    }

    // Products and services
    if (company.properties.products) {
      textParts.push(`products:${company.properties.products.join(' ')}`);
    }

    // Size and type
    if (company.properties.company_size) {
      textParts.push(`size:${company.properties.company_size}`);
    }

    return this.model.encode(textParts.join(' '));
  }
}
```

## 2. Vector Storage Architecture

### 2.1 Dual Storage Strategy

```typescript
class VectorStorageManager {
  private vectraIndex: LocalIndex;  // Fast similarity search
  private sqliteStore: Database;    // Persistent storage
  private cache: LRUCache;          // In-memory cache

  // Store embedding in both systems
  async storeEmbedding(
    entityId: string,
    embedding: Float32Array,
    metadata: any
  ): Promise<void> {
    // 1. Store in SQLite for persistence
    await this.storeInSQLite(entityId, embedding);

    // 2. Index in Vectra for search
    await this.indexInVectra(entityId, embedding, metadata);

    // 3. Cache for fast access
    this.cache.set(entityId, embedding);
  }

  // Retrieve with fallback chain
  async getEmbedding(entityId: string): Promise<Float32Array | null> {
    // Check cache first
    if (this.cache.has(entityId)) {
      return this.cache.get(entityId);
    }

    // Try Vectra index
    const vectraResult = await this.vectraIndex.getItem(entityId);
    if (vectraResult) {
      this.cache.set(entityId, vectraResult.vector);
      return vectraResult.vector;
    }

    // Fallback to SQLite
    return this.loadFromSQLite(entityId);
  }
}
```

### 2.2 Vectra Integration

```typescript
import { LocalIndex } from 'vectra';
import path from 'path';

class VectraVectorStore {
  private index: LocalIndex;

  async initialize(dataPath: string): Promise<void> {
    this.index = new LocalIndex(path.join(dataPath, 'vectors'));

    if (!await this.index.isIndexCreated()) {
      await this.index.createIndex({
        version: 1,
        deleteIfExists: false,
        metadata: {
          type: 'PersonalFlowKG',
          dimensions: 384,
          model: 'all-MiniLM-L6-v2'
        }
      });
    }
  }

  async indexEntity(entity: Entity, embedding: Float32Array): Promise<void> {
    await this.index.insertItem({
      id: entity.id,
      vector: embedding,
      metadata: {
        type: entity.type,
        name: entity.name,
        created: entity.created_at,
        confidence: entity.confidence,
        // Store searchable fields
        ...this.extractSearchableFields(entity)
      }
    });
  }

  async findSimilar(
    embedding: Float32Array,
    options: SimilaritySearchOptions
  ): Promise<VectorSearchResult[]> {
    const results = await this.index.queryItems(embedding, options.limit || 10);

    return results
      .filter(r => r.score >= (options.threshold || 0.7))
      .map(r => ({
        entityId: r.item.id,
        similarity: r.score,
        metadata: r.item.metadata
      }));
  }
}
```

### 2.3 SQLite Embedding Storage

```typescript
class SQLiteEmbeddingStore {
  // Store as BLOB with compression
  async storeEmbedding(
    entityId: string,
    embedding: Float32Array
  ): Promise<void> {
    // Convert to Buffer for efficient storage
    const buffer = Buffer.from(embedding.buffer);

    // Optional: Compress for large embeddings
    const compressed = this.shouldCompress(embedding)
      ? await this.compress(buffer)
      : buffer;

    await this.db.prepare(`
      UPDATE entities
      SET embedding = ?,
          embedding_model = ?,
          embedding_version = ?,
          embedding_generated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(compressed, 'all-MiniLM-L6-v2', '1.0', entityId);
  }

  // Retrieve and decompress
  async loadEmbedding(entityId: string): Promise<Float32Array | null> {
    const row = await this.db.prepare(`
      SELECT embedding, embedding_model
      FROM entities
      WHERE id = ?
    `).get(entityId);

    if (!row?.embedding) return null;

    const buffer = this.isCompressed(row.embedding)
      ? await this.decompress(row.embedding)
      : row.embedding;

    return new Float32Array(buffer.buffer);
  }
}
```

## 3. Enhanced SearchService Integration

### 3.1 Semantic Search Implementation

```typescript
class EnhancedSearchService extends SearchService {
  private vectorStore: VectraVectorStore;
  private embeddingGenerator: EmbeddingGenerator;

  async semanticSearch(
    query: string,
    options: SemanticSearchOptions
  ): Promise<ServiceResult<SearchResult[]>> {
    // Generate query embedding
    const queryEmbedding = await this.embeddingGenerator.generateQueryEmbedding(query);

    // Search in vector store
    const vectorResults = await this.vectorStore.findSimilar(queryEmbedding, {
      limit: options.limit || 50,
      threshold: options.similarity_threshold || 0.7,
      filter: {
        type: options.entity_types
      }
    });

    // Enrich with entity data
    const results: SearchResult[] = [];
    for (const vResult of vectorResults) {
      const entity = await this.entityService.getEntity(vResult.entityId);
      if (entity.data) {
        results.push({
          entity: entity.data,
          similarity: vResult.similarity,
          score: vResult.similarity * 100,
          highlights: this.extractHighlights(query, entity.data)
        });
      }
    }

    // Combine with keyword search for hybrid approach
    if (options.hybrid_search) {
      const keywordResults = await this.keywordSearch(query, options);
      return this.mergeResults(results, keywordResults.data || []);
    }

    return { success: true, data: results };
  }
}
```

### 3.2 Vector-Based Deduplication

```typescript
class VectorDeduplicationService {
  async findDuplicatesUsingVectors(
    entity: Entity,
    threshold: number = 0.85
  ): Promise<DuplicateGroup[]> {
    // Generate embedding for the entity
    const embedding = await this.generateEntityEmbedding(entity);

    // Find similar entities
    const similar = await this.vectorStore.findSimilar(embedding, {
      limit: 20,
      threshold: threshold,
      filter: {
        type: entity.type,
        id: { $ne: entity.id }  // Exclude self
      }
    });

    // Group by similarity bands
    const groups = this.groupBySimilarity(similar, [
      { min: 0.95, label: 'exact_match' },
      { min: 0.90, label: 'very_likely' },
      { min: 0.85, label: 'likely' },
      { min: 0.80, label: 'possible' }
    ]);

    // Validate with additional signals
    return this.validateDuplicates(entity, groups);
  }

  private async validateDuplicates(
    entity: Entity,
    groups: SimilarityGroup[]
  ): Promise<DuplicateGroup[]> {
    const validated: DuplicateGroup[] = [];

    for (const group of groups) {
      // Additional validation based on entity type
      if (entity.type === 'Contact') {
        const hasMatchingEmail = await this.checkEmailMatch(entity, group.entities);
        const hasMatchingPhone = await this.checkPhoneMatch(entity, group.entities);
        const nameSimiliarity = this.checkNameSimilarity(entity, group.entities);

        // Boost confidence for multiple signals
        const confidence = this.calculateConfidence([
          { signal: 'vector_similarity', value: group.similarity, weight: 0.4 },
          { signal: 'email_match', value: hasMatchingEmail ? 1 : 0, weight: 0.3 },
          { signal: 'phone_match', value: hasMatchingPhone ? 1 : 0, weight: 0.2 },
          { signal: 'name_similarity', value: nameSimiliarity, weight: 0.1 }
        ]);

        if (confidence >= 0.8) {
          validated.push({
            primary_entity: entity,
            duplicates: group.entities,
            confidence: confidence,
            merge_strategy: this.determineMergeStrategy(entity, group.entities)
          });
        }
      }
    }

    return validated;
  }
}
```

## 4. IntelligenceService Enhancement

### 4.1 Proper Embedding Models

```typescript
class EnhancedIntelligenceService extends IntelligenceService {
  private embeddingModel: TransformersEmbedding;

  async initialize(): Promise<void> {
    // Use Transformers.js for local embeddings
    this.embeddingModel = await pipeline(
      'feature-extraction',
      'Xenova/all-MiniLM-L6-v2'
    );
  }

  async generateEmbedding(text: string): Promise<Float32Array> {
    // Generate using local model
    const output = await this.embeddingModel(text, {
      pooling: 'mean',
      normalize: true
    });

    return new Float32Array(output.data);
  }

  async generateBatchEmbeddings(texts: string[]): Promise<Float32Array[]> {
    // Batch processing for efficiency
    const outputs = await this.embeddingModel(texts, {
      pooling: 'mean',
      normalize: true,
      batch_size: 32
    });

    return outputs.map(o => new Float32Array(o.data));
  }
}
```

### 4.2 Intelligent Entity Clustering

```typescript
class EntityClusteringService {
  async clusterEntities(
    entityType: EntityType,
    options: ClusteringOptions
  ): Promise<EntityCluster[]> {
    // Get all entities of type
    const entities = await this.entityService.getEntitiesByType(entityType);

    // Generate embeddings
    const embeddings = await this.generateBatchEmbeddings(
      entities.map(e => this.entityToText(e))
    );

    // Perform clustering (using HDBSCAN-like approach)
    const clusters = this.performClustering(embeddings, {
      min_cluster_size: options.min_cluster_size || 5,
      min_samples: options.min_samples || 3,
      metric: 'cosine'
    });

    // Label clusters with common themes
    return this.labelClusters(clusters, entities);
  }

  private labelClusters(
    clusters: number[],
    entities: Entity[]
  ): EntityCluster[] {
    const clusterMap = new Map<number, Entity[]>();

    // Group entities by cluster
    clusters.forEach((clusterId, idx) => {
      if (!clusterMap.has(clusterId)) {
        clusterMap.set(clusterId, []);
      }
      clusterMap.get(clusterId)!.push(entities[idx]);
    });

    // Generate labels for each cluster
    const labeledClusters: EntityCluster[] = [];
    for (const [clusterId, clusterEntities] of clusterMap) {
      const label = this.extractClusterLabel(clusterEntities);
      const centroid = this.calculateCentroid(clusterEntities);

      labeledClusters.push({
        id: clusterId,
        label: label,
        entities: clusterEntities,
        centroid: centroid,
        size: clusterEntities.length,
        coherence: this.calculateCoherence(clusterEntities)
      });
    }

    return labeledClusters;
  }
}
```

## 5. Performance Optimizations

### 5.1 Embedding Cache Strategy

```typescript
class EmbeddingCache {
  private memoryCache: LRUCache<string, Float32Array>;
  private diskCache: DiskCache;

  constructor(options: CacheOptions) {
    this.memoryCache = new LRUCache({
      max: options.maxMemoryItems || 1000,
      ttl: options.ttl || 1000 * 60 * 60, // 1 hour
      sizeCalculation: (embedding) => embedding.length * 4 // Float32
    });

    this.diskCache = new DiskCache({
      path: options.diskPath,
      maxSize: options.maxDiskSize || 100 * 1024 * 1024 // 100MB
    });
  }

  async get(key: string): Promise<Float32Array | null> {
    // L1: Memory cache
    if (this.memoryCache.has(key)) {
      return this.memoryCache.get(key)!;
    }

    // L2: Disk cache
    const diskResult = await this.diskCache.get(key);
    if (diskResult) {
      this.memoryCache.set(key, diskResult);
      return diskResult;
    }

    return null;
  }

  async set(key: string, embedding: Float32Array): Promise<void> {
    this.memoryCache.set(key, embedding);
    await this.diskCache.set(key, embedding);
  }
}
```

### 5.2 Batch Processing

```typescript
class BatchEmbeddingProcessor {
  private queue: EmbeddingTask[] = [];
  private processing = false;

  async processEntity(entity: Entity): Promise<void> {
    this.queue.push({
      entity,
      priority: this.calculatePriority(entity)
    });

    if (!this.processing) {
      this.startProcessing();
    }
  }

  private async startProcessing(): Promise<void> {
    this.processing = true;

    while (this.queue.length > 0) {
      // Sort by priority
      this.queue.sort((a, b) => b.priority - a.priority);

      // Process in batches
      const batch = this.queue.splice(0, 32);
      const texts = batch.map(task => this.entityToText(task.entity));

      // Generate embeddings in batch
      const embeddings = await this.embeddingModel.batchEncode(texts);

      // Store results
      await Promise.all(batch.map(async (task, idx) => {
        await this.vectorStore.storeEmbedding(
          task.entity.id,
          embeddings[idx],
          task.entity
        );
      }));
    }

    this.processing = false;
  }
}
```

## 6. Migration Strategy

### 6.1 Database Migration

```sql
-- Add vector-specific columns to entities table
ALTER TABLE entities ADD COLUMN embedding_model TEXT;
ALTER TABLE entities ADD COLUMN embedding_version TEXT;
ALTER TABLE entities ADD COLUMN embedding_generated_at DATETIME;
ALTER TABLE entities ADD COLUMN embedding_dimensions INTEGER;

-- Create vector metadata table
CREATE TABLE vector_metadata (
  id TEXT PRIMARY KEY,
  model_name TEXT NOT NULL,
  model_version TEXT NOT NULL,
  dimensions INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  config JSON
);

-- Create vector index table for fast lookups
CREATE TABLE vector_index (
  entity_id TEXT PRIMARY KEY,
  vector_id TEXT NOT NULL,
  similarity_group TEXT,
  cluster_id INTEGER,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

### 6.2 Progressive Enhancement

```typescript
class VectorMigrationService {
  async migrateExistingEntities(): Promise<void> {
    // Get entities without embeddings
    const entities = await this.getEntitiesWithoutEmbeddings();

    // Process in batches to avoid blocking
    const batchSize = 100;
    for (let i = 0; i < entities.length; i += batchSize) {
      const batch = entities.slice(i, i + batchSize);

      // Generate embeddings
      const embeddings = await this.generateBatchEmbeddings(batch);

      // Store in both systems
      await Promise.all(batch.map(async (entity, idx) => {
        await this.storeEmbedding(entity.id, embeddings[idx]);
      }));

      // Progress update
      console.log(`Migrated ${i + batch.length}/${entities.length} entities`);

      // Yield to prevent blocking
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}
```

## 7. Testing Strategy

### 7.1 Similarity Testing

```typescript
describe('Vector Similarity', () => {
  it('should find similar contacts', async () => {
    const contact1 = createTestContact({
      first_name: 'John',
      last_name: 'Smith',
      company: 'Acme Corp',
      title: 'Software Engineer'
    });

    const contact2 = createTestContact({
      first_name: 'John',
      last_name: 'Smith',
      company: 'Acme Corporation',
      title: 'Senior Software Engineer'
    });

    const similarity = await vectorService.calculateSimilarity(
      contact1,
      contact2
    );

    expect(similarity).toBeGreaterThan(0.85);
  });

  it('should distinguish different entities', async () => {
    const contact = createTestContact({ name: 'John Smith' });
    const company = createTestCompany({ name: 'John Smith LLC' });

    const similarity = await vectorService.calculateSimilarity(
      contact,
      company
    );

    expect(similarity).toBeLessThan(0.5);
  });
});
```

### 7.2 Performance Benchmarks

```typescript
describe('Vector Performance', () => {
  it('should handle large-scale similarity search', async () => {
    // Create 10,000 test entities
    const entities = await createTestEntities(10000);

    // Index all entities
    const indexStart = Date.now();
    await vectorService.indexEntities(entities);
    const indexTime = Date.now() - indexStart;

    expect(indexTime).toBeLessThan(30000); // 30 seconds

    // Search performance
    const searchStart = Date.now();
    const results = await vectorService.semanticSearch('software engineer', {
      limit: 100
    });
    const searchTime = Date.now() - searchStart;

    expect(searchTime).toBeLessThan(100); // 100ms
    expect(results.data).toHaveLength(100);
  });
});
```

## Implementation Checklist

- [ ] Install and configure Vectra for local vector storage
- [ ] Implement VectorService with embedding generation
- [ ] Create embedding strategies for each entity type
- [ ] Integrate vector similarity into SearchService
- [ ] Enhance IntelligenceService with proper embeddings
- [ ] Implement vector-based deduplication
- [ ] Add embedding cache layer
- [ ] Create batch processing pipeline
- [ ] Write comprehensive tests
- [ ] Document API changes
- [ ] Performance benchmarking
- [ ] Migration scripts for existing data