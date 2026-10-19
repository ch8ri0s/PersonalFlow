// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for ObservationRepository.create
 *
 * Background: this repository had no test file until 2026-05-19 — at which
 * point a full-suite QA pass revealed that .create() had been writing to
 * column names that don't exist on the production observations table (the
 * SQL listed type, category, content, properties, source, inference_model,
 * evidence, created_by — none of which the migration defines). Every
 * caller swallowed the SQLite error in a try/catch and logger.warn(...),
 * so the IPC layer reported success: true while the audit row was dropped
 * 100% of the time.
 *
 * The schema in tests/helpers/test-database.ts and all hand-rolled test
 * INSERTs match the production migration — but the repo's own .create()
 * was never exercised through them. This file closes that gap by driving
 * the repository against the exact same schema the production migration
 * builds.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Real SQLite, not the global vi.mock — same pattern as sibling repo tests.
vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';
import {
  ObservationRepository,
  type ObservationCreateData,
} from '../../../src/repositories/ObservationRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

function createTestDatabase(): Database.Database {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME
    );

    CREATE TABLE observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observed_at DATETIME NOT NULL,
      observer_type TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      data JSON,
      confidence REAL DEFAULT 1.0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);
  db.pragma('foreign_keys = ON');
  return db;
}

function createMockDb(db: Database.Database): IDatabaseAccess {
  return { prepare: (sql: string) => db.prepare(sql) } as IDatabaseAccess;
}

const ENTITY_ID = 'entity-fixture-1';

function seedEntity(db: Database.Database, id: string = ENTITY_ID): void {
  db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
    id,
    'Contact',
    'Fixture'
  );
}

function basePayload(
  overrides: Partial<ObservationCreateData> = {}
): ObservationCreateData {
  return {
    id: 'obs-1',
    entity_id: ENTITY_ID,
    observation_type: 'linkedin_url_linked',
    category: 'integration',
    content: 'linkedin_url linked from LinkedIn tab',
    properties: { linkedin_url: 'https://linkedin.com/in/example' },
    confidence: 1,
    source: 'linkedin_tab_save',
    ...overrides,
  };
}

describe('ObservationRepository.appendFieldUpdate (ADR-0048, AC-031)', () => {
  let db: Database.Database;
  let repo: ObservationRepository;

  beforeEach(() => {
    db = createTestDatabase();
    repo = new ObservationRepository(createMockDb(db));
    seedEntity(db);
  });

  afterEach(() => {
    db.close();
  });

  it('writes a system field_update row whose data is exactly the ADR-0048 shape', () => {
    repo.appendFieldUpdate({
      id: 'fu-1',
      entity_id: ENTITY_ID,
      observed_at: '2026-10-18T10:00:00.000Z',
      data: {
        field: 'attr:a1',
        list_id: null,
        old_value: null,
        new_value: 'o1',
        source: 'user',
      },
    });
    const row = db
      .prepare('SELECT * FROM observations WHERE id = ?')
      .get('fu-1') as Record<string, unknown>;
    expect(row).toMatchObject({
      entity_id: ENTITY_ID,
      observed_at: '2026-10-18T10:00:00.000Z',
      created_at: '2026-10-18T10:00:00.000Z',
      observer_type: 'system',
      observation_type: 'field_update',
      confidence: 1,
    });
    expect(JSON.parse(row.data as string)).toEqual({
      field: 'attr:a1',
      list_id: null,
      old_value: null,
      new_value: 'o1',
      source: 'user',
    });
    expect(
      repo.findByEntityAndType([ENTITY_ID], 'field_update').map((r) => r.id)
    ).toEqual(['fu-1']);
  });
});

interface ObservationRow {
  id: string;
  entity_id: string;
  observed_at: string;
  observer_type: string;
  observation_type: string;
  data: string;
  confidence: number;
  created_at: string;
}

