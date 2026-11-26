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

  -- DW-340 child keys (20261125120000-add-contact-blocking-key-values).
  CREATE TABLE IF NOT EXISTS contact_blocking_key_values (
    entity_id TEXT NOT NULL,
    kind      TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
    value     TEXT NOT NULL,
    PRIMARY KEY (entity_id, kind, value),
    FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_cbkv_kind_value
    ON contact_blocking_key_values(kind, value);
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

  describe('child email/phone keys (DW-340)', () => {
    const childRows = () =>
      rawDb
        .prepare(
          'SELECT entity_id, kind, value FROM contact_blocking_key_values ORDER BY entity_id, kind, value'
        )
        .all();

    it('stores the precedence value plus every listed email and phone', () => {
      repo.upsert(
        'e1',
        makeKeys({
          emailNorm: 'a@b.com',
          emailNorms: ['b@b.com', 'a@b.com', ''],
          phoneE164: '+41791234567',
        })
      );

      expect(repo.getKeyValues('e1')).toEqual({
        emails: ['a@b.com', 'b@b.com'],
        phones: ['+41791234567'],
      });
    });

    it('replaces (not merges) the child rows on a second upsert', () => {
      repo.upsert('e1', makeKeys({ emailNorms: ['old@b.com', 'keep@b.com'] }));
      repo.upsert('e1', makeKeys({ emailNorms: ['keep@b.com'] }));

      expect(repo.getKeyValues('e1').emails).toEqual(['keep@b.com']);
    });

    it('writes nothing when the child insert fails (same transaction as the parent row)', () => {
      rawDb.exec(`
        CREATE TRIGGER reject_child BEFORE INSERT ON contact_blocking_key_values
        BEGIN SELECT RAISE(ABORT, 'child insert rejected'); END;
      `);

      expect(() =>
        repo.upsert('e1', makeKeys({ emailNorm: 'a@b.com' }))
      ).toThrow(/child insert rejected/);
      expect(repo.getByEntity('e1')).toBeNull();
    });

    it('purgeNonCurrentContactKeys drops the parent and child rows of non-current entities only (DW-299)', () => {
      rawDb.exec(
        'ALTER TABLE entities ADD COLUMN is_current INTEGER NOT NULL DEFAULT 1'
      );
      repo.upsert('e1', makeKeys({ emailNorms: ['live@b.com'] }));
      repo.upsert('e2', makeKeys({ emailNorms: ['gone@b.com'] }));
      repo.upsert('e3', makeKeys({ emailNorms: ['org@b.com'] }));
      rawDb.prepare(`UPDATE entities SET is_current = 0 WHERE id = 'e2'`).run();
      rawDb
        .prepare(`UPDATE entities SET type = 'Organization' WHERE id = 'e3'`)
        .run();

      expect(repo.purgeNonCurrentContactKeys()).toBe(2);

      expect(repo.getByEntity('e1')).not.toBeNull();
      expect(repo.getByEntity('e2')).toBeNull();
      expect(repo.getByEntity('e3')).toBeNull();
      expect(childRows()).toEqual([
        { entity_id: 'e1', kind: 'email', value: 'live@b.com' },
      ]);
      expect(repo.purgeNonCurrentContactKeys()).toBe(0);
    });

    it('deleteByEntity clears the parent row and the child rows', () => {
      repo.upsert('e1', makeKeys({ emailNorms: ['a@b.com'] }));
      repo.upsert('e2', makeKeys({ emailNorms: ['c@b.com'] }));

      repo.deleteByEntity('e1');

      expect(repo.getByEntity('e1')).toBeNull();
      expect(childRows()).toEqual([
        { entity_id: 'e2', kind: 'email', value: 'c@b.com' },
      ]);
    });

    it("finds a merge survivor on the loser's other email (child-table branch)", () => {
      repo.upsert(
        'e1',
        makeKeys({ emailNorm: 'a@b.com', emailNorms: ['a@b.com', 'b@b.com'] })
      );

      expect(
        repo.getCandidates('e2', makeKeys({ emailNorm: 'b@b.com' }))
      ).toEqual(['e1']);
      // ...and a contact whose OTHER email is the survivor's precedence one.
      expect(
        repo.getCandidates(
          'e3',
          makeKeys({ emailNorm: 'x@b.com', emailNorms: ['a@b.com'] })
        )
      ).toEqual(['e1']);
    });

    it('matches a phone only through the phone kind, never an email value', () => {
      repo.upsert('e1', makeKeys({ emailNorms: ['+41791234567'] }));

      expect(
        repo.getCandidates('e2', makeKeys({ phoneE164: '+41791234567' }))
      ).toEqual([]);
    });
  });

  describe('upsertMany (DW-345)', () => {
    const parentRow = (id: string) =>
      rawDb
        .prepare(
          `SELECT entity_id, email_norm, phone_e164, name_dm, company_domain, linkedin_url_norm
             FROM contact_blocking_keys WHERE entity_id = ?`
        )
        .get(id);

    it('writes the same parent and child rows as one upsert per contact', () => {
      const entries = [
        {
          entityId: 'e1',
          keys: makeKeys({
            emailNorm: 'a@b.com',
            emailNorms: ['a@b.com', 'b@b.com'],
            nameDm: 'ANT',
          }),
        },
        {
          entityId: 'e2',
          keys: makeKeys({
            phoneE164: '+41791234567',
            phoneE164s: ['+41791234567', '+41795556677'],
            companyDomain: 'acme',
          }),
        },
      ];
      repo.upsert('e1', makeKeys({ emailNorms: ['stale@b.com'] }));

      repo.upsertMany(entries);
      const batched = entries.map(({ entityId }) => ({
        parent: parentRow(entityId),
        children: repo.getKeyValues(entityId),
      }));
      for (const { entityId, keys } of entries) repo.upsert(entityId, keys);
      const single = entries.map(({ entityId }) => ({
        parent: parentRow(entityId),
        children: repo.getKeyValues(entityId),
      }));

      expect(batched).toEqual(single);
      expect(batched[0].children.emails).toEqual(['a@b.com', 'b@b.com']);
    });

    it('removes the parent and child rows of the removed ids in the same call', () => {
      repo.upsert('e3', makeKeys({ emailNorm: 'gone@b.com' }));

      repo.upsertMany(
        [{ entityId: 'e1', keys: makeKeys({ nameDm: 'X' }) }],
        ['e3']
      );

      expect(repo.getByEntity('e1')).not.toBeNull();
      expect(repo.getByEntity('e3')).toBeNull();
      expect(repo.getKeyValues('e3').emails).toEqual([]);
    });

    it('removal wins for an id listed both as an entry and as removed', () => {
      repo.upsert('e3', makeKeys({ emailNorm: 'gone@b.com' }));

      repo.upsertMany(
        [
          { entityId: 'e1', keys: makeKeys({ emailNorm: 'a@b.com' }) },
          { entityId: 'e3', keys: makeKeys({ emailNorm: 'new@b.com' }) },
        ],
        ['e3']
      );

      expect(repo.getByEntity('e1')?.emailNorm).toBe('a@b.com');
      expect(repo.getByEntity('e3')).toBeNull();
      expect(repo.getKeyValues('e3').emails).toEqual([]);
    });

    it('removes rows on a removal-only batch', () => {
      repo.upsert('e3', makeKeys({ emailNorm: 'gone@b.com' }));

      repo.upsertMany([], ['e3']);

      expect(repo.getByEntity('e3')).toBeNull();
      expect(repo.getKeyValues('e3').emails).toEqual([]);
    });

    it('rolls the whole batch back when one contact fails, leaving no transaction open', () => {
      repo.upsert('e3', makeKeys({ emailNorm: 'kept@b.com' }));
      rawDb.exec(`
        CREATE TRIGGER reject_e2 BEFORE INSERT ON contact_blocking_key_values
        WHEN NEW.entity_id = 'e2'
        BEGIN SELECT RAISE(ABORT, 'e2 rejected'); END;
      `);

      expect(() =>
        repo.upsertMany(
          [
            { entityId: 'e1', keys: makeKeys({ emailNorm: 'a@b.com' }) },
            { entityId: 'e2', keys: makeKeys({ emailNorm: 'b@b.com' }) },
          ],
          ['e3']
        )
      ).toThrow(/e2 rejected/);
      expect(rawDb.inTransaction).toBe(false);
      expect(repo.getByEntity('e1')).toBeNull();
      expect(repo.getByEntity('e2')).toBeNull();
      expect(repo.getByEntity('e3')?.emailNorm).toBe('kept@b.com');
    });

    it('opens no transaction for an empty batch', () => {
      const access = makeDbAccess(rawDb);
      const withTransaction = vi.spyOn(access, 'withTransaction');

      try {
        new BlockingKeyRepository(access).upsertMany([]);

        expect(withTransaction).not.toHaveBeenCalled();
      } finally {
        withTransaction.mockRestore();
      }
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

    it('orders strong-key candidates (email/phone/LinkedIn) before name/company-only ones (DW-340 cap)', () => {
      // Ids sort e1 < e2 < e3 < e4, so a plain id order would put the
      // name-only e2 and company-only e3 before the email match e4.
      repo.upsert('e2', makeKeys({ nameDm: 'JN' }));
      repo.upsert('e3', makeKeys({ companyDomain: 'acme' }));
      repo.upsert('e4', makeKeys({ nameDm: 'JN', emailNorms: ['a@b.com'] }));
      repo.upsert('e1', makeKeys({ linkedinUrlNorm: 'linkedin.com/in/x' }));
      // Parent-column-only matches (no child rows, keyed before DW-340):
      // their email_norm / phone_e164 branches are strong too.
      for (const [id, column, value] of [
        ['e5', 'email_norm', 'a@b.com'],
        ['e6', 'phone_e164', '+41791234567'],
      ]) {
        rawDb
          .prepare(`INSERT INTO entities (id, type) VALUES (?, 'Contact')`)
          .run(id);
        rawDb
          .prepare(
            `INSERT INTO contact_blocking_keys (entity_id, ${column}, updated_at) VALUES (?, ?, 0)`
          )
          .run(id, value);
      }

      const candidates = repo.getCandidates(
        'self',
        makeKeys({
          emailNorm: 'a@b.com',
          phoneE164: '+41791234567',
          nameDm: 'JN',
          companyDomain: 'acme',
          linkedinUrlNorm: 'linkedin.com/in/x',
        })
      );

      expect(candidates).toEqual(['e1', 'e4', 'e5', 'e6', 'e2', 'e3']);
    });

    it('binds the child kind as a parameter and caps child values per kind', () => {
      const cap = BlockingKeyRepository.MAX_CHILD_VALUES_PER_KIND;
      const emails = Array.from({ length: cap + 50 }, (_, i) => `m${i}@b.com`);
      const phones = Array.from({ length: cap + 50 }, (_, i) => `+4179${i}`);

      const query = repo.buildCandidateQuery(
        'e1',
        makeKeys({
          emailNorm: 'm0@b.com',
          emailNorms: emails,
          phoneE164s: phones,
        })
      )!;

      expect(query.sql).not.toMatch(/kind = '/);
      const childBranches = query.sql.match(/contact_blocking_key_values/g);
      expect(childBranches).toHaveLength(cap * 2);
      expect(query.params.filter((p) => p === 'email')).toHaveLength(cap);
      expect(query.params.filter((p) => p === 'phone')).toHaveLength(cap);
      // The capped query still runs (below SQLite's compound-SELECT limit).
      repo.upsert('e2', makeKeys({ emailNorms: [`m${cap - 1}@b.com`] }));
      expect(
        repo.getCandidates(
          'e1',
          makeKeys({
            emailNorm: 'm0@b.com',
            emailNorms: emails,
            phoneE164s: phones,
          })
        )
      ).toEqual(['e2']);
    });

    it('returns null from buildCandidateQuery when no key is usable', () => {
      expect(
        repo.buildCandidateQuery('e1', makeKeys({ emailNorms: [''] }))
      ).toBeNull();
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

    it('reads many current contacts at once, past one IN-list chunk (DW-300)', () => {
      const filler = Array.from({ length: 600 }, (_, i) => `none-${i}`);

      const batch = propsRepo.findCurrentContactPropertiesBatch([
        ...filler,
        'c1',
        'c2',
        'c3',
        'o1',
      ]);

      expect([...batch.entries()]).toEqual([
        ['c1', '{"first_name":"Ada"}'],
        ['c2', null],
      ]);
      expect(propsRepo.findCurrentContactPropertiesBatch([]).size).toBe(0);
    });

    it('pages current contact ids after a cursor, in id order (DW-299)', () => {
      propsDb
        .prepare(
          "INSERT INTO entities (id, type, properties, is_current) VALUES ('c0', 'Contact', null, 1)"
        )
        .run();

      expect(propsRepo.findCurrentContactIdsAfter('', 2)).toEqual(['c0', 'c1']);
      expect(propsRepo.findCurrentContactIdsAfter('c1', 2)).toEqual(['c2']);
      expect(propsRepo.findCurrentContactIdsAfter('c2', 2)).toEqual([]);
    });
  });
});
