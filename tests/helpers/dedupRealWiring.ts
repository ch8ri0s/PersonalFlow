// SPDX-License-Identifier: EUPL-1.2
/**
 * Dedup / merge test harness on the PRODUCTION composition: a real
 * `CoreServiceRegistry` bootstrap over a temp database file, so every
 * migration in `src/database/migrations/` runs (triggers, unique indexes,
 * satellite tables) and the services are wired exactly as the app wires
 * them (UnifiedDedupMatcher with same-source + keep-separate resolution,
 * EntityMergeService with snapshots, history, provenance and re-keying).
 *
 * The older dedup suites build a hand-written schema and wire services by
 * hand; a behaviour that only breaks on the real schema or the real wiring
 * is invisible to them. Use this harness for end-to-end lifecycle checks.
 *
 * Callers must `vi.unmock('better-sqlite3')`, `vi.unmock('fs')` and
 * `vi.unmock('node:fs')` before importing this module.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect } from 'vitest';
import { CoreServiceRegistry } from '../../src/core/composition/CoreServiceRegistry';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../src/services/kg/graphChange/GraphChangePort';
import type { SharedServices } from '../../src/core/composition/types';
import type { Entity } from '../../src/types/kg';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';
import type { SourceConnector } from '../../src/types/merge-source';
import { AggregationRuleRepository } from '../../src/repositories/AggregationRuleRepository';
import { ContactSourceRecordRepository } from '../../src/repositories/ContactSourceRecordRepository';
import { DuplicateGroupRepository } from '../../src/repositories/DuplicateGroupRepository';
import { AggregateRecomputeService } from '../../src/services/kg/workflows/deduplication/AggregateRecomputeService';
import { AggregationRuleService } from '../../src/services/kg/workflows/deduplication/AggregationRuleService';
import { UnifiedDedupMatcher } from '../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { createStoredStateBlockingKeyService } from '../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { HistoricalDedupSweep } from '../../src/services/kg/workflows/deduplication/HistoricalDedupSweep';

type Props = Record<string, unknown>;

export interface DedupWiring {
  shared: SharedServices;
  port: RecordingGraphChangePort;
  /** Raw better-sqlite3-style access for read-only assertions. */
  raw: {
    prepare: (sql: string) => {
      get: (...args: unknown[]) => unknown;
      all: (...args: unknown[]) => unknown[];
    };
  };
  contact(props: Props): Promise<Entity>;
  props(id: string): Promise<Props>;
  isCurrent(id: string): boolean;
  /** Run review-queue detection; returns the pending groups' member id sets. */
  detect(): Promise<string[][]>;
  /** Record a live source record (one connector) for a contact. */
  addSourceRecord(entityId: string, connector: SourceConnector): void;
  /**
   * The historical sweep, built with the same deps as
   * `initializeWorkflowServices` (the registry does not build one).
   */
  sweep(): HistoricalDedupSweep;
  shutdown(): Promise<void>;
}

const ENV_KEYS = ['DATABASE_ENCRYPTION', 'PERSONALFLOW_NOTES_DIR'] as const;

export async function createDedupWiring(): Promise<DedupWiring> {
  const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-dedup-wiring-'));
  process.env.DATABASE_ENCRYPTION = 'false';
  process.env.PERSONALFLOW_NOTES_DIR = path.join(tmpDir, 'notes');

  const registry = new CoreServiceRegistry();
  const port = createRecordingGraphChangePort();
  const shared = await registry.bootstrap({
    dbPath: path.join(tmpDir, 'database.db'),
    graphChangePort: port,
  });
  const entities = shared.kgCore.entityService;
  const raw = shared.infrastructure.db as unknown as DedupWiring['raw'];
  const dbAccess = shared.infrastructure.db as unknown as IDatabaseAccess;

  const wiring: DedupWiring = {
    shared,
    port,
    raw,
    async contact(props) {
      const name = [props.first_name, props.last_name]
        .filter(Boolean)
        .join(' ');
      const result = await entities.createEntity({
        type: 'Contact',
        name,
        data: props,
      } as never);
      expect(result.success, result.error).toBe(true);
      return result.data as Entity;
    },
    async props(id) {
      const result = await entities.getEntity(id);
      return ((result.data as Entity | null)?.properties ?? {}) as Props;
    },
    isCurrent(id) {
      const row = raw
        .prepare('SELECT is_current FROM entities WHERE id = ?')
        .get(id) as { is_current: number } | undefined;
      return row?.is_current === 1;
    },
    async detect() {
      const review = shared.workflows.duplicateReviewService;
      const result = await review.detectDuplicates({
        entity_type: 'Contact',
        create_groups: true,
      });
      expect(result.success, result.error).toBe(true);
      const groups = raw
        .prepare(
          `SELECT g.id, group_concat(m.entity_id) AS ids
             FROM duplicate_groups g
             JOIN duplicate_group_members m ON m.duplicate_group_id = g.id
            WHERE g.status = 'pending'
            GROUP BY g.id`
        )
        .all() as Array<{ ids: string }>;
      return groups
        .map((g) => g.ids.split(',').sort())
        .sort((a, b) => a.join().localeCompare(b.join()));
    },
    addSourceRecord(entityId, connector) {
      new ContactSourceRecordRepository(dbAccess).upsert(
        {
          entityId,
          connector,
          source: connector,
          remoteId: `${connector}-${entityId}`,
          payload: {},
          provenance: {},
          observedAt: Date.now(),
        },
        connector
      );
    },
    sweep() {
      const sourceRecordRepo = new ContactSourceRecordRepository(dbAccess);
      const ruleRepo = new AggregationRuleRepository(dbAccess);
      const matcher = new UnifiedDedupMatcher({
        sourceRecordRepo,
        aggregationRuleService: new AggregationRuleService({
          ruleRepo,
          recomputeService: new AggregateRecomputeService({
            ruleRepo,
            sourceRecordRepo,
          }),
        }),
      });
      return new HistoricalDedupSweep({
        db: dbAccess,
        matcher,
        blockingKeyService: createStoredStateBlockingKeyService(
          dbAccess,
          sourceRecordRepo
        ),
        duplicateGroupRepo: new DuplicateGroupRepository(dbAccess),
        entityMergeService: shared.workflows.entityMergeService,
        sourceRecordRepo,
      });
    },
    async shutdown() {
      await registry.shutdown();
      fs.rmSync(tmpDir, { recursive: true, force: true });
      for (const key of ENV_KEYS) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
    },
  };
  return wiring;
}

/** The single pending group's id (fails the test when there is not exactly one). */
export function onlyPendingGroupId(wiring: DedupWiring): string {
  const rows = wiring.raw
    .prepare(`SELECT id FROM duplicate_groups WHERE status = 'pending'`)
    .all() as Array<{ id: string }>;
  expect(rows).toHaveLength(1);
  return rows[0].id;
}

export const sortedIds = (...ids: string[]): string[] => [...ids].sort();
