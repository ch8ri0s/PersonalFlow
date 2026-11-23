import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { BlockingKeyRepository } from '../../../src/repositories/BlockingKeyRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';
import type { ContactBlockingKeys } from '../../../src/types/contact-blocking-key';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function makeKeys(
  overrides: Partial<ContactBlockingKeys> = {}
): ContactBlockingKeys {
  return {
    emailNorm: null,
    phoneE164: null,
    nameDm: null,
    companyDomain: null,
    linkedinUrlNorm: null,
    ...overrides,
  };
}

const SCHEMA = `
  CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL
  );

  CREATE TABLE contact_blocking_keys (
    entity_id         TEXT PRIMARY KEY,
    email_norm        TEXT,
    phone_e164        TEXT,
    name_dm           TEXT,
    company_domain    TEXT,
    linkedin_url_norm TEXT,
    updated_at        INTEGER NOT NULL,
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );

  CREATE INDEX idx_cbk_email_norm ON contact_blocking_keys(email_norm);
  CREATE INDEX idx_cbk_phone_e164 ON contact_blocking_keys(phone_e164);
  CREATE INDEX idx_cbk_name_dm ON contact_blocking_keys(name_dm);
  CREATE INDEX idx_cbk_company_domain ON contact_blocking_keys(company_domain);
  CREATE INDEX idx_cbk_linkedin_url_norm ON contact_blocking_keys(linkedin_url_norm);
`;

