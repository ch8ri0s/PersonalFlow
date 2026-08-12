// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactListService unit tests (export-drift train).
 *
 * Uses real in-memory SQLite (unmocked better-sqlite3) because the changed
 * behavior lives in the refreshContactCache INSERT..SELECT SQL: the cached
 * `current_position` must read the canonical works_at `$.title` property
 * (CompanyRelationManager) with legacy `$.position` / `$.job_title`
 * fallbacks, and employment currency must come from the relation
 * PROPERTIES (`$.is_current`), not the row soft-delete flag.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { ContactListService } from '../../../../../src/services/kg/contacts/ContactListService';
import { createTransactionEnabledDatabaseWrapper } from '../../../../helpers/facade-factory';

const SCHEMA = `
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT,
    properties JSON DEFAULT '{}',
    confidence REAL DEFAULT 1.0,
    is_current INTEGER DEFAULT 1,
    deleted_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL,
    properties JSON DEFAULT '{}',
    is_current INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE contact_list_cache (
    id TEXT PRIMARY KEY,
    name TEXT,
    first_name TEXT,
    last_name TEXT,
    primary_email TEXT,
    primary_phone TEXT,
    email_count INTEGER DEFAULT 0,
    phone_count INTEGER DEFAULT 0,
    current_company TEXT,
    current_company_id TEXT,
    current_position TEXT,
    linkedin_url TEXT,
    tags TEXT,
    tag_count INTEGER DEFAULT 0,
    last_interaction_date DATETIME,
    last_interaction_type TEXT,
    note_count INTEGER DEFAULT 0,
    meeting_count INTEGER DEFAULT 0,
    confidence REAL DEFAULT 1.0,
    created_at DATETIME,
    cached_at DATETIME
  );
`;

describe('ContactListService', () => {
  let db: Database.Database;
  let service: ContactListService;
  let seq = 0;

  const insertEntity = (
    type: string,
    name: string,
    properties: Record<string, unknown> = {}
  ): string => {
    const id = `e-${seq++}`;
    db.prepare(
      `INSERT INTO entities (id, type, name, properties) VALUES (?, ?, ?, ?)`
    ).run(id, type, name, JSON.stringify(properties));
    return id;
  };

  const insertWorksAt = (
    from: string,
    to: string,
    properties: Record<string, unknown>
  ): void => {
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES (?, ?, ?, 'works_at', ?)`
    ).run(`r-${seq++}`, from, to, JSON.stringify(properties));
  };

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(SCHEMA);
    service = new ContactListService(
      createTransactionEnabledDatabaseWrapper(db)
    );
    // Skip BaseService's async init path; the cache table already exists.
    (service as any).initialized = true;
  });

  afterEach(() => {
    if (db.open) db.close();
    vi.clearAllMocks();
  });

  describe('refreshContactCache — current_position key drift', () => {
    it('prefers the canonical works_at title key over a stale legacy job_title', async () => {
      const contact = insertEntity('Contact', 'Ada', {
        first_name: 'Ada',
        last_name: 'Lovelace',
      });
      const company = insertEntity('Company', 'Rocket Co');
      insertWorksAt(contact, company, {
        is_current: true,
        title: 'Chief Rocketeer',
        job_title: 'Stale Legacy Title',
      });

      const result = await service.refreshContactCache();
      expect(result.success).toBe(true);

      const row = db
        .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
        .get(contact) as any;
      expect(row.current_position).toBe('Chief Rocketeer');
      expect(row.current_company).toBe('Rocket Co');
    });

    it('canonical empty-string title falls through to legacy position, then job_title', async () => {
      const contact = insertEntity('Contact', 'Lin', { first_name: 'Lin' });
      const company = insertEntity('Company', 'Legacy Co');
      insertWorksAt(contact, company, {
        is_current: true,
        title: '',
        position: 'CTO',
      });

      const contact2 = insertEntity('Contact', 'Kim', { first_name: 'Kim' });
      const company2 = insertEntity('Company', 'Import Co');
      insertWorksAt(contact2, company2, {
        is_current: true,
        job_title: 'Imported Engineer',
      });

      const result = await service.refreshContactCache();
      expect(result.success).toBe(true);

      const rows = db
        .prepare('SELECT id, current_position FROM contact_list_cache')
        .all() as Array<{ id: string; current_position: string | null }>;
      const byId = new Map(rows.map((r) => [r.id, r.current_position]));
      expect(byId.get(contact)).toBe('CTO');
      expect(byId.get(contact2)).toBe('Imported Engineer');
    });

    it('past employment (properties.is_current=false, row active) yields no current company/position', async () => {
      const contact = insertEntity('Contact', 'Paula', {
        first_name: 'Paula',
      });
      const company = insertEntity('Company', 'Bygone Industries');
      insertWorksAt(contact, company, {
        is_current: false,
        title: 'Former Analyst',
        end_date: '2022-06-30',
      });

      const result = await service.refreshContactCache();
      expect(result.success).toBe(true);

      const row = db
        .prepare('SELECT * FROM contact_list_cache WHERE id = ?')
        .get(contact) as any;
      expect(row.current_company).toBeNull();
      expect(row.current_position).toBeNull();
    });
  });
});
