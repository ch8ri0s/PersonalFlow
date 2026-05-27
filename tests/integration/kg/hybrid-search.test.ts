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
    generateEmbedding: async (text: string) => {
      const v = new Float32Array(384);
      let h = 0;
      for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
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
});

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
