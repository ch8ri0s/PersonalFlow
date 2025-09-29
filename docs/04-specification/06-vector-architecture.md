# Vector Embedding Architecture for PersonalFlow CRM

## Executive Summary

This document defines the vector embedding implementation for PersonalFlow CRM's Knowledge Graph architecture. PersonalFlow uses **SQLite as its single database** with vector embeddings stored as BLOBs directly in the entities table. This provides semantic search, entity similarity detection, and intelligent deduplication while maintaining simplicity, privacy, and a local-first approach.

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
        VS1[SQLite Embedding BLOB]
        VS2[In-Memory Cache]
        VS3[Embedding Metadata]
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
      textParts.push(`name:${contact.properties.last_name}`);
    }

    // Professional context
    if (contact.properties.title) {
      textParts.push(`title:${contact.properties.title}`);
    }
    if (contact.properties.bio) {
      textParts.push(`bio:${contact.properties.bio}`);
    }

    // Skills and expertise
    if (contact.properties.skills) {
      textParts.push(`skills:${contact.properties.skills.join(' ')}`);
    }

    // Generate embedding using local model
    const text = textParts.join(' ');
    return await this.embeddingModel.encode(text);
  }
}
```

### 1.3 Company Entity Embeddings

```typescript
class CompanyEmbeddingStrategy {
  async generateCompanyEmbedding(company: Entity): Promise<Float32Array> {
    const textParts = [];

    // Company name and description
    textParts.push(`company:${company.name}`);
    if (company.properties.description) {
      textParts.push(`description:${company.properties.description}`);
    }

    // Industry and specialties
    if (company.properties.industry) {
      textParts.push(`industry:${company.properties.industry}`);
    }
    if (company.properties.specialties) {
      textParts.push(`specialties:${company.properties.specialties.join(' ')}`);
    }

    const text = textParts.join(' ');
    return await this.embeddingModel.encode(text);
  }
}
```

## 2. Storage Architecture

### 2.1 SQLite BLOB Storage

Embeddings are stored directly in the SQLite database as BLOBs:

```typescript
class EmbeddingStorageService {
  async storeEmbedding(
    entityId: string,
    embedding: Float32Array,
    metadata?: EmbeddingMetadata
  ): Promise<void> {
    // Convert Float32Array to BLOB
    const buffer = Buffer.from(embedding.buffer);

    // Store in SQLite entities table
    await this.db.run(`
      UPDATE entities
      SET
        embedding = ?,
        embedding_model = ?,
        embedding_dimension = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `, [
      buffer,
      metadata?.model || 'all-MiniLM-L6-v2',
      metadata?.dimension || 384,
      entityId
    ]);

    // Update in-memory cache
    this.embeddingCache.set(entityId, embedding);
  }

  async retrieveEmbedding(entityId: string): Promise<Float32Array | null> {
    // Check cache first
    if (this.embeddingCache.has(entityId)) {
      return this.embeddingCache.get(entityId);
    }

    // Retrieve from SQLite
    const result = await this.db.get(`
      SELECT embedding
      FROM entities
      WHERE id = ? AND embedding IS NOT NULL
    `, entityId);

    if (result?.embedding) {
      const embedding = new Float32Array(result.embedding.buffer);
      this.embeddingCache.set(entityId, embedding);
      return embedding;
    }

    return null;
  }
}
```

### 2.2 In-Memory Cache

For performance optimization, frequently accessed embeddings are cached:

```typescript
class EmbeddingCache {
  private cache: Map<string, Float32Array> = new Map();
  private maxSize: number = 10000; // Cache up to 10k embeddings
  private lru: string[] = [];

  set(entityId: string, embedding: Float32Array): void {
    // Remove from LRU if exists
    const index = this.lru.indexOf(entityId);
    if (index > -1) {
      this.lru.splice(index, 1);
    }

    // Add to end (most recently used)
    this.lru.push(entityId);
    this.cache.set(entityId, embedding);

    // Evict oldest if cache is full
    if (this.lru.length > this.maxSize) {
      const oldest = this.lru.shift();
      if (oldest) {
        this.cache.delete(oldest);
      }
    }
  }