describe('BlockingKeyRepository', () => {
  let rawDb: Database.Database;
  let repo: BlockingKeyRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(SCHEMA);
    for (const id of ['e1', 'e2', 'e3', 'e4']) {
      rawDb
        .prepare(`INSERT INTO entities (id, type) VALUES (?, 'Contact')`)
        .run(id);
    }
    repo = new BlockingKeyRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('upsert', () => {
    it('inserts a new row for a new entity', () => {
      repo.upsert(
        'e1',
        makeKeys({ emailNorm: 'a@b.com', phoneE164: '+41791234567' })
      );

      const row = rawDb
        .prepare('SELECT * FROM contact_blocking_keys WHERE entity_id = ?')
        .get('e1') as any;
      expect(row).toBeDefined();
      expect(row.email_norm).toBe('a@b.com');
      expect(row.phone_e164).toBe('+41791234567');
      expect(row.name_dm).toBeNull();
    });

    it('updates the row in place on a second upsert for the same entity, not a duplicate row', () => {
      repo.upsert('e1', makeKeys({ emailNorm: 'first@example.com' }));
      repo.upsert('e1', makeKeys({ emailNorm: 'second@example.com' }));

      const rows = rawDb
        .prepare('SELECT * FROM contact_blocking_keys WHERE entity_id = ?')
        .all('e1') as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].email_norm).toBe('second@example.com');
    });
  });

  describe('getByEntity', () => {
    it('returns the keys (camelCase) for an existing entity', () => {
      repo.upsert(
        'e1',
        makeKeys({
          emailNorm: 'a@b.com',
          phoneE164: '+41791234567',
          nameDm: 'JN',
          companyDomain: 'acme',
          linkedinUrlNorm: 'linkedin.com/in/jane',
        })
      );

      const keys = repo.getByEntity('e1');
      expect(keys).toEqual({
        emailNorm: 'a@b.com',
        phoneE164: '+41791234567',
        nameDm: 'JN',
        companyDomain: 'acme',
        linkedinUrlNorm: 'linkedin.com/in/jane',
      });
    });

    it('returns null when no row exists for the entity', () => {
      expect(repo.getByEntity('nope')).toBeNull();
    });
  });

  describe('deleteByEntity', () => {
    it('removes the row for the entity', () => {
      repo.upsert('e1', makeKeys({ emailNorm: 'a@b.com' }));
      repo.deleteByEntity('e1');
      expect(repo.getByEntity('e1')).toBeNull();
    });

    it('is a no-op when no row exists', () => {
      expect(() => repo.deleteByEntity('nope')).not.toThrow();
    });
  });

  describe('getCandidates', () => {
    it('returns other entities sharing a non-null key and excludes self', () => {
      repo.upsert('e1', makeKeys({ emailNorm: 'shared@example.com' }));
      repo.upsert('e2', makeKeys({ emailNorm: 'shared@example.com' }));
      repo.upsert('e3', makeKeys({ emailNorm: 'different@example.com' }));

      const candidates = repo.getCandidates(
        'e1',
        makeKeys({ emailNorm: 'shared@example.com' })
      );

      expect(candidates).toEqual(['e2']);
    });

    it('matches on ANY shared key across different fields (union)', () => {
      repo.upsert('e1', makeKeys({ emailNorm: 'a@b.com' }));
      repo.upsert('e2', makeKeys({ phoneE164: '+41791234567' }));
      repo.upsert('e3', makeKeys({ nameDm: 'JN' }));
      repo.upsert('e4', makeKeys({ companyDomain: 'unrelated' }));

      const candidates = repo.getCandidates(
        'e1',
        makeKeys({
          emailNorm: 'a@b.com',
          phoneE164: '+41791234567',
          nameDm: 'JN',
        })
      );

      expect(candidates.sort()).toEqual(['e2', 'e3']);
    });

    it('deduplicates an entity that matches on multiple keys', () => {
      repo.upsert(
        'e1',
        makeKeys({ emailNorm: 'a@b.com', phoneE164: '+41791234567' })
      );
      repo.upsert(
        'e2',
        makeKeys({ emailNorm: 'a@b.com', phoneE164: '+41791234567' })
      );

      const candidates = repo.getCandidates(
        'e1',
        makeKeys({ emailNorm: 'a@b.com', phoneE164: '+41791234567' })
      );

      expect(candidates).toEqual(['e2']);
    });

    it('returns an empty array when all keys are null', () => {
      repo.upsert('e1', makeKeys());
      repo.upsert('e2', makeKeys({ emailNorm: 'a@b.com' }));

      expect(repo.getCandidates('e1', makeKeys())).toEqual([]);
    });

    it('returns an empty array when no other entity shares any key', () => {
      repo.upsert('e1', makeKeys({ emailNorm: 'a@b.com' }));
      repo.upsert('e2', makeKeys({ emailNorm: 'different@example.com' }));

      expect(
        repo.getCandidates('e1', makeKeys({ emailNorm: 'a@b.com' }))
      ).toEqual([]);
    });
  });

  describe('findCurrentContactProperties (DW-282)', () => {
    let propsDb: Database.Database;
    let propsRepo: BlockingKeyRepository;

    beforeEach(() => {
      propsDb = new Database(':memory:');
      propsDb.exec(`
        CREATE TABLE entities (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          properties TEXT,
          is_current INTEGER NOT NULL DEFAULT 1
        );
      `);
      const insert = propsDb.prepare(
        'INSERT INTO entities (id, type, properties, is_current) VALUES (?, ?, ?, ?)'
      );
      insert.run('c1', 'Contact', '{"first_name":"Ada"}', 1);
      insert.run('c2', 'Contact', null, 1);
      insert.run('c3', 'Contact', '{"first_name":"Old"}', 0);
      insert.run('o1', 'Organization', '{"name":"Acme"}', 1);
      propsRepo = new BlockingKeyRepository(makeDbAccess(propsDb));
    });

    afterEach(() => {
      propsDb.close();
    });

    it('returns the stored properties of a current contact', () => {
      expect(propsRepo.findCurrentContactProperties('c1')).toEqual({
        properties: '{"first_name":"Ada"}',
      });
    });

    it('returns a null-properties row for a contact without properties', () => {
      expect(propsRepo.findCurrentContactProperties('c2')).toEqual({
        properties: null,
      });
    });

    it('returns null for a soft-deleted, non-contact or missing entity', () => {
      expect(propsRepo.findCurrentContactProperties('c3')).toBeNull();
      expect(propsRepo.findCurrentContactProperties('o1')).toBeNull();
      expect(propsRepo.findCurrentContactProperties('missing')).toBeNull();
    });
  });
});
