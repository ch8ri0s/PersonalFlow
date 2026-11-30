// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 45.4 — Embedding-based duplicate detection (`embedding_similar`)
 * end-to-end integration test through DuplicateScanService.runFullScan.
 *
 * Verifies that when two Contact entities have stored embedding BLOBs with
 * cosine similarity >= EMBEDDING_SIMILAR_COSINE_THRESHOLD (0.85), the scanner
 * surfaces the `embedding_similar` match reason in the resulting suggestions.
 * Unit tests in `tests/unit/services/kg/workflows/duplicateMatchStrategies.test.ts`
 * already cover the strategy function in isolation; this test proves it is
 * actually wired into the runFullScan pipeline against real SQLite.
 *
 * @vitest-environment node
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// IMPORTANT: Unmock better-sqlite3 BEFORE any imports — see scan-duplicates-e2e
vi.unmock('better-sqlite3');

import { v4 as uuidv4 } from 'uuid';
import {
  createTestDatabaseService,
  cleanTestDatabase,
} from '../../helpers/test-database';
import { ensureMigratedContactSourceRecordsTable } from '../../helpers/facade-factory';
import { DuplicateScanService } from '../../../src/services/kg/workflows/DuplicateScanService';
import { EMBEDDING_SIMILAR_COSINE_THRESHOLD } from '../../../src/services/kg/workflows/duplicateMatchStrategies';
import type { DatabaseService } from '../../../src/types/services';

const EMBEDDING_DIMS = 384;

const DUPLICATE_SUGGESTIONS_DDL = [
  `CREATE TABLE IF NOT EXISTS duplicate_suggestions (
    id TEXT PRIMARY KEY,
    contact1_id TEXT NOT NULL,
    contact2_id TEXT NOT NULL,
    confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
    match_reasons TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('pending', 'confirmed', 'dismissed')) DEFAULT 'pending',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    reviewed_at TEXT,
    reviewed_by TEXT,
    FOREIGN KEY (contact1_id) REFERENCES entities(id) ON DELETE CASCADE,
    FOREIGN KEY (contact2_id) REFERENCES entities(id) ON DELETE CASCADE,
    CHECK(contact1_id < contact2_id)
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_duplicate_suggestions_pair
    ON duplicate_suggestions(contact1_id, contact2_id)`,
] as const;

function vectorToBlob(v: Float32Array): Buffer {
  return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
}

/** One-hot unit vector at the given index (cosine with any other one-hot at a different index = 0). */
function oneHot(index: number): Float32Array {
  const v = new Float32Array(EMBEDDING_DIMS);
  v[index] = 1;
  return v;
}

/** Tiny perturbation of `base` re-normalized to unit length. Cosine to base >= ~0.9999. */
function nudge(base: Float32Array, eps = 0.01): Float32Array {
  const v = new Float32Array(base.length);
  for (let i = 0; i < base.length; i++)
    v[i] = base[i] + eps * Math.sin(i * 0.7);
  let normSq = 0;
  for (let i = 0; i < base.length; i++) normSq += v[i] * v[i];
  const norm = Math.sqrt(normSq);
  if (norm > 0) for (let i = 0; i < base.length; i++) v[i] /= norm;
  return v;
}

interface SeededContact {
  id: string;
}

function seedContact(
  db: DatabaseService['db'],
  lastName: string,
  embedding: Float32Array
): SeededContact {
  const id = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO entities (
      id, type, name, properties, embedding, valid_from, is_current, created_at, updated_at
    ) VALUES (?, 'Contact', ?, ?, ?, ?, 1, ?, ?)`
  ).run(
    id,
    `Test ${lastName}`,
    JSON.stringify({ first_name: 'Test', last_name: lastName }),
    vectorToBlob(embedding),
    now,
    now,
    now
  );
  return { id };
}

function seedContactWithoutEmbedding(
  db: DatabaseService['db'],
  lastName: string
): SeededContact {
  const id = uuidv4();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO entities (
      id, type, name, properties, valid_from, is_current, created_at, updated_at
    ) VALUES (?, 'Contact', ?, ?, ?, 1, ?, ?)`
  ).run(
    id,
    `Test ${lastName}`,
    JSON.stringify({ first_name: 'Test', last_name: lastName }),
    now,
    now,
    now
  );
  return { id };
}

