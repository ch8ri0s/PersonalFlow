// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 integration (real SQLite): AC-005, AC-006, AC-007, AC-008.
 * Repository + service against the real migrated tables.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { KG_SCHEMA } from '../../setup/testSchema';
import { up as upInteractions } from '../../../src/database/migrations/20260713010000-add-contact-interactions';
import { up as upScores } from '../../../src/database/migrations/20261018300000-add-relationship-scores';
import { RelationshipScoreRepository } from '../../../src/repositories/RelationshipScoreRepository';
import { RelationshipScoreService } from '../../../src/services/kg/relationship/RelationshipScoreService';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 18, 12, 0, 0);
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

let n = 0;
function uid(p: string) {
  n += 1;
  return `${p}-${n}`;
}

describe('RelationshipScoreService (real SQLite)', () => {
  let raw: Database.Database;
  let repo: RelationshipScoreRepository;
  let service: RelationshipScoreService;

  const addContact = (id: string) =>
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties) VALUES (?, 'Contact', ?, '{}')`
      )
      .run(id, id);

  const addInteraction = (
    contact: string,
    type: 'email' | 'meeting',
    daysAgo: number
  ) =>
    raw
      .prepare(
        `INSERT INTO contact_interactions
          (id, contact_id, source, interaction_type, occurred_at, source_ref)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid('i'),
        contact,
        type === 'email' ? 'gmail' : 'calendar',
        type,
        iso(daysAgo),
        uid('ref')
      );

  const addMeeting = (
    attendees: { id: string; declined?: boolean }[],
    daysAgo: number,
    extra: Record<string, unknown> = {}
  ) => {
    const mid = uid('meeting');
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties) VALUES (?, 'Meeting', ?, ?)`
      )
      .run(mid, mid, JSON.stringify({ startAt: iso(daysAgo), ...extra }));
    for (const a of attendees) {
      raw
        .prepare(
          `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
           VALUES (?, ?, ?, 'participated_in', ?)`
        )
        .run(
          uid('r'),
          a.id,
          mid,
          JSON.stringify(a.declined ? { responseStatus: 'declined' } : {})
        );
    }
    return mid;
  };

  beforeEach(async () => {
    raw = new Database(':memory:');
    raw.pragma('foreign_keys = ON');
    raw.exec(KG_SCHEMA);
    await upInteractions(raw);
    await upScores(raw);
    const db = { db: raw, prepare: (s: string) => raw.prepare(s) } as any;
    repo = new RelationshipScoreRepository(db);
    service = new RelationshipScoreService({
      repository: repo,
      now: () => NOW,
    });
  });
  afterEach(() => raw.close());

  it('AC-007: a contact with no interactions scores none/0 and the row is stored', () => {
    addContact('c1');
    const r = service.recompute('c1');
    expect(r.success).toBe(true);
    expect(r.data?.score).toBe(0);
    expect(r.data?.band).toBe('none');
    expect(repo.get('c1')?.band).toBe('none');
  });

  it('AC-007: scores 12-month interactions, channels and last-met from contact_interactions', () => {
    addContact('c1');
    addInteraction('c1', 'email', 0);
    for (let i = 0; i < 13; i += 1) addInteraction('c1', 'email', i + 1);
    addInteraction('c1', 'meeting', 20);
    addInteraction('c1', 'meeting', 400); // outside 12 months
    const r = service.recompute('c1').data!;
    expect(r.interactions_12m).toBe(15);
    expect(r.has_email_12m).toBe(true);
    expect(r.has_calendar_12m).toBe(true);
    expect(r.mix).toBe(0.15);
    expect(r.days_since_last).toBe(0);
    expect(r.last_interaction_at).toBe(iso(0));
  });

  it('AC-007: an interaction dated in the future is ignored for last-met', () => {
    addContact('c1');
    addInteraction('c1', 'email', 10);
    addInteraction('c1', 'email', -90);
    expect(service.recompute('c1').data!.days_since_last).toBe(10);
  });

  it('AC-007: co-attendance counts attended meetings and excludes declined ones', () => {
    addContact('c1');
    addContact('c2');
    addMeeting([{ id: 'c1' }, { id: 'c2' }], 0); // 1:1 -> contribution 1
    addMeeting([{ id: 'c1', declined: true }, { id: 'c2' }], 0);
    const r = service.recompute('c1').data!;
    expect(r.meeting_count).toBe(1);
    expect(r.coattend).toBe(1);
    expect(r.band).not.toBe('none');
  });

  it('AC-005: every component is persisted and readable', () => {
    addContact('c1');
    addInteraction('c1', 'email', 3);
    addInteraction('c1', 'meeting', 3);
    const computed = service.recompute('c1').data!;
    const stored = repo.get('c1')!;
    expect(stored).toMatchObject({
      contact_id: 'c1',
      score: computed.score,
      band: computed.band,
      recency: computed.recency,
      frequency: computed.frequency,
      mix: computed.mix,
      coattend: computed.coattend,
      days_since_last: 3,
      interactions_12m: 2,
      has_email_12m: true,
      has_calendar_12m: true,
      formula_version: 1,
      computed_at: NOW,
    });
  });

  it('recompute is an upsert: one row per contact', () => {
    addContact('c1');
    service.recompute('c1');
    addInteraction('c1', 'email', 0);
    service.recompute('c1');
    expect(
      raw.prepare(`SELECT COUNT(*) n FROM relationship_scores`).get()
    ).toEqual({ n: 1 });
    expect(repo.get('c1')!.interactions_12m).toBe(1);
  });

  it('AC-008: recompute writes no observations', () => {
    addContact('c1');
    addInteraction('c1', 'email', 1);
    service.recompute('c1');
    expect(raw.prepare(`SELECT COUNT(*) n FROM observations`).get()).toEqual({
      n: 0,
    });
  });

  it('AC-006: deleting the contact erases its score (GDPR)', () => {
    addContact('c1');
    service.recompute('c1');
    raw.prepare(`DELETE FROM entities WHERE id = 'c1'`).run();
    expect(repo.get('c1')).toBeNull();
  });

  it('returns NOT_FOUND-style failure for an unknown or non-contact id', () => {
    const r = service.recompute('nope');
    expect(r.success).toBe(false);
    expect(r.code).toBe('NOT_FOUND');
  });

  it('list() returns scores for the given ids only', () => {
    addContact('c1');
    addContact('c2');
    service.recompute('c1');
    service.recompute('c2');
    expect(repo.list(['c2']).map((r) => r.contact_id)).toEqual(['c2']);
    expect(repo.list()).toHaveLength(2);
  });

  it('recomputePage walks contacts in id order with a keyset cursor', () => {
    for (const id of ['a', 'b', 'c', 'd', 'e']) addContact(id);
    const p1 = service.recomputePage({ after_id: null, limit: 2 });
    expect(p1).toEqual({ processed: 2, failed: 0, last_id: 'b' });
    const p2 = service.recomputePage({ after_id: 'b', limit: 2 });
    expect(p2).toEqual({ processed: 2, failed: 0, last_id: 'd' });
    const p3 = service.recomputePage({ after_id: 'd', limit: 2 });
    expect(p3).toEqual({ processed: 1, failed: 0, last_id: 'e' });
    const p4 = service.recomputePage({ after_id: 'e', limit: 2 });
    expect(p4).toEqual({ processed: 0, failed: 0, last_id: null });
    expect(repo.list()).toHaveLength(5);
  });

  it('latestComputedAt reports the newest pass time (null when never run)', () => {
    expect(repo.latestComputedAt()).toBeNull();
    addContact('c1');
    service.recompute('c1');
    expect(repo.latestComputedAt()).toBe(NOW);
  });

  it('skips soft-deleted and non-Contact entities in the page walk', () => {
    addContact('a');
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES ('co', 'Company', 'co', '{}', 1)`
      )
      .run();
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current) VALUES ('gone', 'Contact', 'gone', '{}', 0)`
      )
      .run();
    const p = service.recomputePage({ after_id: null, limit: 10 });
    expect(p.processed).toBe(1);
    expect(repo.get('co')).toBeNull();
    expect(repo.get('gone')).toBeNull();
  });
});
