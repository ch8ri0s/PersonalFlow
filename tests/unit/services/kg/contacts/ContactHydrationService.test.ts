/**
 * ContactHydrationService Integration-style Unit Tests
 *
 * Exercises the real ContactRelationRepository + real in-memory SQLite so the
 * rewired fetchContactRelations wiring is covered (the repo is NOT mocked).
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactHydrationService } from '../../../../../src/services/kg/contacts/ContactHydrationService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { Entity } from '../../../../../src/types/kg';

describe('ContactHydrationService', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let service: ContactHydrationService;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT,
        properties TEXT DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        is_current INTEGER DEFAULT 1,
        deleted_at DATETIME,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as DatabaseService;

    service = new ContactHydrationService(dbService);
  });

  afterEach(() => {
    try {
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch {
      // already closed
    }
  });

  let seq = 0;
  const insertEntity = (
    type: string,
    name: string | null,
    properties: Record<string, unknown> = {}
  ): string => {
    const id = `e-${seq++}`;
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
    ).run(id, type, name, JSON.stringify(properties));
    return id;
  };

  const insertRelation = (
    from: string,
    to: string,
    relationType: string,
    properties: Record<string, unknown> = {},
    createdAt = '2024-01-01'
  ): void => {
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
    ).run(
      `r-${seq++}`,
      from,
      to,
      relationType,
      JSON.stringify(properties),
      createdAt
    );
  };

  const asEntity = (id: string, name = 'Contact'): Entity =>
    ({ id, type: 'Contact', name, properties: {} }) as unknown as Entity;

  it('(a) merges emails/phones/company/meeting_ids into snake_case properties', async () => {
    const contact = insertEntity('Contact', 'Alice');
    const email = insertEntity('Email', 'alice@x.com', {
      address: 'alice@x.com',
    });
    const phone = insertEntity('Phone', '+14155552671', {
      number: '+14155552671',
    });
    const company = insertEntity('Company', 'Acme');
    const meeting = insertEntity('MeetingId', null, { meeting_id: 'm-1' });

    insertRelation(contact, email, 'has_email', { is_primary: true });
    insertRelation(contact, phone, 'has_phone', { type: 'mobile' });
    insertRelation(contact, company, 'works_at', {
      is_current: true,
      position: 'CTO',
    });
    insertRelation(contact, meeting, 'has_meeting_id', { platform: 'zoom' });

    const result = await service.hydrateContacts([asEntity(contact)]);

    expect(result.success).toBe(true);
    const props = result.data![0].properties as Record<string, any>;
    expect(props.emails).toHaveLength(1);
    expect(props.emails[0].address).toBe('alice@x.com');
    expect(props.phones).toHaveLength(1);
    expect(props.company_id).toBe(company);
    expect(props.company).toBe('Acme');
    expect(props.current_position).toBe('CTO');
    expect(props.meeting_ids).toHaveLength(1);
    expect(props.meeting_ids[0].meeting_id).toBe('m-1');
  });

  it('(a2) works_at position prefers the canonical title key over legacy keys', async () => {
    const contact = insertEntity('Contact', 'Ada');
    const company = insertEntity('Company', 'Rocket Co');

    insertRelation(contact, company, 'works_at', {
      is_current: true,
      title: 'Chief Rocketeer',
      job_title: 'Stale Legacy Title',
    });

    const result = await service.hydrateContacts([asEntity(contact)]);
    const props = result.data![0].properties as Record<string, any>;
    expect(props.current_position).toBe('Chief Rocketeer');

    // Canonical empty-string title falls through to the legacy key.
    const contact2 = insertEntity('Contact', 'Lin');
    const company2 = insertEntity('Company', 'Legacy Co');
    insertRelation(contact2, company2, 'works_at', {
      is_current: true,
      title: '',
      job_title: 'Legacy Engineer',
    });
    const result2 = await service.hydrateContacts([asEntity(contact2)]);
    expect(
      (result2.data![0].properties as Record<string, any>).current_position
    ).toBe('Legacy Engineer');
  });

  it('(b) include flags skip the corresponding relation type', async () => {
    const contact = insertEntity('Contact', 'Bob');
    const email = insertEntity('Email', 'bob@x.com', { address: 'bob@x.com' });
    const phone = insertEntity('Phone', '+14155552671', {
      number: '+14155552671',
    });

    insertRelation(contact, email, 'has_email', { is_primary: true });
    insertRelation(contact, phone, 'has_phone', {});

    const result = await service.hydrateContacts([asEntity(contact)], {
      includeEmails: false,
      includePhones: true,
      includeCompany: false,
      includeMeetingIds: false,
    });

    const props = result.data![0].properties as Record<string, any>;
    expect(props.emails).toBeUndefined();
    expect(props.phones).toHaveLength(1);
  });

  it('(c) works_at only populates company when relation is_current is truthy', async () => {
    const contact = insertEntity('Contact', 'Carol');
    const company = insertEntity('Company', 'NonCurrentCo');

    insertRelation(contact, company, 'works_at', { is_current: false });

    const notCurrent = await service.hydrateContacts([asEntity(contact)]);
    expect(
      (notCurrent.data![0].properties as Record<string, any>).company_id
    ).toBeUndefined();

    // Now with a string 'true'
    const contact2 = insertEntity('Contact', 'Dan');
    const company2 = insertEntity('Company', 'CurrentCo');
    insertRelation(contact2, company2, 'works_at', { is_current: 'true' });

    const current = await service.hydrateContacts([asEntity(contact2)]);
    expect((current.data![0].properties as Record<string, any>).company).toBe(
      'CurrentCo'
    );
  });

  it('(d) gracefulFallback governs error handling', async () => {
    // A db whose prepare always throws, simulating a query failure inside the repo.
    const throwingDb = {
      db: {
        prepare: () => {
          throw new Error('boom');
        },
      },
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => fn(),
    } as unknown as DatabaseService;

    const throwingService = new ContactHydrationService(throwingDb);
    const contact = asEntity('c-err');

    const graceful = await throwingService.hydrateContacts([contact], {
      gracefulFallback: true,
    });
    expect(graceful.success).toBe(true);
    expect(graceful.data).toEqual([contact]);

    const strict = await throwingService.hydrateContacts([contact], {
      gracefulFallback: false,
    });
    expect(strict.success).toBe(false);
    expect(strict.error).toContain('Failed to hydrate contacts');
  });

  it('(e) getContactRelations returns a populated Map and empty Map for []', async () => {
    const contact = insertEntity('Contact', 'Erin');
    const email = insertEntity('Email', 'erin@x.com', {
      address: 'erin@x.com',
    });
    insertRelation(contact, email, 'has_email', { is_primary: true });

    const populated = await service.getContactRelations([contact]);
    expect(populated.success).toBe(true);
    expect(populated.data!.get(contact)?.emails).toHaveLength(1);

    const empty = await service.getContactRelations([]);
    expect(empty.success).toBe(true);
    expect(empty.data!.size).toBe(0);
  });

  it('(f) hydrateContact single-entity delegation returns data[0]', async () => {
    const contact = insertEntity('Contact', 'Frank');
    const email = insertEntity('Email', 'frank@x.com', {
      address: 'frank@x.com',
    });
    insertRelation(contact, email, 'has_email', { is_primary: true });

    const result = await service.hydrateContact(asEntity(contact));
    expect(result.success).toBe(true);
    expect(
      (result.data!.properties as Record<string, any>).emails
    ).toHaveLength(1);
  });
});