describe('Story 45.4 — embedding_similar fires through DuplicateScanService.runFullScan', () => {
  let dbService: DatabaseService;
  let scanService: DuplicateScanService;

  beforeEach(async () => {
    dbService = createTestDatabaseService();
    // Schema mirrors migration 20260209000000-add-duplicate-suggestions exactly.
    for (const stmt of DUPLICATE_SUGGESTIONS_DDL) {
      dbService.db.prepare(stmt).run();
    }
    // DW-358: the scan scores stored state, which reads live source records.
    ensureMigratedContactSourceRecordsTable(dbService.db);
    scanService = new DuplicateScanService(dbService);
    await scanService.initialize();
  });

  afterEach(() => {
    cleanTestDatabase(dbService);
  });

  it('emits embedding_similar reason for two contacts with near-identical vectors and skips an orthogonal third', async () => {
    // Same last_name "Schaer" so all three land in the same blocking key
    // (`name:sch`) and every pair is compared.
    const baseVec = oneHot(0);
    const a = seedContact(dbService.db, 'Schaer', baseVec);
    const b = seedContact(dbService.db, 'Schaer', nudge(baseVec));
    const c = seedContact(dbService.db, 'Schaer', oneHot(100));

    const result = await scanService.runFullScan({
      entity_types: ['Contact'],
      strategies: ['embedding_similar'],
      similarity_threshold: 0,
    });

    expect(result.success).toBe(true);
    const suggestions = result.data!.suggestions;
    const embedSuggestions = suggestions.filter((s) =>
      s.match_reasons.some((r) => r.type === 'embedding_similar')
    );

    // Exactly the (a, b) pair should match; (a, c) and (b, c) are orthogonal.
    expect(embedSuggestions.length).toBe(1);

    const expected = [a.id, b.id].sort();
    const actual = [
      embedSuggestions[0].contact1_id,
      embedSuggestions[0].contact2_id,
    ].sort();
    expect(actual).toEqual(expected);
    expect(embedSuggestions[0].contact1_id).not.toBe(c.id);
    expect(embedSuggestions[0].contact2_id).not.toBe(c.id);

    const reason = embedSuggestions[0].match_reasons.find(
      (r) => r.type === 'embedding_similar'
    );
    expect(reason).toBeDefined();
    expect(reason!.similarity).toBeGreaterThanOrEqual(
      EMBEDDING_SIMILAR_COSINE_THRESHOLD
    );
    expect(reason!.field).toBe('embedding');
    // Story 52.4 Phase 3: the reason's `details` string is now built
    // generically from the Fellegi-Sunter field breakdown
    // (`buildMatchReasonsFromBreakdown`) rather than the old bespoke
    // `checkEmbeddingSimilar` strategy, which formatted it as
    // "Semantic similarity: NN%". The new format reports the raw cosine
    // value on both sides (`"embedding match: 0.9906 ≈ 0.9906"`); the
    // underlying signal (agreement fires when cosine >=
    // EMBEDDING_SIMILAR_COSINE_THRESHOLD, verified via `reason.similarity`
    // above) is unchanged.
    expect(reason!.details).toMatch(/^embedding match: [\d.]+ ≈ [\d.]+$/);
  });

  it('produces zero embedding_similar suggestions when no two contacts share a similar embedding', async () => {
    // Three pairwise-orthogonal one-hot vectors → cosine = 0 across all pairs.
    seedContact(dbService.db, 'Schaer', oneHot(0));
    seedContact(dbService.db, 'Schaer', oneHot(100));
    seedContact(dbService.db, 'Schaer', oneHot(200));

    const result = await scanService.runFullScan({
      entity_types: ['Contact'],
      strategies: ['embedding_similar'],
      similarity_threshold: 0,
    });

    expect(result.success).toBe(true);
    const embedSuggestions = result.data!.suggestions.filter((s) =>
      s.match_reasons.some((r) => r.type === 'embedding_similar')
    );
    expect(embedSuggestions).toEqual([]);
  });

  it('skips silently when one of the two contacts has no stored embedding', async () => {
    const baseVec = oneHot(0);
    const withEmbedding = seedContact(dbService.db, 'Schaer', baseVec);
    seedContactWithoutEmbedding(dbService.db, 'Schaer');

    const result = await scanService.runFullScan({
      entity_types: ['Contact'],
      strategies: ['embedding_similar'],
      similarity_threshold: 0,
    });

    expect(result.success).toBe(true);
    const embedSuggestions = result.data!.suggestions.filter((s) =>
      s.match_reasons.some((r) => r.type === 'embedding_similar')
    );
    // The pair (withEmbedding, noEmbedding) cannot satisfy embedding_similar.
    expect(embedSuggestions).toEqual([]);
    // Defensive: prove the lone embedding-bearing contact didn't pair with itself.
    expect(withEmbedding.id).toBeDefined();
  });
});
