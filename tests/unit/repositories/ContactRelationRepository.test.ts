/**
 * ContactRelationRepository Unit Tests
 *
 * Covers the read-only hydration-row fetch that ContactHydrationService now
 * routes through instead of a raw db.prepare(). Uses a real in-memory SQLite
 * database (vi.unmock('better-sqlite3')).
 *
 * The schema here includes the `deleted_at` column on both entities and
 * relations because the repository's WHERE clause filters on them.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactRelationRepository } from '../../../src/repositories/ContactRelationRepository';
import type { DatabaseService } from '../../../src/types/services';

describe('ContactRelationRepository', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: ContactRelationRepository;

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

    repository = new ContactRelationRepository(dbService);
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

  let entitySeq = 0;
  const createEntity = (
    type: string,
    name: string | null,
    properties: Record<string, unknown> = {},
    opts: { isCurrent?: number; deletedAt?: string | null } = {}
  ): string => {
    const id = `entity-${entitySeq++}`;
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(
      id,
      type,
      name,
      JSON.stringify(properties),
      opts.isCurrent ?? 1,
      opts.deletedAt ?? null
    );
    return id;
  };

  let relSeq = 0;
  const createRelation = (
    from: string,
    to: string,
    relationType: string,
    properties: Record<string, unknown> = {},
    opts: { deletedAt?: string | null; createdAt?: string } = {}
  ): string => {
    const id = `rel-${relSeq++}`;
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))`
    ).run(
      id,
      from,
      to,
      relationType,
      JSON.stringify(properties),
      opts.deletedAt ?? null,
      opts.createdAt ?? '2024-01-01'
    );
    return id;
  };

  // Helper that inserts a relation with an explicit ISO created_at value.
  const createRelationAt = (
    from: string,
    to: string,
    relationType: string,
    createdAt: string,
    properties: Record<string, unknown> = {}
  ): string => {
    const id = `rel-${relSeq++}`;
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, deleted_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, datetime('now'))`
    ).run(id, from, to, relationType, JSON.stringify(properties), createdAt);
    return id;
  };

  it('(1) returns all relation types for a contact mapped to HydrationRow shape', () => {
    const contact = createEntity('Contact', 'Alice');
    const email = createEntity('Email', 'alice@x.com', {
      address: 'alice@x.com',
    });
    const phone = createEntity('Phone', '+1 415 555 2671', {
      number: '+14155552671',
    });
    const company = createEntity('Company', 'Acme');
    const meeting = createEntity('MeetingId', null, { meeting_id: 'abc-123' });

    createRelationAt(contact, email, 'has_email', '2024-01-01', {
      is_primary: true,
    });
    createRelationAt(contact, phone, 'has_phone', '2024-01-01', {
      type: 'mobile',
    });
    createRelationAt(contact, company, 'works_at', '2024-01-01', {
      is_current: true,
    });
    createRelationAt(contact, meeting, 'has_meeting_id', '2024-01-01', {
      platform: 'zoom',
    });

    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ['has_email', 'has_phone', 'works_at', 'has_meeting_id']
    );

    expect(rows).toHaveLength(4);
    const emailRow = rows.find((r) => r.relation_type === 'has_email')!;
    expect(emailRow.contact_id).toBe(contact);
    expect(emailRow.entity_id).toBe(email);
    expect(emailRow.entity_name).toBe('alice@x.com');
    expect(JSON.parse(emailRow.relation_properties!).is_primary).toBe(true);
    expect(JSON.parse(emailRow.entity_properties!).address).toBe('alice@x.com');
  });

  it('(2) filters by relationTypes — passing only has_email returns only email rows', () => {
    const contact = createEntity('Contact', 'Bob');
    const email = createEntity('Email', 'bob@x.com', { address: 'bob@x.com' });
    const phone = createEntity('Phone', '+14155552671', {
      number: '+14155552671',
    });

    createRelationAt(contact, email, 'has_email', '2024-01-01');
    createRelationAt(contact, phone, 'has_phone', '2024-01-01');

    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ['has_email']
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].relation_type).toBe('has_email');
  });

  it('(3) excludes rows where the relation is soft-deleted', () => {
    const contact = createEntity('Contact', 'Carol');
    const email = createEntity('Email', 'carol@x.com', {
      address: 'carol@x.com',
    });

    createRelation(
      contact,
      email,
      'has_email',
      {},
      {
        deletedAt: '2024-01-01 00:00:00',
        createdAt: '2024-01-01',
      }
    );

    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ['has_email']
    );
    expect(rows).toHaveLength(0);
  });

  it('(4) excludes rows where the entity is non-current or soft-deleted', () => {
    const contact = createEntity('Contact', 'Dave');
    const deletedEmail = createEntity(
      'Email',
      'deleted@x.com',
      { address: 'deleted@x.com' },
      { deletedAt: '2024-01-01 00:00:00' }
    );
    const oldEmail = createEntity(
      'Email',
      'old@x.com',
      { address: 'old@x.com' },
      { isCurrent: 0 }
    );

    createRelationAt(contact, deletedEmail, 'has_email', '2024-01-01');
    createRelationAt(contact, oldEmail, 'has_email', '2024-01-02');

    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ['has_email']
    );
    expect(rows).toHaveLength(0);
  });

  it('(5) orders by from_entity_id, relation_type, created_at DESC', () => {
    const contact = createEntity('Contact', 'Erin');
    const oldCompany = createEntity('Company', 'OldCo');
    const newCompany = createEntity('Company', 'NewCo');

    createRelationAt(contact, oldCompany, 'works_at', '2020-01-01', {
      is_current: true,
    });
    createRelationAt(contact, newCompany, 'works_at', '2024-01-01', {
      is_current: true,
    });

    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ['works_at']
    );

    expect(rows).toHaveLength(2);
    // created_at DESC => newest first
    expect(rows[0].entity_id).toBe(newCompany);
    expect(rows[1].entity_id).toBe(oldCompany);
  });

  it('(6) returns [] without throwing for empty contactIds or empty relationTypes', () => {
    const contact = createEntity('Contact', 'Frank');
    const email = createEntity('Email', 'frank@x.com', {
      address: 'frank@x.com',
    });
    createRelationAt(contact, email, 'has_email', '2024-01-01');

    expect(repository.findHydrationRowsForContacts([], ['has_email'])).toEqual(
      []
    );
    expect(repository.findHydrationRowsForContacts([contact], [])).toEqual([]);
  });

  it('(7) injection-safety — a quote-containing relation_type is bound as a param', () => {
    const contact = createEntity('Contact', 'Grace');
    const email = createEntity('Email', 'grace@x.com', {
      address: 'grace@x.com',
    });
    createRelationAt(contact, email, 'has_email', '2024-01-01');

    // A malicious type string is treated as a literal value, matches nothing,
    // and does not break the query.
    const rows = repository.findHydrationRowsForContacts(
      [contact],
      ["has_email' OR '1'='1"]
    );
    expect(rows).toEqual([]);

    // And the legitimate data is still reachable with the correct type.
    const ok = repository.findHydrationRowsForContacts(
      [contact],
      ['has_email']
    );
    expect(ok).toHaveLength(1);
  });

  it('throws NOT_SUPPORTED for unsupported CRUD members', async () => {
    await expect(repository.create()).rejects.toThrow(/not supported/);
    await expect(repository.findById()).rejects.toThrow(/not supported/);
    await expect(repository.delete()).rejects.toThrow(/not supported/);
  });
});