  get(entityId: string): Float32Array | undefined {
    const embedding = this.cache.get(entityId);
    if (embedding) {
      // Update LRU
      const index = this.lru.indexOf(entityId);
      if (index > -1) {
        this.lru.splice(index, 1);
        this.lru.push(entityId);
      }
    }
    return embedding;
  }
}
```

## 3. Similarity Search Implementation

### 3.1 Cosine Similarity Computation

```typescript
class SimilaritySearchService {
  // Compute cosine similarity between two embeddings
  cosineSimilarity(a: Float32Array, b: Float32Array): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }

  // Find similar entities using brute force search
  async findSimilarEntities(
    queryEmbedding: Float32Array,
    entityType?: EntityType,
    limit: number = 10,
    threshold: number = 0.7
  ): Promise<SimilarityResult[]> {
    // Get all entities with embeddings
    const entities = await this.db.all(`
      SELECT id, name, type, embedding
      FROM entities
      WHERE embedding IS NOT NULL
        ${entityType ? 'AND type = ?' : ''}
        AND deleted_at IS NULL
    `, entityType ? [entityType] : []);

    // Compute similarities
    const results: SimilarityResult[] = [];

    for (const entity of entities) {
      const embedding = new Float32Array(entity.embedding.buffer);
      const similarity = this.cosineSimilarity(queryEmbedding, embedding);

      if (similarity >= threshold) {
        results.push({
          entityId: entity.id,
          name: entity.name,
          type: entity.type,
          similarity
        });
      }
    }

    // Sort by similarity and return top N
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, limit);
  }
}
```

### 3.2 Semantic Search

```typescript
class SemanticSearchService {
  async search(
    query: string,
    options: SearchOptions = {}
  ): Promise<SearchResult[]> {
    // Generate embedding for search query
    const queryEmbedding = await this.embeddingModel.encode(query);

    // Find similar entities
    const similar = await this.similaritySearch.findSimilarEntities(
      queryEmbedding,
      options.entityType,
      options.limit || 20,
      options.threshold || 0.5
    );

    // Enhance results with entity data
    const results = await Promise.all(
      similar.map(async (item) => {
        const entity = await this.entityService.getEntity(item.entityId);
        return {
          ...entity,
          score: item.similarity
        };
      })
    );

    return results;
  }
}
```

## 4. Deduplication System

### 4.1 Duplicate Detection

```typescript
class DuplicateDetectionService {
  async findDuplicates(
    entity: Entity,
    threshold: number = 0.85
  ): Promise<DuplicateGroup[]> {
    // Generate embedding for entity
    const embedding = await this.generateEmbedding(entity);

    // Find highly similar entities
    const similar = await this.similaritySearch.findSimilarEntities(
      embedding,
      entity.type,
      50, // Check top 50
      threshold
    );

    // Group by similarity bands
    const groups: DuplicateGroup[] = [];

    // Exact matches (>0.95)
    const exact = similar.filter(s => s.similarity > 0.95);
    if (exact.length > 0) {
      groups.push({
        confidence: 'exact',
        entities: exact,
        suggestedAction: 'merge'
      });
    }

    // Likely duplicates (0.85-0.95)
    const likely = similar.filter(s => s.similarity > 0.85 && s.similarity <= 0.95);
    if (likely.length > 0) {
      groups.push({
        confidence: 'likely',
        entities: likely,
        suggestedAction: 'review'
      });
    }

    return groups;
  }
}
```

### 4.2 Batch Deduplication

```typescript
class BatchDeduplicationService {
  async deduplicateAllContacts(): Promise<DeduplicationReport> {
    const contacts = await this.entityService.searchEntities({
      type: 'Contact',
      hasEmbedding: true
    });

    const duplicateGroups: Map<string, Set<string>> = new Map();
    const processed = new Set<string>();

    for (const contact of contacts) {
      if (processed.has(contact.id)) continue;

      const duplicates = await this.findDuplicates(contact);

      if (duplicates.length > 0) {
        const groupId = contact.id;
        const group = new Set([contact.id]);

        for (const dup of duplicates) {
          group.add(dup.entityId);
          processed.add(dup.entityId);
        }

        duplicateGroups.set(groupId, group);
      }

      processed.add(contact.id);
    }

    return {
      totalContacts: contacts.length,
      duplicateGroups: Array.from(duplicateGroups.values()),
      deduplicationRate: duplicateGroups.size / contacts.length
    };
  }
}
```

## 5. Model Configuration

### 5.1 Embedding Model Setup

```typescript
interface EmbeddingModelConfig {
  model: 'all-MiniLM-L6-v2';  // 384-dimensional embeddings
  dimension: 384;
  maxTokens: 256;
  device: 'cpu' | 'gpu';
}

