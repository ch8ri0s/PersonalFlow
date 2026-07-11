import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 — the service now routes ALL persistence through a
// real EntityRepository over an in-memory database (the direct-SQL fallback
// was removed during DB harmonization).
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { EmbeddingService } from '../../../../../src/services/kg/intelligence/EmbeddingService';
import { EntityRepository } from '../../../../../src/repositories/EntityRepository';
import type { DatabaseService } from '../../../../../src/types/services';

describe('EmbeddingService', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: EntityRepository;
  let service: EmbeddingService;
  let mockEntityService: any;

  const seed = (
    id: string,
    type: string,
    status: string | null,
    name = 'Seed'
  ) => {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, embedding_status, is_current, created_at, updated_at)
       VALUES (?, ?, ?, '{}', ?, 1, ?, ?)`
    ).run(
      id,
      type,
      name,
      status,
      new Date().toISOString(),
      new Date().toISOString()
    );
  };

  beforeEach(async () => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        source_metadata TEXT DEFAULT '{}',
        is_encrypted INTEGER DEFAULT 0,
        encryption_key_id TEXT DEFAULT '',
        embedding BLOB,
        embedding_status TEXT,
        embedding_model TEXT,
        embedding_version TEXT,
        embedding_dimensions INTEGER,
        embedding_generated_at DATETIME,
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at DATETIME,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );

      CREATE TABLE embeddings_errors (
        id TEXT PRIMARY KEY,
        entity_id TEXT NOT NULL UNIQUE,
        entity_type TEXT,
        error_message TEXT,
        error_stack TEXT,
        attempt_count INTEGER DEFAULT 1,
        created_at DATETIME,
        last_attempt_at DATETIME
      );

      CREATE INDEX idx_entities_type ON entities(type);
      CREATE INDEX idx_entities_is_current ON entities(is_current);
      CREATE INDEX idx_entities_created_at ON entities(created_at);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      // IDatabaseAccess exposes a top-level prepare() in addition to .db;
      // EntityEmbeddingHelper (updateEmbeddingStatus / trackEmbeddingError)
      // calls db.prepare(...) directly, so the wrapper must forward it.
      prepare: (sql: string) => db.prepare(sql),
      withTransaction: <T>(callback: () => T): T => {
        const transaction = db.transaction(() => callback());
        return transaction();
      },
    } as unknown as DatabaseService;

    repository = new EntityRepository(dbService);

    mockEntityService = {
      getEntity: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'ent-1' } }),
    };

    service = new EmbeddingService(
      dbService as any,
      mockEntityService,
      repository
    );
    await service.initialize();
  });

  afterEach(() => {
    try {
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch {
      // already closed
    }
    vi.clearAllMocks();
  });

  describe('Embedding Generation', () => {
    it('should generate embedding for text (fallback path)', async () => {
      const result = await service.generateEmbedding({
        text: 'John Doe is a software engineer',
        model: 'local',
      });
      expect(result.success).toBe(true);
      expect(result.data instanceof Float32Array).toBe(true);
    });

    it('should handle different dimension sizes', async () => {
      const r384 = await service.generateEmbedding({
        text: 't',
        dimensions: 384,
      });
      const r768 = await service.generateEmbedding({
        text: 't',
        dimensions: 768,
      });
      expect(r384.success).toBe(true);
      expect(r768.success).toBe(true);
    });
  });

  describe('Embedding Storage', () => {
    it('should store embedding for entity and persist metadata columns', async () => {
      seed('entity-123', 'Contact', null);
      const embedding = new Float32Array(8);

      const result = await service.storeEmbedding('entity-123', embedding);
      expect(result.success).toBe(true);

      const row = db
        .prepare(
          'SELECT embedding, embedding_model, embedding_version, embedding_dimensions, embedding_status FROM entities WHERE id = ?'
        )
        .get('entity-123') as any;

      // BLOB now persisted (was the repo-branch behaviour) ...
      expect(row.embedding).toBeInstanceOf(Buffer);
      // ... plus the metadata columns the repo-only branch used to skip.
      expect(row.embedding_model).toBe('local');
      expect(row.embedding_version).toBe('1.0');
      expect(row.embedding_dimensions).toBe(8);
      expect(row.embedding_status).toBe('ready');
    });

    it('round-trips the 384-dim vector values through the BLOB intact', async () => {
      seed('rt-1', 'Contact', null);
      // Distinct positive and negative float32 values so a byte-offset,
      // endianness, or truncation bug corrupts at least one component.
      const original = Float32Array.from(
        { length: 384 },
        (_, i) => (i - 192) / 384
      );

      const result = await service.storeEmbedding('rt-1', original);
      expect(result.success).toBe(true);

      const row = db
        .prepare('SELECT embedding FROM entities WHERE id = ?')
        .get('rt-1') as { embedding: Buffer };

      const decoded = new Float32Array(
        row.embedding.buffer,
        row.embedding.byteOffset,
        row.embedding.byteLength / Float32Array.BYTES_PER_ELEMENT
      );

      // The BLOB only checked `instanceof Buffer` before; decode and assert
      // the dimension AND every value survives (all-zeros vectors hide this).
      expect(decoded).toHaveLength(384);
      expect(Array.from(decoded)).toEqual(Array.from(original));
    });

    it('should reflect a stored embedding in coverage withEmbeddings', async () => {
      seed('cov-1', 'Contact', null);
      seed('cov-2', 'Contact', null);

      const before = await service.getEmbeddingCoverage(['Contact']);
      expect(before.data?.withEmbeddings).toBe(0);

      await service.storeEmbedding('cov-1', new Float32Array(4));

      const after = await service.getEmbeddingCoverage(['Contact']);
      expect(after.data?.withEmbeddings).toBe(1);
    });
  });

  describe('updateEmbeddingStatus / findEntitiesNeedingEmbeddings', () => {
    it('finds entities needing embeddings via the repository', async () => {
      seed('need-1', 'Contact', null);
      seed('need-2', 'Contact', 'ready');
      seed('need-3', 'Company', 'failed');

      const result = await service.findEntitiesNeedingEmbeddings({
        entityTypes: ['Contact', 'Company'],
        includeRetries: true,
      });
      expect(result.success).toBe(true);
      const ids = (result.data ?? []).map((e) => e.id);
      expect(ids).toContain('need-1');
      expect(ids).toContain('need-3');
      expect(ids).not.toContain('need-2');
    });
  });

  describe('getEmbeddingCoverage wrapper', () => {
    it('computes coverage percentage from repository counts', async () => {
      seed('p-1', 'Contact', 'ready');
      seed('p-2', 'Contact', 'ready');
      seed('p-3', 'Contact', null);
      seed('p-4', 'Contact', null);

      const result = await service.getEmbeddingCoverage(['Contact']);
      expect(result.success).toBe(true);
      expect(result.data?.total).toBe(4);
      expect(result.data?.withEmbeddings).toBe(2);
      expect(result.data?.coverage).toBe(50);
    });

    it('returns coverage 0 when there are no entities', async () => {
      const result = await service.getEmbeddingCoverage(['NoSuchType']);
      expect(result.success).toBe(true);
      expect(result.data?.total).toBe(0);
      expect(result.data?.coverage).toBe(0);
    });
  });

  describe('recordEmbeddingError (failure path)', () => {
    it('routes a failed queue result through trackEmbeddingError', async () => {
      seed('err-1', 'Contact', null);

      const trackSpy = vi.spyOn(repository, 'trackEmbeddingError');

      // Force the internal queue result to a failure so the result handler
      // drives updateEmbeddingStatus('failed') + recordEmbeddingError.
      // queueEntityEmbedding awaits this.queue.getResult(requestId), not the
      // public service.getResult — spy on the queue instance directly.
      const queue = (service as any).queue;
      vi.spyOn(queue, 'getResult').mockResolvedValue({
        success: false,
        error: 'boom',
      } as any);

      const entity = {
        id: 'err-1',
        type: 'Contact',
        name: 'Has Embeddable Content',
        properties: { description: 'has embeddable content' },
        observations: [],
      } as any;

      const queued = await service.queueEntityEmbedding(entity);
      expect(queued.success).toBe(true);

      // Allow the .then() result handler microtask to run.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(trackSpy).toHaveBeenCalledWith(
        'err-1',
        'Contact',
        expect.objectContaining({ message: 'boom' })
      );

      const row = db
        .prepare('SELECT embedding_status FROM entities WHERE id = ?')
        .get('err-1') as any;
      expect(row.embedding_status).toBe('failed');
    });
  });
});