describe('ObservationRepository.create', () => {
  let db: Database.Database;
  let repo: ObservationRepository;

  beforeEach(() => {
    db = createTestDatabase();
    repo = new ObservationRepository(createMockDb(db));
    seedEntity(db);
  });

  afterEach(() => {
    db.close();
  });

  it('persists a row with all migration columns populated', () => {
    repo.create(basePayload());

    const row = db
      .prepare('SELECT * FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;

    expect(row).toBeDefined();
    expect(row.id).toBe('obs-1');
    expect(row.entity_id).toBe(ENTITY_ID);
    expect(row.observation_type).toBe('linkedin_url_linked');
    expect(row.confidence).toBe(1);
    expect(() => new Date(row.observed_at).toISOString()).not.toThrow();
    expect(row.created_at).toBe(row.observed_at);
  });

  it('defaults observer_type to "system" when created_by is absent', () => {
    repo.create(basePayload());

    const { observer_type } = db
      .prepare('SELECT observer_type FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;

    expect(observer_type).toBe('system');
  });

  it('sets observer_type to "user" when created_by is provided', () => {
    repo.create(basePayload({ created_by: 'user-42' }));

    const { observer_type } = db
      .prepare('SELECT observer_type FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;

    expect(observer_type).toBe('user');
  });

  it('packs category/content/source/properties into the data JSON column', () => {
    repo.create(basePayload());

    const { data } = db
      .prepare('SELECT data FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;
    const decoded = JSON.parse(data);

    expect(decoded.category).toBe('integration');
    expect(decoded.content).toBe('linkedin_url linked from LinkedIn tab');
    expect(decoded.source).toBe('linkedin_tab_save');
    expect(decoded.properties).toEqual({
      linkedin_url: 'https://linkedin.com/in/example',
    });
  });

  it('only includes optional fields in data when they are defined', () => {
    repo.create(basePayload());

    const { data } = db
      .prepare('SELECT data FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;
    const decoded = JSON.parse(data) as Record<string, unknown>;

    expect(decoded).not.toHaveProperty('inference_model');
    expect(decoded).not.toHaveProperty('evidence');
    expect(decoded).not.toHaveProperty('created_by');
  });

  it('includes inference_model / evidence / created_by when provided', () => {
    repo.create(
      basePayload({
        inference_model: 'local_analyzer_v1',
        evidence: 'sentence: "works at Acme"',
        created_by: 'user-42',
      })
    );

    const { data } = db
      .prepare('SELECT data FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;
    const decoded = JSON.parse(data) as Record<string, unknown>;

    expect(decoded.inference_model).toBe('local_analyzer_v1');
    expect(decoded.evidence).toBe('sentence: "works at Acme"');
    expect(decoded.created_by).toBe('user-42');
  });

  it('persists confidence values other than 1.0', () => {
    repo.create(basePayload({ id: 'obs-2', confidence: 0.42 }));

    const { confidence } = db
      .prepare('SELECT confidence FROM observations WHERE id = ?')
      .get('obs-2') as ObservationRow;

    expect(confidence).toBeCloseTo(0.42);
  });

  it('throws on a non-existent entity_id (FK constraint is enforced)', () => {
    expect(() =>
      repo.create(basePayload({ id: 'obs-3', entity_id: 'does-not-exist' }))
    ).toThrow(/FOREIGN KEY constraint failed/);
  });
});

describe('ObservationRepository.findByEntityAndType (Story 49.4)', () => {
  let db: Database.Database;
  let repo: ObservationRepository;

  beforeEach(() => {
    db = createTestDatabase();
    repo = new ObservationRepository(createMockDb(db));
    seedEntity(db);
    seedEntity(db, 'entity-fixture-2');
  });

  afterEach(() => {
    db.close();
  });

  /** A raw row with a chosen observed_at: create() always stamps the write time. */
  function insertRaw(
    id: string,
    observedAt: string,
    {
      entityId = ENTITY_ID,
      type = 'gap_disposition',
      data = '{"properties":{}}',
    }: { entityId?: string; type?: string; data?: string } = {}
  ): void {
    db.prepare(
      `INSERT INTO observations
         (id, entity_id, observed_at, observer_type, observation_type, data)
       VALUES (?, ?, ?, 'system', ?, ?)`
    ).run(id, entityId, observedAt, type, data);
  }

  it('create returns the stamped write time, stored as observed_at and created_at', () => {
    const stamped = repo.create(basePayload());
    const row = db
      .prepare('SELECT observed_at, created_at FROM observations WHERE id = ?')
      .get('obs-1') as ObservationRow;
    expect(row).toEqual({ observed_at: stamped, created_at: stamped });
    expect(new Date(stamped).toISOString()).toBe(stamped);
  });

  it('round-trips nested properties through create', () => {
    repo.create(
      basePayload({
        observation_type: 'gap_disposition',
        properties: {
          gap_type: 'missing_email',
          snooze_until: '2026-11-01T00:00:00.000Z',
        },
      })
    );
    const [row] = repo.findByEntityAndType([ENTITY_ID], 'gap_disposition');
    expect(row.data.properties).toEqual({
      gap_type: 'missing_email',
      snooze_until: '2026-11-01T00:00:00.000Z',
    });
    expect(typeof row.seq).toBe('number');
  });

  it('orders newest first across timestamp formats and filters entity and type', () => {
    insertRaw('iso-early', '2026-10-01T08:30:00.000Z');
    // Zone-less 09:00 is later than 08:30Z although it sorts lower as text.
    insertRaw('zoneless-later', '2026-10-01 09:00:00');
    insertRaw('other-entity', '2026-10-02T00:00:00.000Z', {
      entityId: 'entity-fixture-2',
    });
    insertRaw('other-type', '2026-10-03T00:00:00.000Z', { type: 'anomaly' });

    expect(
      repo.findByEntityAndType([ENTITY_ID], 'gap_disposition').map((r) => r.id)
    ).toEqual(['zoneless-later', 'iso-early']);
    expect(
      repo.findByEntityAndType(null, 'gap_disposition').map((r) => r.id)
    ).toEqual(['other-entity', 'zoneless-later', 'iso-early']);
    expect(repo.findByEntityAndType([], 'gap_disposition')).toEqual([]);
  });

  it('breaks an observed_at tie by insertion order and skips invalid JSON', () => {
    const stamp = '2026-10-01T08:00:00.000Z';
    insertRaw('first', stamp);
    insertRaw('second', stamp);
    insertRaw('broken', stamp, { data: 'not json' });

    expect(
      repo.findByEntityAndType([ENTITY_ID], 'gap_disposition').map((r) => r.id)
    ).toEqual(['second', 'first']);
  });
});
