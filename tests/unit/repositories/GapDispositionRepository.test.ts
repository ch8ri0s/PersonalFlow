// SPDX-License-Identifier: EUPL-1.2
/**
 * GapDispositionRepository (Story 49.4) over real SQLite: the stored
 * dispositions, merge ancestry (transitive, undone merges and malformed rows
 * skipped) and the per-type relation-write evidence (ended and soft-deleted
 * rows included, merge copies excluded, mixed timestamp formats).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  GapDispositionRepository,
  INCOMING_EVIDENCE_KEY,
  LINKEDIN_EVIDENCE_KEY,
  type RelationWriteRow,
} from '../../../src/repositories/GapDispositionRepository';
import { GAP_DISPOSITION_OBSERVATION_TYPE } from '../../../src/repositories/ObservationRepository';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
} from '../../helpers/gapRollupTestDb';

const UNIX_EPOCH_JD = 2440587.5;
const toJd = (isoTime: string) =>
  UNIX_EPOCH_JD + Date.parse(isoTime) / 86_400_000;

describe('GapDispositionRepository', () => {
  let rawDb: Database.Database;
  let repo: GapDispositionRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    repo = new GapDispositionRepository(gapRollupDbAccess(rawDb));
  });

  afterEach(() => rawDb.close());

  function merge(
    id: string,
    sources: string,
    target: string,
    undone = 0,
    mergedAt = '2026-01-01 00:00:00'
  ) {
    rawDb
      .prepare(
        `INSERT INTO merge_history
           (id, source_entity_ids, target_entity_id, is_undone, merged_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(id, sources, target, undone, mergedAt);
  }

  function relation(
    from: string,
    to: string,
    type: string,
    columns: {
      properties?: string;
      created_at?: string | null;
      updated_at?: string | null;
      deleted_at?: string | null;
      source?: string | null;
      is_current?: number;
    } = {}
  ) {
    rawDb
      .prepare(
        `INSERT INTO relations
           (id, from_entity_id, to_entity_id, relation_type, properties,
            is_current, created_at, updated_at, deleted_at, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        `${from}-${to}-${type}-${Math.random()}`,
        from,
        to,
        type,
        columns.properties ?? '{}',
        columns.is_current ?? 1,
        columns.created_at ?? null,
        columns.updated_at ?? null,
        columns.deleted_at ?? null,
        columns.source ?? null
      );
  }

  const evidence = (ids: string[]) =>
    Object.fromEntries(
      repo
        .getRelationWriteEvidence(ids)
        .map((r: RelationWriteRow) => [
          `${r.entity_id}|${r.evidence_key}`,
          r.last_write_jd,
        ])
    );

  describe('getDispositions', () => {
    it('reads gap_disposition observations only, newest first', () => {
      const add = (id: string, type: string, observed_at: string) =>
        rawDb
          .prepare(
            `INSERT INTO observations
               (id, entity_id, observed_at, observer_type, observation_type, data)
             VALUES (?, 'c1', ?, 'user', ?, ?)`
          )
          .run(
            id,
            observed_at,
            type,
            JSON.stringify({
              properties: { gap_type: 'orphan', action: 'dismiss' },
            })
          );
      add('old', GAP_DISPOSITION_OBSERVATION_TYPE, '2026-10-01T00:00:00.000Z');
      add('new', GAP_DISPOSITION_OBSERVATION_TYPE, '2026-10-02T00:00:00.000Z');
      add('other', 'anomaly', '2026-10-03T00:00:00.000Z');

      expect(repo.getDispositions(['c1']).map((r) => r.id)).toEqual([
        'new',
        'old',
      ]);
      expect(repo.getDispositions(null).map((r) => r.id)).toEqual([
        'new',
        'old',
      ]);
      expect(repo.getDispositions([])).toEqual([]);
    });
  });

  describe('getMergeAncestors', () => {
    it('resolves a chain transitively and skips undone merges and malformed rows', () => {
      merge('m1', '["a"]', 'b');
      merge('m2', '["b","x"]', 'c');
      merge('m3', '["u"]', 'c', 1);
      merge('m4', 'not json', 'c');

      const ancestors = (ids: string[] | null) =>
        repo
          .getMergeAncestors(ids)
          .map((r) => `${r.contact_id}<${r.ancestor_id}`)
          .sort();

      expect(ancestors(['c'])).toEqual(['c<a', 'c<b', 'c<x']);
      expect(ancestors(['b'])).toEqual(['b<a']);
      expect(ancestors(['a'])).toEqual([]);
      expect(ancestors(null)).toEqual(['b<a', 'c<a', 'c<b', 'c<x']);
      expect(repo.getMergeAncestors([])).toEqual([]);
    });

    it('terminates on a cyclic history and never lists a contact as its own ancestor', () => {
      merge('m1', '["a"]', 'b');
      merge('m2', '["b"]', 'a');
      const rows = repo.getMergeAncestors(['a']);
      expect(rows).toEqual([{ contact_id: 'a', ancestor_id: 'b' }]);
    });
  });

  describe('getRelationWriteEvidence', () => {
    it('takes the latest of created_at, updated_at and deleted_at across mixed formats', () => {
      relation('c1', 'e1', 'has_email', {
        created_at: '2026-10-01T00:00:00.000Z',
        updated_at: '2026-10-03 00:00:00',
        deleted_at: null,
        is_current: 0,
      });
      relation('c1', 'e2', 'has_email', {
        created_at: '2026-10-02T00:00:00.000Z',
        deleted_at: '2026-10-02T12:00:00.000Z',
      });
      expect(evidence(['c1'])['c1|has_email']).toBeCloseTo(
        toJd('2026-10-03T00:00:00.000Z'),
        8
      );
    });

    it('excludes merge copies, splits out LinkedIn profiles and groups incoming rows', () => {
      relation('c1', 'p1', 'has_phone', {
        created_at: '2026-10-05T00:00:00.000Z',
        source: 'merged_from_loser',
      });
      relation('c1', 's1', 'has_social_profile', {
        created_at: '2026-10-01T00:00:00.000Z',
        properties: '{"url":"https://www.LinkedIn.com/in/x"}',
      });
      relation('c1', 's2', 'has_social_profile', {
        created_at: '2026-10-02T00:00:00.000Z',
        properties: '{"platform":"twitter"}',
      });
      relation('c1', 's3', 'has_social_profile', {
        created_at: '2026-10-03T00:00:00.000Z',
        properties: 'not json',
      });
      relation('other', 'c1', 'knows', {
        created_at: '2026-10-04T00:00:00.000Z',
        source: 'manual',
      });
      relation('c2', 'x', 'works_at', { created_at: null, updated_at: null });

      const rows = evidence(['c1', 'c2']);
      expect(rows['c1|has_phone']).toBeUndefined();
      expect(rows[`c1|${LINKEDIN_EVIDENCE_KEY}`]).toBeCloseTo(
        toJd('2026-10-01T00:00:00.000Z'),
        8
      );
      expect(rows['c1|has_social_profile']).toBeCloseTo(
        toJd('2026-10-03T00:00:00.000Z'),
        8
      );
      expect(rows[`c1|${INCOMING_EVIDENCE_KEY}`]).toBeCloseTo(
        toJd('2026-10-04T00:00:00.000Z'),
        8
      );
      // No parseable timestamp at all reads as 0, never "after" anything.
      expect(rows['c2|works_at']).toBe(0);
      expect(repo.getRelationWriteEvidence([])).toEqual([]);
    });

    it('leaves out writes within a minute of a merge into the contact that was not undone', () => {
      merge('m1', '["loser"]', 'c1', 0, '2026-10-05 12:00:00');
      merge('m2', '["other"]', 'c2', 1, '2026-10-05 12:00:00');
      // Transferred by the merge (plain createRelation, no marker).
      relation('c1', 'acme', 'works_at', {
        created_at: '2026-10-05T12:00:30.000Z',
      });
      // A real edit an hour later still counts.
      relation('c1', 'p1', 'has_phone', {
        created_at: '2026-10-05T12:00:30.000Z',
      });
      relation('c1', 'p2', 'has_phone', {
        created_at: '2026-10-05T13:00:00.000Z',
      });
      // An undone merge excludes nothing.
      relation('c2', 'acme', 'works_at', {
        created_at: '2026-10-05T12:00:30.000Z',
      });
      relation('other', 'c1', 'knows', {
        created_at: '2026-10-05T11:59:40.000Z',
      });

      const rows = evidence(['c1', 'c2']);
      expect(rows['c1|works_at']).toBeUndefined();
      expect(rows['c1|has_phone']).toBeCloseTo(
        toJd('2026-10-05T13:00:00.000Z'),
        8
      );
      expect(rows['c2|works_at']).toBeCloseTo(
        toJd('2026-10-05T12:00:30.000Z'),
        8
      );
      expect(rows[`c1|${INCOMING_EVIDENCE_KEY}`]).toBeUndefined();
    });
  });
});
