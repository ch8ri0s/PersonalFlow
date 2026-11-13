// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration test — `kg:entity:update` audit-trail (Story 44.2 P10).
 *
 * Drives the real `kg:entity:update` IPC handler through a real
 * `ObservationRepository` writing to a real SQLite database (matching the
 * production migration). Closes the test-coverage gap that allowed the
 * 2026-05-19 observation-schema bug to ship: `entityHandlers.test.ts`
 * uses a mock `observationRepository.create` (correct for unit-level
 * intent), so it caught the field-name on the *call* but couldn't catch
 * a schema mismatch between repo SQL and migration columns.
 *
 * This integration test would have caught that bug: the repo writes
 * against the same schema the migration builds, and we assert the row
 * landed in the DB — not just that `.create()` was invoked.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
import Database from 'better-sqlite3';

import { registerEntityHandlers } from '../../src/electron/handlers/migrated/entityHandlers';
import { bindServiceRequirement } from '../../src/electron/handlers/serviceRequirement';
import { ObservationRepository } from '../../src/repositories/ObservationRepository';
import type { IDatabaseAccess } from '../../src/types/IDatabaseAccess';

// Mock the kg:change broadcaster — the handler emits a `kg:change` after
// success; not under test here.
vi.mock('../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: vi.fn(),
}));

interface HandlerConfig {
  channel: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (params: any) => Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  schema?: any;
  rateLimit?: { maxRequests: number; windowMs: number };
}

const ENTITIES_DDL = `
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )
`;

const OBSERVATIONS_DDL = `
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
  )
`;

/**
 * Build an in-memory SQLite database whose `entities` + `observations`
 * tables mirror the production migration.
 */
function createDb(): Database.Database {
  const db = new Database(':memory:');
  db.prepare(ENTITIES_DDL).run();
  db.prepare(OBSERVATIONS_DDL).run();
  db.pragma('foreign_keys = ON');
  return db;
}

function dbWrapper(db: Database.Database): IDatabaseAccess {
  return { prepare: (sql: string) => db.prepare(sql) } as IDatabaseAccess;
}

const ENTITY_ID = 'entity-jane';

function seedJane(db: Database.Database): void {
  db.prepare('INSERT INTO entities (id, type, name) VALUES (?, ?, ?)').run(
    ENTITY_ID,
    'Contact',
    'Jane'
  );
}

interface MockServicesHandle {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  kgEntityService: any;
  observationRepository: ObservationRepository;
}

function buildServices(db: Database.Database): MockServicesHandle {
  const observationRepository = new ObservationRepository(dbWrapper(db));

  // kgEntityService is mocked — its own test surface already exists
  // (tests/unit/services/kg). Here we only care about the audit-trail
  // side effect of the kg:entity:update handler.
  const getEntityResult = {
    success: true,
    data: {
      id: ENTITY_ID,
      type: 'Contact',
      name: 'Jane',
      properties: {},
      confidence: 1,
      is_current: true,
      created_at: new Date(),
      updated_at: new Date(),
    },
  };
  const kgEntityService = {
    getEntity: vi.fn().mockResolvedValue(getEntityResult),
    updateEntity: vi.fn().mockResolvedValue(getEntityResult),
  };

  return { kgEntityService, observationRepository };
}

function registerUpdateHandler(services: MockServicesHandle): HandlerConfig {
  const handlers = new Map<string, HandlerConfig>();
  const factory = {
    register: vi.fn((cfg: HandlerConfig) => {
      handlers.set(cfg.channel, {
        ...cfg,
        handler: bindServiceRequirement(cfg as any),
      });
    }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  registerEntityHandlers(factory, {
    kgEntityService: services.kgEntityService,
    entityProjectionService: null,
    observationRepository: services.observationRepository,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
  const cfg = handlers.get('kg:entity:update');
  if (!cfg) throw new Error('kg:entity:update was not registered');
  return cfg;
}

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

describe('kg:entity:update — audit-trail integration', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = createDb();
    seedJane(db);
  });

  afterEach(() => {
    db.close();
  });

  it('persists an observations row when params.observation is provided', async () => {
    const services = buildServices(db);
    const handler = registerUpdateHandler(services);

    const result = await handler.handler({
      id: ENTITY_ID,
      data: { linkedin_url: 'https://www.linkedin.com/in/jane' },
      observation: {
        type: 'linkedin_url_linked',
        category: 'integration',
        content: 'linkedin_url linked from LinkedIn search',
        source: 'linkedin_tab_save',
        properties: { linkedin_url: 'https://www.linkedin.com/in/jane' },
      },
    });

    expect(result.success).toBe(true);

    const rows = db
      .prepare('SELECT * FROM observations WHERE entity_id = ?')
      .all(ENTITY_ID) as ObservationRow[];
    expect(rows).toHaveLength(1);

    const row = rows[0];
    expect(row.observation_type).toBe('linkedin_url_linked');
    expect(row.observer_type).toBe('system');
    expect(row.confidence).toBe(1);

    const decoded = JSON.parse(row.data) as Record<string, unknown>;
    expect(decoded.category).toBe('integration');
    expect(decoded.content).toBe('linkedin_url linked from LinkedIn search');
    expect(decoded.source).toBe('linkedin_tab_save');
    expect(decoded.properties).toEqual({
      linkedin_url: 'https://www.linkedin.com/in/jane',
    });
  });

  it('writes ZERO observations when params.observation is absent', async () => {
    const services = buildServices(db);
    const handler = registerUpdateHandler(services);

    const result = await handler.handler({
      id: ENTITY_ID,
      data: { name: 'Jane Updated' },
    });

    expect(result.success).toBe(true);
    const count = (
      db.prepare('SELECT COUNT(*) as n FROM observations').get() as {
        n: number;
      }
    ).n;
    expect(count).toBe(0);
  });

  it('returns success even if the observation write fails — the audit is opportunistic, not blocking', async () => {
    // Drop the observations table so the write throws an unknown-table
    // error. The handler is contracted to swallow the error and continue
    // returning success — the audit is a deferred-work side effect that
    // must NOT roll back the entity update.
    db.prepare('DROP TABLE observations').run();

    const services = buildServices(db);
    const handler = registerUpdateHandler(services);

    const result = await handler.handler({
      id: ENTITY_ID,
      data: { linkedin_url: 'https://www.linkedin.com/in/jane' },
      observation: {
        type: 'linkedin_url_linked',
        content: 'should-not-persist',
        source: 'test',
      },
    });

    expect(result.success).toBe(true);
  });
});
