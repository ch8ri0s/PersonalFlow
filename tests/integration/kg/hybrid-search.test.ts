// SPDX-License-Identifier: EUPL-1.2
/**
 * Hybrid search integration tests (Task 16 of the hybrid-search-rrf-mmr slice).
 *
 * Uses an in-memory SQLite db with the production-shaped schema PLUS the FTS5
 * virtual table + triggers (auto-created by FullTextSearchService.initialize()
 * which the facade calls during initializeService()).
 *
 * Embedding + vector paths are stubbed inline so the scenario is deterministic
 * across machines and CI — see implementation-spec OQ 4. The MockTransformersService
 * in tests/helpers/mock-ai-services.ts returns a bare Float32Array, but the
 * facade requires the ServiceResult<EmbeddingResult> envelope, so we inline a
 * minimal stub here instead of extending the shared helper.
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type Database from 'better-sqlite3';
import {
  createTestDatabase,
  teardownTestDatabase,
  TestDatabase,
} from '../../helpers/test-database';
import { createSearchServiceFacade } from '../../helpers/facade-factory';
import type { SearchServiceFacade } from '../../../src/services/kg/SearchServiceFacade';
import type { TransformersService } from '../../../src/services/kg/TransformersService';
import type {
  IVectorRepository,
  VectorSearchResult,
} from '../../../src/repositories/interfaces/IVectorRepository';

/**
 * Deterministic 384-dim embedding stub. Same input → same vector across
 * machines, no model download, sub-millisecond.
 */
function makeStubTransformers(): TransformersService {
  return {
    initialize: async () => {},
    isInitialized: () => true,
    // Story 91.3: semanticSearch checks the model is on disk before embedding.
    isEmbeddingModelPresent: () => true,
    generateEmbedding: async (text: string) => {
      const v = new Float32Array(384);
      let h = 0;
      for (const ch of text) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
      for (let i = 0; i < 384; i++) {
        v[i] = ((h >>> (i % 32)) & 1) === 1 ? 1 : -1;
      }
      return {
        success: true,
        data: {
          embedding: v,
          model: 'stub-mini',
          dimensions: 384,
        },
      };
    },
  } as unknown as TransformersService;
}

/**
 * In-memory vector repository. Stores embeddings keyed by entity id and
 * returns nearest neighbours by cosine distance. Sufficient for the hybrid
 * pipeline — we only need it to return *some* ranked candidates so the
 * vector branch contributes a rank to RRF.
 */
function makeStubVectorRepo(): IVectorRepository {
  const store = new Map<string, Float32Array>();

  function cosineDistance(a: Float32Array, b: Float32Array): number {
    let dot = 0;
    let na = 0;
    let nb = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i++) {
      const x = a[i] ?? 0;
      const y = b[i] ?? 0;
      dot += x * y;
      na += x * x;
      nb += y * y;
    }
    const denom = Math.sqrt(na) * Math.sqrt(nb);
    const sim = denom === 0 ? 0 : dot / denom;
    return 1 - sim;
  }

  return {
    searchSimilar: async (embedding, options) => {
      const results: VectorSearchResult[] = [];
      for (const [id, vec] of store) {
        const d = cosineDistance(embedding, vec);
        results.push({ id, distance: d, similarity: 1 - d });
      }
      results.sort((a, b) => a.distance - b.distance);
      return results.slice(0, options?.limit ?? 20);
    },
    findDuplicates: async () => [],
    indexEmbedding: async (id, embedding) => {
      store.set(id, embedding);
    },
    batchIndex: async (items) => {
      for (const it of items) store.set(it.id, it.embedding);
    },
    deleteIndex: async (id) => {
      store.delete(id);
    },
    batchDelete: async (ids) => {
      for (const id of ids) store.delete(id);
    },
    rebuildIndex: async () => {},
    getIndexedCount: async () => store.size,
    isIndexed: async (id) => store.has(id),
    getPerformanceMetrics: () => ({
      totalSearches: 0,
      totalIndexed: store.size,
      averageSearchTimeMs: 0,
      averageIndexTimeMs: 0,
    }),
    resetPerformanceMetrics: () => {},
    healthCheck: async () => true,
    getInfo: () => ({
      implementation: 'stub',
      version: '0.0.0',
      supportsANN: false,
      supportsBinaryQuantization: false,
      supportsMetadataFiltering: false,
    }),
  };
}

