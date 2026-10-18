// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — RelationshipScoreRepository against real SQLite: the upsert /
 * read round trip and the scoring-facts window rules.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { RelationshipScoreRepository } from '../../../src/repositories/RelationshipScoreRepository';
import type { RelationshipScoreRow } from '../../../src/repositories/RelationshipScoreRepository.types';
import { up } from '../../../src/database/migrations/20261018300000-add-relationship-scores';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 18, 12, 0, 0);
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

const scoreRow = (
  id: string,
  over: Partial<RelationshipScoreRow> = {}
): RelationshipScoreRow => ({
  contact_id: id,
  score: 40,
  band: 'weak',
  recency: 0.5,
  frequency: 0.25,
  mix: 0,
  coattend: 0.1,
  days_since_last: 12,
  interactions_12m: 5,
  last_interaction_at: iso(12),
  has_email_12m: true,
  has_calendar_12m: false,
  meeting_count: 1,
  formula_version: 1,
  computed_at: NOW,
  ...over,
});

describe('RelationshipScoreRepository', () => {
  let raw: Database.Database;
  let repo: RelationshipScoreRepository;

  beforeEach(async () => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT NOT NULL,
        properties JSON, is_current INTEGER DEFAULT 1);
      CREATE TABLE relations (id TEXT PRIMARY KEY, from_entity_id TEXT,
        to_entity_id TEXT, relation_type TEXT, properties JSON,
        is_current INTEGER DEFAULT 1, deleted_at TEXT);
      CREATE TABLE contact_interactions (id TEXT PRIMARY KEY, contact_id TEXT,
        source TEXT, interaction_type TEXT, occurred_at TEXT, source_ref TEXT);
      INSERT INTO entities (id, type) VALUES ('c1', 'Contact'), ('c2', 'Contact');
    `);
    await up(raw);
    repo = new RelationshipScoreRepository({
      db: raw,
      prepare: (s: string) => raw.prepare(s),
    } as any);
  });
  afterEach(() => raw.close());

  const interact = (type: string, daysAgo: number, ref: string) =>
    raw
      .prepare(
        `INSERT INTO contact_interactions VALUES (?, 'c1', 's', ?, ?, ?)`
      )
      .run(`i-${ref}`, type, iso(daysAgo), ref);

  it('round-trips a row, mapping the channel flags to booleans', () => {
    repo.upsert(scoreRow('c1'));
    expect(repo.get('c1')).toEqual(scoreRow('c1'));
    expect(repo.get('nope')).toBeNull();
  });

  it('upsert replaces the existing row', () => {
    repo.upsert(scoreRow('c1', { score: 10 }));
    repo.upsert(scoreRow('c1', { score: 77, has_calendar_12m: true }));
    expect(repo.get('c1')).toMatchObject({ score: 77, has_calendar_12m: true });
    expect(repo.list()).toHaveLength(1);
  });

  it('list([]) is empty and list(ids) filters', () => {
    repo.upsert(scoreRow('c1'));
    repo.upsert(scoreRow('c2'));
    expect(repo.list([])).toEqual([]);
    expect(repo.list(['c1']).map((r) => r.contact_id)).toEqual(['c1']);
  });

  it('latestComputedAt is the max computed_at', () => {
    expect(repo.latestComputedAt()).toBeNull();
    repo.upsert(scoreRow('c1', { computed_at: 5 }));
    repo.upsert(scoreRow('c2', { computed_at: 9 }));
    expect(repo.latestComputedAt()).toBe(9);
  });

  it('contactExists only for current Contact entities', () => {
    raw
      .prepare(
        `INSERT INTO entities (id, type, is_current) VALUES ('co', 'Company', 1), ('old', 'Contact', 0)`
      )
      .run();
    expect(repo.contactExists('c1')).toBe(true);
    expect(repo.contactExists('co')).toBe(false);
    expect(repo.contactExists('old')).toBe(false);
  });

  it('listContactIdsAfter pages by id', () => {
    expect(repo.listContactIdsAfter(null, 1)).toEqual(['c1']);
    expect(repo.listContactIdsAfter('c1', 5)).toEqual(['c2']);
    expect(repo.listContactIdsAfter('c2', 5)).toEqual([]);
  });

  it('getScoringFacts: 12-month window is exclusive of older and future rows', () => {
    interact('email', 1, 'a');
    interact('meeting', 100, 'b');
    interact('email', 400, 'c'); // older than 365 d
    interact('email', -30, 'd'); // future
    const f = repo.getScoringFacts('c1', NOW);
    expect(f.interactions_12m).toBe(2);
    expect(f.has_email_12m).toBe(true);
    expect(f.has_calendar_12m).toBe(true);
    // last-met ignores the future row but not the old one.
    expect(f.last_interaction_at).toBe(iso(1));
  });

  it('getScoringFacts: no rows gives a null last interaction and no channels', () => {
    expect(repo.getScoringFacts('c1', NOW)).toEqual({
      last_interaction_at: null,
      interactions_12m: 0,
      has_email_12m: false,
      has_calendar_12m: false,
      meetings: [],
    });
  });

  it('getScoringFacts: tolerates a meeting with malformed properties JSON', () => {
    raw
      .prepare(
        `INSERT INTO entities (id, type, properties) VALUES ('m1', 'Meeting', 'not json')`
      )
      .run();
    raw
      .prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r1', 'c1', 'm1', 'participated_in', '{}'),
              ('r2', 'c2', 'm1', 'participated_in', '{}')`
      )
      .run();
    expect(repo.getScoringFacts('c1', NOW).meetings).toEqual([
      { start_at: null, invited_count: 2 },
    ]);
  });

  it('getScoringFacts: counts unmatched and ambiguous invitees in the meeting size', () => {
    raw
      .prepare(
        `INSERT INTO entities (id, type, properties) VALUES ('m2', 'Meeting', ?)`
      )
      .run(
        JSON.stringify({
          startAt: iso(2),
          unmatchedAttendees: ['x@y.z'],
          ambiguousAttendees: { 'a@b.c': ['c1', 'c2'] },
        })
      );
    raw
      .prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r3', 'c1', 'm2', 'participated_in', '{}')`
      )
      .run();
    expect(repo.getScoringFacts('c1', NOW).meetings).toEqual([
      { start_at: iso(2), invited_count: 3 },
    ]);
  });
});
