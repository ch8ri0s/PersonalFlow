// SPDX-License-Identifier: EUPL-1.2
/**
 * Epic 40 latency harness (Story 40.1 baseline, Story 40.2 budget gate).
 *
 * Seeds a file-backed WAL database built from the real migration chain with
 * 16,000 entities, then calls `EntityServiceFacade.updateEntity` (the call
 * every production writer makes; it reaches `EntityUpdateService.update`)
 * 1,000 times on randomly sampled contacts, changing one property per call.
 * Prints p50/p95/p99 and asserts p95 stays within the NFR1 budget recorded in
 * docs/05-implementation/40-1-entity-write-inventory/inventory.md.
 *
 * Bare better-sqlite3 (no SQLCipher): encryption overhead is not measured.
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
vi.unmock('fs');

import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigratedDatabase } from '../helpers/migratedDatabase';
import {
  createEntityServiceFacade,
  createTransactionEnabledDatabaseWrapper,
} from '../helpers/facade-factory';
import type { EntityServiceFacade } from '../../src/services/kg/EntityServiceFacade';
import {
  ENTITY_WRITE_BENCH,
  NFR1_P95_BUDGET_MS,
} from './utils/entityWriteBudget';

const COMPANY_SHARE = 0.125; // 2,000 of 16,000

/** Deterministic PRNG (mulberry32) so every run samples the same ids. */
function prng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function percentile(sorted: number[], p: number): number {
  const idx = Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

function seed(db: BetterSqlite3.Database, total: number): string[] {
  const companies = Math.round(total * COMPANY_SHARE);
  const insert = db.prepare(
    `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1.0, 'seed', 1, ?, ?)`
  );
  const contactIds: string[] = [];
  const now = new Date('2026-01-01T00:00:00Z').toISOString();
  db.transaction(() => {
    for (let i = 0; i < companies; i++) {
      insert.run(
        randomUUID(),
        'Company',
        `Company ${i}`,
        JSON.stringify({ name: `Company ${i}`, domain: `company${i}.example` }),
        now,
        now
      );
    }
    for (let i = 0; i < total - companies; i++) {
      const id = randomUUID();
      contactIds.push(id);
      insert.run(
        id,
        'Contact',
        `First${i} Last${i}`,
        JSON.stringify({
          first_name: `First${i}`,
          last_name: `Last${i}`,
          job_title: 'Engineer',
          location: 'Fribourg',
          tags: ['seed'],
        }),
        now,
        now
      );
    }
  })();
  return contactIds;
}

describe('Epic 40 — entity update latency (NFR1)', () => {
  let db: BetterSqlite3.Database;
  let dir: string;
  let facade: EntityServiceFacade;
  let contactIds: string[];

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-entity-write-bench-'));
    db = await createMigratedDatabase(path.join(dir, 'bench.db'));
    contactIds = seed(db, ENTITY_WRITE_BENCH.dbEntityCount);
    facade = createEntityServiceFacade(
      db,
      createTransactionEnabledDatabaseWrapper(db)
    );
  }, 120_000);

  afterAll(() => {
    db?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('measures p50/p95/p99 for 1,000 single-field updates within budget', async () => {
    const random = prng(40_1);
    const pick = () => contactIds[Math.floor(random() * contactIds.length)];

    for (let i = 0; i < ENTITY_WRITE_BENCH.warmup; i++) {
      await facade.updateEntity(pick(), { properties: { job_title: `w${i}` } });
    }

    const durations: number[] = [];
    for (let i = 0; i < ENTITY_WRITE_BENCH.sampleSize; i++) {
      const id = pick();
      const start = performance.now();
      const result = await facade.updateEntity(id, {
        properties: { job_title: `Title ${i}` },
      });
      durations.push(performance.now() - start);
      expect(result.success).toBe(true);
    }
    durations.sort((a, b) => a - b);

    const dbEntityCount = (
      db.prepare('SELECT COUNT(*) AS n FROM entities').get() as { n: number }
    ).n;
    const row = {
      p50_ms: Number(percentile(durations, 0.5).toFixed(3)),
      p95_ms: Number(percentile(durations, 0.95).toFixed(3)),
      p99_ms: Number(percentile(durations, 0.99).toFixed(3)),
      sample_size: durations.length,
      db_entity_count: dbEntityCount,
    };
    // Copy this line into the inventory's baseline table when re-baselining.
    console.log(`[entity-update-latency] ${JSON.stringify(row)}`);

    expect(row.db_entity_count).toBeGreaterThanOrEqual(
      ENTITY_WRITE_BENCH.dbEntityCount
    );
    expect(row.sample_size).toBe(ENTITY_WRITE_BENCH.sampleSize);
    expect(row.p95_ms).toBeLessThanOrEqual(NFR1_P95_BUDGET_MS);

    // Story 40.2: the measured path is the audited one — every call changed
    // job_title on a Contact, so each wrote one field_update observation.
    const fieldUpdates = (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM observations WHERE observation_type = 'field_update'`
        )
        .get() as { n: number }
    ).n;
    expect(fieldUpdates).toBe(
      ENTITY_WRITE_BENCH.warmup + ENTITY_WRITE_BENCH.sampleSize
    );
  }, 120_000);
});