class EmbeddingModelService {
  private model: TransformersEmbedding;

  async initialize(config: EmbeddingModelConfig): Promise<void> {
    // Load model using Transformers.js
    this.model = await pipeline(
      'feature-extraction',
      `Xenova/${config.model}`,
      { device: config.device }
    );
  }

  async encode(text: string): Promise<Float32Array> {
    // Tokenize and encode
    const output = await this.model(text, {
      pooling: 'mean',
      normalize: true
    });

    return new Float32Array(output.data);
  }

  async encodeBatch(texts: string[]): Promise<Float32Array[]> {
    // Batch encoding for efficiency
    const outputs = await this.model(texts, {
      pooling: 'mean',
      normalize: true
    });

    return outputs.map(o => new Float32Array(o.data));
  }
}
```

## 6. Performance Optimization

### 6.1 Indexing Strategy

```sql
-- Optimize embedding queries
CREATE INDEX idx_entities_embedding_not_null
ON entities(id, type)
WHERE embedding IS NOT NULL AND deleted_at IS NULL;

-- Metadata index for filtering
CREATE INDEX idx_entities_embedding_model
ON entities(embedding_model, embedding_dimension)
WHERE embedding IS NOT NULL;
```

### 6.2 Batch Processing

```typescript
class BatchEmbeddingProcessor {
  async processEntitiesInBatches(
    entityIds: string[],
    batchSize: number = 100
  ): Promise<void> {
    for (let i = 0; i < entityIds.length; i += batchSize) {
      const batch = entityIds.slice(i, i + batchSize);

      // Load entities
      const entities = await this.entityService.getEntitiesBatch(batch);

      // Generate embeddings in parallel
      const embeddings = await Promise.all(
        entities.map(e => this.generateEmbedding(e))
      );

      // Store in transaction
      await this.db.transaction(async (tx) => {
        for (let j = 0; j < entities.length; j++) {
          await this.storeEmbedding(entities[j].id, embeddings[j], tx);
        }
      });
    }
  }
}
```

## 7. Migration from External Vector DBs

For projects migrating from external vector databases:

```typescript
class VectorMigrationService {
  async migrateToSQLiteBLOB(
    sourceVectorDB: any,
    targetDB: Database
  ): Promise<MigrationResult> {
    const vectors = await sourceVectorDB.getAllVectors();

    let migrated = 0;
    const errors = [];

    for (const vector of vectors) {
      try {
        // Convert to Float32Array if needed
        const embedding = new Float32Array(vector.values);

        // Store in SQLite
        await targetDB.run(`
          UPDATE entities
          SET
            embedding = ?,
            embedding_model = ?,
            embedding_dimension = ?
          WHERE id = ?
        `, [
          Buffer.from(embedding.buffer),
          vector.metadata?.model || 'all-MiniLM-L6-v2',
          embedding.length,
          vector.id
        ]);

        migrated++;
      } catch (error) {
        errors.push({ id: vector.id, error });
      }
    }

    return { migrated, errors, total: vectors.length };
  }
}
```

## 8. Benefits of SQLite-Only Architecture

### 8.1 Simplicity
- Single database technology
- No external dependencies
- Unified backup and restore
- Single transaction boundary

### 8.2 Performance
- No network latency
- Efficient BLOB storage
- In-process computation
- Cache-friendly access patterns

### 8.3 Privacy & Security
- All data stays local
- No external services
- Encrypted database support
- Complete data control

### 8.4 Deployment
- No vector DB installation
- Single file database
- Easy distribution
- Cross-platform compatibility

## 9. Limitations & Considerations

### 9.1 Scaling Considerations
- Brute force search for similarity (OK for <100k entities)
- Consider approximate methods (LSH) for larger datasets
- Memory usage grows with cache size

### 9.2 Performance Tuning
- Batch embedding generation
- Strategic caching
- Background processing for large imports
- Index optimization for common queries

## 10. Implementation Checklist

- [x] SQLite schema with embedding BLOB column
- [x] TransformersService for embedding generation
- [x] In-memory embedding cache
- [x] Cosine similarity computation
- [x] Semantic search implementation
- [x] Duplicate detection system
- [ ] Batch processing optimization
- [ ] Performance benchmarking
- [ ] Migration utilities from external vector DBs

---

This architecture provides a robust, privacy-focused vector search capability using only SQLite, perfectly aligned with PersonalFlow's local-first philosophy.