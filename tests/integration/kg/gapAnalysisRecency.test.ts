// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 49.1 (2026-10-14 review): GapAnalysisService over a fully migrated
 * SQLite database and the real read paths.
 *
 * The unit suite mocks `getEntity` / `getEntityRelations`, so nothing there
 * proves that an interaction recorded through `ContactInteractionRepository`
 * reaches the gap through `entities.last_interaction_at`, or that a note's
 * `has_note` relation and a past `works_at`'s properties survive the real row
 * mappers. This suite pins those paths.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import { createMigrator } from '../../../src/database/migrationConfig';
import {
  createDatabaseWrapper,
  createEntityServiceFacade,
  createRelationshipServiceFacade,
} from '../../helpers/facade-factory';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { GapAnalysisService } from '../../../src/services/kg/intelligence/GapAnalysisService';
import type { RelationshipServiceFacade } from '../../../src/services/kg/RelationshipServiceFacade';
import { MS_PER_DAY } from '../../../src/services/kg/integrations/recencyConstants';

const CONTACT_ID = 'gap-contact';

let db: BetterSqlite3.Database;
let entities: ReturnType<typeof createEntityServiceFacade>;
let relationships: RelationshipServiceFacade;
let interactions: ContactInteractionRepository;
let service: GapAnalysisService;

function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * MS_PER_DAY).toISOString();
}

function insertEntity(
  id: string,
  type: string,
  properties: Record<string, unknown> = {},
  createdAt = isoDaysAgo(365)
): void {
  db.prepare(
    `INSERT INTO entities (id, type, name, properties, is_current, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`
  ).run(id, type, id, JSON.stringify(properties), createdAt);
}

async function relate(
  to: string,
  type: string,
  properties: Record<string, unknown> = {}
): Promise<void> {
  const res = await relationships.createRelation({
    from: CONTACT_ID,
    to,
    type,
    properties,
  });
  if (!res.success) {
    throw new Error(`createRelation failed: ${JSON.stringify(res.error)}`);
  }
}

async function staleGap() {
  const gaps = await service.analyze(CONTACT_ID);
  return gaps.find((g) => g.gap_type === 'stale_interaction');
}

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  db = new Database(':memory:');
  await createMigrator(db as never).up();
  entities = createEntityServiceFacade(db as never);
  await entities.initialize();
  relationships = createRelationshipServiceFacade(db as never);
  await relationships.initialize();
  interactions = new ContactInteractionRepository(
    createDatabaseWrapper(db as never)
  );
  service = new GapAnalysisService(entities, relationships);
  insertEntity(CONTACT_ID, 'Contact', { email: 'jane@example.com' });
});

afterEach(() => {
  db?.close();
  vi.restoreAllMocks();
});

describe('GapAnalysisService on a migrated database (Story 49.1)', () => {
  it('flags a contact added a year ago with no interaction', async () => {
    const stale = await staleGap();
    expect(stale).toBeDefined();
    expect(stale!.days_since).toBeNull();
  });

  it('reads a recorded email interaction through entities.last_interaction_at', async () => {
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'agent',
      interaction_type: 'email',
      occurred_at: isoDaysAgo(10),
      source_ref: 'msg-1',
    });
    expect(await staleGap()).toBeUndefined();
  });

  it('reports the days since an old recorded meeting', async () => {
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'agent',
      interaction_type: 'meeting',
      occurred_at: isoDaysAgo(120),
      source_ref: 'evt-1',
    });
    expect((await staleGap())!.days_since).toBe(120);
  });

  it('ignores a hidden-source (Gmail, Calendar) interaction (Story 89.5)', async () => {
    service = new GapAnalysisService(entities, relationships, interactions);
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: isoDaysAgo(5),
      source_ref: 'msg-hidden',
    });
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'calendar',
      interaction_type: 'meeting',
      occurred_at: isoDaysAgo(3),
      source_ref: 'evt-hidden',
    });
    const stale = await staleGap();
    expect(stale).toBeDefined();
    expect(stale!.days_since).toBeNull();
  });

  it('counts a note attached through has_note', async () => {
    insertEntity('note-1', 'Note', { content: 'Coffee chat' }, isoDaysAgo(2));
    await relate('note-1', 'has_note');
    expect(await staleGap()).toBeUndefined();
  });

  it('dates a note by the Note entity, so a re-created relation (merge) does not refresh it', async () => {
    insertEntity('note-old', 'Note', { content: 'Old chat' }, isoDaysAgo(200));
    // The relation is created now, as a merge transfer would re-create it.
    await relate('note-old', 'has_note');
    expect((await staleGap())!.days_since).toBe(200);
  });

  it('sees an interaction recorded after the contact was cached (production wiring)', async () => {
    // Production InsightsService wires the interaction reader; getEntity is
    // cached and recordInteraction never invalidates it.
    service = new GapAnalysisService(entities, relationships, interactions);
    expect(await staleGap()).toBeDefined(); // warms the entity cache

    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'agent',
      interaction_type: 'email',
      occurred_at: isoDaysAgo(10),
      source_ref: 'msg-2',
    });
    expect(await staleGap()).toBeUndefined();
  });

  it('does not let a far-future interaction hide an older valid one (production wiring)', async () => {
    service = new GapAnalysisService(entities, relationships, interactions);
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'agent',
      interaction_type: 'email',
      occurred_at: isoDaysAgo(10),
      source_ref: 'msg-recent',
    });
    // Corrupt or clock-skewed: beyond the one-window future horizon. It also
    // bumps entities.last_interaction_at, so both sources point past it.
    interactions.recordInteraction({
      contact_id: CONTACT_ID,
      source: 'agent',
      interaction_type: 'meeting',
      occurred_at: isoDaysAgo(-400),
      source_ref: 'evt-far-future',
    });
    expect(await staleGap()).toBeUndefined();
  });

  it('analyzes a hub contact in a 10K-entity graph within the 300 ms budget (NFR-GA1)', async () => {
    const insertMany = db.transaction(() => {
      const ent = db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at)
         VALUES (?, 'Contact', ?, '{}', 1, ?)`
      );
      const rel = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
         VALUES (?, ?, ?, 'knows', '{}')`
      );
      const created = isoDaysAgo(30);
      for (let i = 0; i < 10_000; i++) {
        ent.run(`bulk-${i}`, `bulk-${i}`, created);
        if (i < 2_000) rel.run(`bulk-rel-${i}`, CONTACT_ID, `bulk-${i}`);
      }
    });
    insertMany();

    const started = performance.now();
    const gaps = await service.analyze(CONTACT_ID);
    const elapsed = performance.now() - started;

    expect(gaps.map((g) => g.gap_type)).not.toContain('orphan');
    expect(elapsed).toBeLessThan(300);
  });

  it('treats a past works_at as no company link', async () => {
    db.prepare(`UPDATE entities SET properties = ? WHERE id = ?`).run(
      JSON.stringify({ email: 'jane@example.com', job_title: 'Engineer' }),
      CONTACT_ID
    );
    insertEntity('acme', 'Company');
    await relate('acme', 'works_at', {
      start_date: '2020-01-01',
      end_date: '2022-06-30',
      is_current: false,
    });

    const types = (await service.analyze(CONTACT_ID)).map((g) => g.gap_type);
    expect(types).toContain('missing_company_relation');
    expect(types).not.toContain('orphan');
  });
});
