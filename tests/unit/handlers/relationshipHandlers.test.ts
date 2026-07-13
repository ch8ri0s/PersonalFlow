// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for relationshipHandlers — Story 55.2.
 *
 * Covers the registration contract (exactly one channel:
 * relationship:getEngagementSuggestions) and a happy-path invoke that returns
 * the snake_case EngagementSuggestion shape over a real in-memory SQLite db.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import Database from 'better-sqlite3';
import { registerRelationshipHandlers } from '../../../src/electron/handlers/migrated/relationshipHandlers';
import type { RelationshipHandlerServices } from '../../../src/electron/handlers/migrated/relationship-services.types';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

const MS_PER_DAY = 86_400_000;

describe('relationshipHandlers', () => {
  let registered: Map<string, (params: any) => Promise<any>>;
  let registeredConfigs: any[];
  let mockFactory: { register: ReturnType<typeof vi.fn> };
  let db: Database.Database;
  let dbAccess: IDatabaseAccess;

  beforeEach(() => {
    vi.clearAllMocks();
    registered = new Map();
    registeredConfigs = [];
    mockFactory = {
      register: vi.fn((config: any) => {
        registeredConfigs.push(config);
        registered.set(config.channel, config.handler);
      }),
    };

    db = new Database(':memory:');
    db.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, last_verified_at DATETIME, last_interaction_at DATETIME);
      CREATE TABLE contact_list_cache (
        id TEXT PRIMARY KEY,
        name TEXT,
        last_interaction_date TEXT,
        primary_email TEXT,
        primary_phone TEXT,
        linkedin_url TEXT
      );
    `);
    dbAccess = {
      all: async <T = unknown>(sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...(params as never[])) as T[],
    } as unknown as IDatabaseAccess;
  });

  afterEach(() => {
    db.close();
  });

  it('registers exactly one channel: relationship:getEngagementSuggestions', () => {
    registerRelationshipHandlers(mockFactory as any, { db: dbAccess });

    expect(mockFactory.register).toHaveBeenCalledTimes(1);
    expect(registeredConfigs).toHaveLength(1);
    expect(registeredConfigs[0].channel).toBe(
      'relationship:getEngagementSuggestions'
    );
    // Handler ships with request validation + rate limiting.
    expect(registeredConfigs[0].schema).toBeDefined();
    expect(registeredConfigs[0].rateLimit).toBeDefined();
  });

  it('returns a snake_case EngagementSuggestion payload on the happy path', async () => {
    const verifiedAt = new Date(Date.now() - 400 * MS_PER_DAY).toISOString();
    db.prepare('INSERT INTO entities (id, last_verified_at) VALUES (?, ?)').run(
      'c1',
      verifiedAt
    );
    db.prepare(
      `INSERT INTO contact_list_cache (id, name, primary_email)
       VALUES (?, ?, ?)`
    ).run('c1', 'Grace Hopper', 'grace@navy.mil');

    registerRelationshipHandlers(mockFactory as any, { db: dbAccess });
    const handler = registered.get('relationship:getEngagementSuggestions')!;

    const result = await handler({ limit: 5 });

    expect(result.success).toBe(true);
    expect(Array.isArray(result.data)).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
      contact_id: 'c1',
      contact_name: 'Grace Hopper',
      suggestion_type: 'reconnect',
      urgency: 'high',
    });
    expect(result.data[0].context).toHaveProperty('days_since_contact', 400);
  });

  it('returns SERVICE_UNAVAILABLE when the database is not ready', async () => {
    const services: RelationshipHandlerServices = { db: null };
    registerRelationshipHandlers(mockFactory as any, services);
    const handler = registered.get('relationship:getEngagementSuggestions')!;

    const result = await handler({});

    expect(result.success).toBe(false);
    expect(result.code).toBe('SERVICE_UNAVAILABLE');
  });
});