describe('Hybrid search — integration', () => {
  let testDb: TestDatabase;
  let db: Database.Database;
  let facade: SearchServiceFacade;
  let vectorRepo: IVectorRepository;
  let transformers: TransformersService;

  beforeEach(async () => {
    testDb = await createTestDatabase({ mode: 'memory' });
    db = testDb.instance;
    transformers = makeStubTransformers();
    vectorRepo = makeStubVectorRepo();
    facade = createSearchServiceFacade(db, transformers, vectorRepo);
    await facade.initialize();
  });

  afterEach(async () => {
    await teardownTestDatabase(testDb);
  });

  describe('Recruiter-at-Stripe scenario', () => {
    it('lifts the recruiter into the top-2 even when neither pure path does', async () => {
      const recruiterId = await seedRecruiterAtStripeFixture(
        db,
        vectorRepo,
        transformers
      );

      const result = await facade.hybridSearch({
        query: 'recruiter Stripe',
        top_k: 5,
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      const topIds = result.data!.slice(0, 2).map((r) => r.entity.id);
      expect(topIds).toContain(recruiterId);
    });
  });

  describe('MMR diversity — 5 John Smiths', () => {
    it('returns at most 2 near-identical John Smiths in top-5', async () => {
      await seedFiveJohnSmiths(db, vectorRepo, transformers);

      const result = await facade.hybridSearch({
        query: 'John Smith',
        top_k: 5,
        mmr_lambda: 0.5, // give diversity weight
      });

      expect(result.success).toBe(true);
      const johnIds = result
        .data!.slice(0, 5)
        .filter((r) => r.entity.id.startsWith('john-smith-'));
      expect(johnIds.length).toBeLessThanOrEqual(2);
    });
  });

  describe('Soft-delete race tolerance', () => {
    it('skips entities soft-deleted between FTS hit and hydration without crashing', async () => {
      // Seed 3 contacts all matching "ghost", with embeddings written to BOTH
      // the entities table (so mmrRerank can read them) AND the stub vector
      // repo (so the vector branch contributes RRF candidates).
      const insertWithEmbedding = db.prepare(
        `INSERT INTO entities (id, type, name, properties, embedding, is_current, valid_from, valid_to, created_at, updated_at)
         VALUES (?, 'Contact', ?, '{}', ?, 1, datetime('now'), NULL, datetime('now'), datetime('now'))`
      );

      for (let i = 0; i < 3; i++) {
        const id = `ghost-${i}`;
        const name = `Ghost ${i}`;
        const emb = await transformers.generateEmbedding(name);
        if (!emb.success || !emb.data) {
          throw new Error(`stub embedding failed for "${name}"`);
        }
        const f32 = emb.data.embedding;
        const buf = Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
        insertWithEmbedding.run(id, name, buf);
        await vectorRepo.indexEmbedding(id, f32);
      }

      // Simulate the race by soft-deleting one BETWEEN FTS index ingestion and
      // our call. better-sqlite3 + the FTS triggers will sync, but the FTS row
      // is read first; the hydration query filters by is_current via
      // EntityRepository.batchGetByIds.
      //
      // Easiest reproduction: mark `ghost-1` is_current=0 AFTER initial insert
      // (but BEFORE the search), then run the search. FTS triggers delete the
      // FTS row too — so this only models the "rebuilt FTS still has stale id"
      // edge case. We assert: search returns success and does not include the
      // deleted id.
      db.prepare(`UPDATE entities SET is_current = 0 WHERE id = ?`).run(
        'ghost-1'
      );

      const result = await facade.hybridSearch({ query: 'ghost' });

      expect(result.success).toBe(true);
      const ids = result.data!.map((r) => r.entity.id);
      expect(ids).not.toContain('ghost-1');
      // No crash, no error.
    });
  });

  describe('Late semantic wiring (Story 91.3)', () => {
    // Production builds the facade in core-services before the embeddings
    // stack exists, then injects it from intelligence-services.
    async function lateWiredFacade(
      deps: TransformersService
    ): Promise<SearchServiceFacade> {
      const late = createSearchServiceFacade(db);
      await late.initialize();
      late.setSemanticDependencies(deps, vectorRepo);
      return late;
    }

    it('answers SEMANTIC_SEARCH_NOT_READY once wired while the model is not on disk', async () => {
      const absent = {
        ...makeStubTransformers(),
        isEmbeddingModelPresent: () => false,
      } as unknown as TransformersService;
      const late = await lateWiredFacade(absent);

      const result = await late.semanticSearch({
        query: 'stripe recruiter',
        use_embeddings: true,
      });

      expect(result.success).toBe(false);
      expect(result.errorCode).toBe('SEMANTIC_SEARCH_NOT_READY');
    });

    it('returns Companies as well as Contacts when several types are asked for', async () => {
      const insert = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, valid_from, valid_to, created_at, updated_at)
         VALUES (?, ?, ?, '{}', 1, datetime('now'), NULL, datetime('now'), datetime('now'))`
      );
      for (const [id, type, name] of [
        ['acme-co', 'Company', 'Acme Robotics'],
        ['ada-c', 'Contact', 'Ada Lovelace'],
      ] as const) {
        insert.run(id, type, name);
        const emb = await transformers.generateEmbedding(name);
        if (!emb.success || !emb.data) throw new Error('stub embedding failed');
        await vectorRepo.indexEmbedding(id, emb.data.embedding);
      }
      const late = await lateWiredFacade(transformers);
      // The stub index ignores entityType, so assert what it is asked for.
      const searchSpy = vi.spyOn(vectorRepo, 'searchSimilar');

      const result = await late.semanticSearch({
        query: 'Acme Robotics',
        entity_types: ['Contact', 'Company'],
        use_embeddings: true,
        similarity_threshold: -1,
      });

      expect(result.success).toBe(true);
      const types = result.data!.map((r) => r.entity.type);
      expect(types).toContain('Company');
      expect(types).toContain('Contact');
      expect(searchSpy.mock.calls[0]?.[1]?.entityType).toBeUndefined();
    });
  });
});

/**
 * Seed 5 near-identical "John Smith" contacts with tiny property variations,
 * plus 5 distinct "Person N Smith" contacts to fill the remaining slots.
 *
 * Critical: each John Smith's embedding is computed from `name` ONLY (not
 * name + properties), so all 5 share an IDENTICAL 384-dim vector. That makes
 * pairwise cosine == 1, and MMR with λ=0.5 maximally penalises duplicates.
 * The "Person N Smith" rows use their distinct names, so they each get a
 * different vector and absorb the freed-up slots.
 *
 * Embeddings are written BOTH to the `entities.embedding` column (so
 * `mmrRerank` can read them via `EntityRepository.batchGetByIds`) AND to the
 * stub vector repo (so `SemanticSearchService.vectorSemanticSearch` returns
 * candidates for the RRF fusion stage).
 */
async function seedFiveJohnSmiths(
  db: Database.Database,
  vectorRepo: IVectorRepository,
  transformers: TransformersService
): Promise<void> {
  const insertWithEmbedding = db.prepare(
    `INSERT INTO entities (id, type, name, properties, embedding, is_current, valid_from, valid_to, created_at, updated_at)
     VALUES (?, 'Contact', ?, ?, ?, 1, datetime('now'), NULL, datetime('now'), datetime('now'))`
  );

  async function embedName(name: string): Promise<Buffer> {
    const emb = await transformers.generateEmbedding(name);
    if (!emb.success || !emb.data) {
      throw new Error(`stub embedding failed for "${name}"`);
    }
    const f32 = emb.data.embedding;
    // Float32Array → Buffer (LE bytes), same shape SQLite stores natively.
    return Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength);
  }

  // 5 near-identical John Smiths — same name → same embedding.
  const johnBuf = await embedName('John Smith');
  const cities = ['NYC', 'SF', 'LA', 'Boston', 'Austin'];
  for (let i = 0; i < 5; i++) {
    const id = `john-smith-${i}`;
    insertWithEmbedding.run(
      id,
      'John Smith',
      JSON.stringify({ city: cities[i] }),
      johnBuf
    );
    // Re-use the same vector in the repo so vector search returns them all.
    await vectorRepo.indexEmbedding(
      id,
      new Float32Array(
        johnBuf.buffer,
        johnBuf.byteOffset,
        johnBuf.byteLength / 4
      )
    );
  }

  // 5 distinct "Smith" people — different names → distinct embeddings.
  for (let i = 0; i < 5; i++) {
    const id = `other-${i}`;
    const name = `Person ${i} Smith`;
    const buf = await embedName(name);
    insertWithEmbedding.run(id, name, '{}', buf);
    await vectorRepo.indexEmbedding(
      id,
      new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)
    );
  }
}

/**
 * Seed 40 contact distractors + 9 companies (one Stripe) + 1 recruiter-at-Stripe
 * whose name + properties match both query terms. Also indexes embeddings into
 * the stub vector repo so the vector branch contributes a ranking signal.
 *
 * Returns the recruiter's id. Shared across the three hybrid-search
 * integration scenarios (Tasks 16-18 will all use this fixture).
 */
async function seedRecruiterAtStripeFixture(
  db: Database.Database,
  vectorRepo: IVectorRepository,
  transformers: TransformersService
): Promise<string> {
  const recruiterId = 'recruiter-stripe-001';

  const insert = db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, valid_from, valid_to, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, datetime('now'), NULL, datetime('now'), datetime('now'))`
  );

  // 40 contact distractors: alternate Acme and Globex; none match BOTH terms.
  for (let i = 0; i < 40; i++) {
    const id = `distractor-${i}`;
    insert.run(
      id,
      'Contact',
      `Person ${i}`,
      JSON.stringify({
        company_name: i % 2 === 0 ? 'Acme' : 'Globex',
        job_title: i % 3 === 0 ? 'Engineer' : 'Manager',
      })
    );
  }

  // 9 companies (first is Stripe — matches one term)
  for (let i = 0; i < 9; i++) {
    insert.run(
      `company-${i}`,
      'Company',
      i === 0 ? 'Stripe' : `Company ${i}`,
      '{}'
    );
  }

  // Target recruiter — matches both "recruiter" and "Stripe" via name + props.
  insert.run(
    recruiterId,
    'Contact',
    'Alice Recruiter Stripe',
    JSON.stringify({
      company_name: 'Stripe',
      job_title: 'Senior Recruiter',
    })
  );

  // Index embeddings into the vector repo so semantic search returns
  // candidates. We use the transformers stub to keep vectors deterministic
  // and aligned with the query embedding.
  const allRows = db
    .prepare('SELECT id, name, properties FROM entities')
    .all() as Array<{ id: string; name: string; properties: string }>;

  for (const row of allRows) {
    const text = `${row.name} ${row.properties}`;
    const emb = await transformers.generateEmbedding(text);
    if (emb.success && emb.data) {
      await vectorRepo.indexEmbedding(row.id, emb.data.embedding);
    }
  }

  return recruiterId;
}
