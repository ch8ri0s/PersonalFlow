// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-282 — the production BlockingKeyService wiring reads every stored-state
 * source: a contact whose email lives only in a source record (Apple engine
 * shape) or only in an Email entity still gets `email_norm`. Real SQLite.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { createStoredStateBlockingKeyService } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { rekeyContacts } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/rekeyContacts';
import { BlockingKeyRepository } from '../../../../../../../src/repositories/BlockingKeyRepository';
import { ContactSourceRecordRepository } from '../../../../../../../src/repositories/ContactSourceRecordRepository';
import type { IDatabaseAccess } from '../../../../../../../src/types/IDatabaseAccess';
import { KG_SCHEMA } from '../../../../../../setup/testSchema';
import { up as upContactBlockingKeys } from '../../../../../../../src/database/migrations/20260709000000-add-contact-blocking-keys';
import { up as upContactBlockingKeyValues } from '../../../../../../../src/database/migrations/20261125120000-add-contact-blocking-key-values';
import { up as upContactSourceRecords } from '../../../../../../../src/database/migrations/20260707000000-add-contact-source-records';
import { up as upSourceOnContactSourceRecords } from '../../../../../../../src/database/migrations/20260920000000-add-source-to-contact-source-records';

describe('createStoredStateBlockingKeyService (DW-282)', () => {
  let db: Database.Database;
  let access: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');
    db.exec(KG_SCHEMA);
    await upContactBlockingKeys(db as never);
    upContactBlockingKeyValues(db as never);
    await upContactSourceRecords(db as never);
    await upSourceOnContactSourceRecords(db as never);
    access = {
      db,
      all: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).all(...params),
      get: async (sql: string, params: unknown[] = []) =>
        db.prepare(sql).get(...params),
      prepare: (sql: string) => db.prepare(sql),
      withTransaction: <T>(fn: () => T): T => db.transaction(fn)(),
    } as unknown as IDatabaseAccess;
  });

  afterEach(() => {
    db.close();
    vi.restoreAllMocks();
  });

  function seedEntity(id: string, type: string, props: object): void {
    db.prepare(
      `INSERT INTO entities (id, type, name, properties, is_current)
       VALUES (?, ?, ?, ?, 1)`
    ).run(id, type, id, JSON.stringify(props));
  }

  const emailKeyOf = (id: string) =>
    new BlockingKeyRepository(access).getByEntity(id)?.emailNorm;

  it('keys an email that exists only in a source record', () => {
    seedEntity('apple-1', 'Contact', { first_name: 'Ada' });
    new ContactSourceRecordRepository(access).upsert(
      {
        entityId: 'apple-1',
        connector: 'apple',
        source: 'apple',
        remoteId: 'ABC:ABPerson',
        payload: {
          first_name: 'Ada',
          methods: [{ method_type: 'email', value: 'ada@apple.ch' }],
        },
        provenance: {},
        observedAt: Date.now(),
      },
      'apple'
    );

    expect(
      createStoredStateBlockingKeyService(access).recomputeForEntity('apple-1')
    ).toBe(true);
    expect(emailKeyOf('apple-1')).toBe('ada@apple.ch');
  });

  it('ignores a tombstoned source record (DW-339)', () => {
    seedEntity('apple-2', 'Contact', { first_name: 'Ada' });
    new ContactSourceRecordRepository(access).upsert(
      {
        entityId: 'apple-2',
        connector: 'apple',
        source: 'apple',
        remoteId: 'DEF:ABPerson',
        payload: {
          methods: [{ method_type: 'email', value: 'deleted@apple.ch' }],
        },
        provenance: { deleted: true },
        observedAt: Date.now(),
      },
      'apple'
    );

    createStoredStateBlockingKeyService(access).recomputeForEntity('apple-2');

    expect(emailKeyOf('apple-2')).toBeNull();
  });

  it('keys the primary Email entity over a stale properties email (DW-298)', () => {
    seedEntity('c2', 'Contact', { email: 'old@navy.ch' });
    seedEntity('e2', 'Email', { address: 'new@navy.ch' });
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r2', 'c2', 'e2', 'has_email', '{"is_primary":true}')`
    ).run();

    createStoredStateBlockingKeyService(access).recomputeForEntity('c2');

    expect(emailKeyOf('c2')).toBe('new@navy.ch');
  });

  it('keys an email that exists only as an Email entity', () => {
    seedEntity('c1', 'Contact', { first_name: 'Grace' });
    seedEntity('e1', 'Email', { address: 'grace@navy.ch' });
    db.prepare(
      `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
       VALUES ('r1', 'c1', 'e1', 'has_email', '{"is_primary":true}')`
    ).run();

    createStoredStateBlockingKeyService(access).recomputeForEntity('c1');

    expect(emailKeyOf('c1')).toBe('grace@navy.ch');
  });
  describe('recomputeForEntities (DW-345)', () => {
    function relate(options: {
      id: string;
      contact: string;
      target: string;
      type: 'has_email' | 'has_phone';
      primary: boolean;
      createdAt: string;
    }): void {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(
        options.id,
        options.contact,
        options.target,
        options.type,
        JSON.stringify(options.primary ? { is_primary: true } : {}),
        options.createdAt
      );
    }

    function sourceRecord(
      entityId: string,
      remoteId: string,
      emails: string[],
      deleted = false
    ): void {
      new ContactSourceRecordRepository(access).upsert(
        {
          entityId,
          connector: 'apple',
          source: 'apple',
          remoteId,
          payload: {
            methods: emails.map((value) => ({ method_type: 'email', value })),
          },
          provenance: deleted ? { deleted: true } : {},
          observedAt: Date.now(),
        },
        'apple'
      );
    }

    /** Mixed stored states, one per precedence branch. */
    function seedMixedContacts(): string[] {
      // Properties only.
      seedEntity('p-props', 'Contact', {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'Ada+x@Example.com',
        emails: ['ada.other@example.com'],
        phone: '079 123 45 67',
        company: 'Analytical Engines SA',
        linkedin_url: 'https://www.linkedin.com/in/ada/',
      });
      // A primary Email entity over a stale properties email, plus an
      // unflagged second one and a phone entity.
      seedEntity('p-primary', 'Contact', {
        first_name: 'Grace',
        email: 'stale@navy.ch',
      });
      seedEntity('e-primary', 'Email', { address: 'grace@navy.ch' });
      seedEntity('e-other', 'Email', { address: 'hopper@navy.ch' });
      seedEntity('ph-primary', 'Phone', { number: '+41 79 555 66 77' });
      relate({
        id: 'r-p1',
        contact: 'p-primary',
        target: 'e-primary',
        type: 'has_email',
        primary: true,
        createdAt: '2026-01-02 00:00:00',
      });
      relate({
        id: 'r-p2',
        contact: 'p-primary',
        target: 'e-other',
        type: 'has_email',
        primary: false,
        createdAt: '2026-01-01 00:00:00',
      });
      relate({
        id: 'r-p3',
        contact: 'p-primary',
        target: 'ph-primary',
        type: 'has_phone',
        primary: true,
        createdAt: '2026-01-01 00:00:00',
      });
      // Several primary Email entities: the oldest relation wins.
      seedEntity('p-several', 'Contact', { first_name: 'Katherine' });
      seedEntity('e-newer', 'Email', { address: 'newer@nasa.gov' });
      seedEntity('e-older', 'Email', { address: 'older@nasa.gov' });
      relate({
        id: 'r-s1',
        contact: 'p-several',
        target: 'e-newer',
        type: 'has_email',
        primary: true,
        createdAt: '2026-03-01 00:00:00',
      });
      relate({
        id: 'r-s2',
        contact: 'p-several',
        target: 'e-older',
        type: 'has_email',
        primary: true,
        createdAt: '2026-02-01 00:00:00',
      });
      // Source-record only, two live records with different emails.
      seedEntity('p-source', 'Contact', { first_name: 'Mary' });
      sourceRecord('p-source', 'MJ-1:ABPerson', ['mary@apple.ch']);
      sourceRecord('p-source', 'MJ-2:ABPerson', ['jackson@apple.ch']);
      // Records are read oldest first (ORDER BY entity_id, created_at, id).
      db.prepare(
        `UPDATE contact_source_records SET created_at = CASE remote_id
           WHEN 'MJ-1:ABPerson' THEN 100 ELSE 200 END
          WHERE entity_id = 'p-source'`
      ).run();
      // A tombstoned source record next to a live one.
      seedEntity('p-tomb', 'Contact', { first_name: 'Dorothy' });
      sourceRecord('p-tomb', 'DV-1:ABPerson', ['deleted@apple.ch'], true);
      sourceRecord('p-tomb', 'DV-2:ABPerson', ['live@apple.ch']);
      // Not a current Contact any more (merged-away loser), plus a missing id.
      seedEntity('p-gone', 'Contact', { email: 'gone@x.ch' });
      db.prepare(
        `UPDATE entities SET is_current = 0 WHERE id = 'p-gone'`
      ).run();
      return [
        'p-props',
        'p-primary',
        'p-several',
        'p-source',
        'p-tomb',
        'p-gone',
        'p-missing',
      ];
    }

    /** Stale key rows every contact starts from (replace-not-merge check). */
    function seedStaleKeys(ids: readonly string[]): void {
      db.exec(
        'DELETE FROM contact_blocking_key_values; DELETE FROM contact_blocking_keys;'
      );
      for (const id of ids) {
        if (id === 'p-missing') continue;
        db.prepare(
          `INSERT INTO contact_blocking_keys (entity_id, email_norm, name_dm, updated_at)
           VALUES (?, 'stale@old.ch', 'STL', 0)`
        ).run(id);
        db.prepare(
          `INSERT INTO contact_blocking_key_values (entity_id, kind, value)
           VALUES (?, 'email', 'stale@old.ch')`
        ).run(id);
      }
    }

    function keyRows() {
      return {
        parents: db
          .prepare(
            `SELECT entity_id, email_norm, phone_e164, name_dm, company_domain, linkedin_url_norm
               FROM contact_blocking_keys ORDER BY entity_id`
          )
          .all(),
        children: db
          .prepare(
            `SELECT entity_id, kind, value FROM contact_blocking_key_values
              ORDER BY entity_id, kind, value`
          )
          .all(),
      };
    }

    it('writes the same parent and child rows as the per-contact path over mixed contacts', () => {
      const ids = seedMixedContacts();
      const service = createStoredStateBlockingKeyService(access);

      seedStaleKeys(ids);
      for (const id of ids) {
        if (!service.recomputeForEntity(id)) service.removeForEntity(id);
      }
      const perContact = keyRows();

      seedStaleKeys(ids);
      const result = service.recomputeForEntities(ids);
      const batched = keyRows();

      expect(batched).toEqual(perContact);
      expect(result).toEqual({
        rekeyed: ['p-props', 'p-primary', 'p-several', 'p-source', 'p-tomb'],
        removed: ['p-gone', 'p-missing'],
      });
      // The branches really were exercised.
      const parent = (id: string) =>
        new BlockingKeyRepository(access).getByEntity(id);
      expect(parent('p-primary')?.emailNorm).toBe('grace@navy.ch');
      expect(parent('p-several')?.emailNorm).toBe('older@nasa.gov');
      expect(parent('p-source')?.emailNorm).toBe('mary@apple.ch');
      expect(parent('p-tomb')?.emailNorm).toBe('live@apple.ch');
      expect(parent('p-gone')).toBeNull();
      expect(
        new BlockingKeyRepository(access).getKeyValues('p-tomb').emails
      ).toEqual(['live@apple.ch']);
    });

    it('rekeyContacts: a contact whose write throws in the batch fails alone, the others are re-keyed', () => {
      for (const id of ['k1', 'bad', 'k2']) {
        seedEntity(id, 'Contact', { email: `${id}@x.ch` });
      }
      db.exec(`
        CREATE TRIGGER reject_bad BEFORE INSERT ON contact_blocking_key_values
        WHEN NEW.entity_id = 'bad'
        BEGIN SELECT RAISE(ABORT, 'bad contact'); END;
      `);
      const failed: string[] = [];

      const ok = rekeyContacts(
        createStoredStateBlockingKeyService(access),
        ['k1', 'bad', 'k2'],
        'test',
        failed
      );

      expect(ok).toBe(2);
      expect(failed).toEqual(['bad']);
      expect(db.inTransaction).toBe(false);
      expect(emailKeyOf('k1')).toBe('k1@x.ch');
      expect(emailKeyOf('k2')).toBe('k2@x.ch');
      expect(emailKeyOf('bad')).toBeUndefined();
    });
  });

  describe('company / LinkedIn from live source records (DW-346)', () => {
    const LINKEDIN = 'https://www.linkedin.com/in/ada-lovelace/';

    function appleRecord(options: {
      entityId: string;
      remoteId: string;
      payload: Record<string, unknown>;
      deleted?: boolean;
      createdAt?: number;
    }): void {
      new ContactSourceRecordRepository(access).upsert(
        {
          entityId: options.entityId,
          connector: 'apple',
          source: 'apple',
          remoteId: options.remoteId,
          payload: options.payload,
          provenance: options.deleted ? { deleted: true } : {},
          observedAt: Date.now(),
        },
        'apple'
      );
      if (options.createdAt !== undefined) {
        db.prepare(
          `UPDATE contact_source_records SET created_at = ? WHERE remote_id = ?`
        ).run(options.createdAt, options.remoteId);
      }
    }

    /** The Apple engine shape: `organization` + a `social` method. */
    const applePayload = (organization: string, social: string[]) => ({
      first_name: 'Ada',
      organization,
      methods: social.map((value) => ({ method_type: 'social', value })),
    });

    const parentOf = (id: string) =>
      new BlockingKeyRepository(access).getByEntity(id);

    it('keys an Apple-payload-only organization and LinkedIn social url, batch and single path alike', () => {
      seedEntity('apple-only', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'apple-only',
        remoteId: 'AL-1:ABPerson',
        payload: applePayload('Analytical Engines SA', [
          'https://twitter.com/ada',
          LINKEDIN,
        ]),
      });
      const service = createStoredStateBlockingKeyService(access);

      expect(service.recomputeForEntity('apple-only')).toBe(true);
      const single = parentOf('apple-only');
      expect(single?.companyDomain).toBe('analytical engines');
      expect(single?.linkedinUrlNorm).toBe('linkedin.com/in/ada-lovelace');

      db.exec(
        'DELETE FROM contact_blocking_key_values; DELETE FROM contact_blocking_keys;'
      );
      service.recomputeForEntities(['apple-only']);
      expect(parentOf('apple-only')).toEqual(single);
      expect(
        service.loadStoredFieldsBatch(['apple-only']).get('apple-only')
      ).toEqual(service.loadStoredFields('apple-only'));
    });

    it('reads the creation shape (`company`, `linkedin_url`) too', () => {
      seedEntity('created', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'created',
        remoteId: 'CR-1',
        payload: { company: 'Analytical Engines SA', linkedin_url: LINKEDIN },
      });

      const fields =
        createStoredStateBlockingKeyService(access).loadStoredFields('created');

      expect(fields?.company).toBe('Analytical Engines SA');
      expect(fields?.linkedin_url).toBe(LINKEDIN);
    });

    it('ignores a social url that is not a LinkedIn profile', () => {
      seedEntity('no-li', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'no-li',
        remoteId: 'NL-1:ABPerson',
        payload: applePayload('Analytical Engines SA', [
          'https://twitter.com/ada',
          'https://www.linkedin.com/company/analytical-engines/',
        ]),
      });

      createStoredStateBlockingKeyService(access).recomputeForEntity('no-li');

      expect(parentOf('no-li')?.linkedinUrlNorm).toBeNull();
      expect(parentOf('no-li')?.companyDomain).toBe('analytical engines');
    });

    it('a properties value beats the source value', () => {
      seedEntity('props-win', 'Contact', {
        first_name: 'Ada',
        company: 'Babbage Ltd',
        linkedin_url: 'https://linkedin.com/in/ada-props',
      });
      appleRecord({
        entityId: 'props-win',
        remoteId: 'PW-1:ABPerson',
        payload: applePayload('Analytical Engines SA', [LINKEDIN]),
      });

      createStoredStateBlockingKeyService(access).recomputeForEntity(
        'props-win'
      );

      expect(parentOf('props-win')?.companyDomain).toBe('babbage');
      expect(parentOf('props-win')?.linkedinUrlNorm).toBe(
        'linkedin.com/in/ada-props'
      );
    });

    it('a blank properties value falls through to the source value', () => {
      seedEntity('props-blank', 'Contact', {
        first_name: 'Ada',
        company: '  ',
        linkedin_url: '',
      });
      appleRecord({
        entityId: 'props-blank',
        remoteId: 'PB-1:ABPerson',
        payload: applePayload('Analytical Engines SA', [LINKEDIN]),
      });

      createStoredStateBlockingKeyService(access).recomputeForEntity(
        'props-blank'
      );

      expect(parentOf('props-blank')?.companyDomain).toBe('analytical engines');
      expect(parentOf('props-blank')?.linkedinUrlNorm).toBe(
        'linkedin.com/in/ada-lovelace'
      );
    });

    it('a junk properties LinkedIn value falls through to the source profile url', () => {
      for (const [id, junk] of [
        ['junk-na', 'n/a'],
        [
          'junk-company',
          'https://www.linkedin.com/company/analytical-engines/',
        ],
      ]) {
        seedEntity(id, 'Contact', { first_name: 'Ada', linkedin_url: junk });
        appleRecord({
          entityId: id,
          remoteId: `${id}:ABPerson`,
          payload: applePayload('Analytical Engines SA', [LINKEDIN]),
        });
      }
      seedEntity('junk-alone', 'Contact', {
        first_name: 'Ada',
        linkedin_url: 'n/a',
      });
      const service = createStoredStateBlockingKeyService(access);

      service.recomputeForEntities(['junk-na', 'junk-company', 'junk-alone']);

      expect(parentOf('junk-na')?.linkedinUrlNorm).toBe(
        'linkedin.com/in/ada-lovelace'
      );
      expect(parentOf('junk-company')?.linkedinUrlNorm).toBe(
        'linkedin.com/in/ada-lovelace'
      );
      // No source value: the raw property stays, as before Lot W.
      expect(service.loadStoredFields('junk-alone')?.linkedin_url).toBe('n/a');
    });

    it('skips a non-profile direct payload linkedin_url for a methods[] profile url', () => {
      seedEntity('direct-junk', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'direct-junk',
        remoteId: 'DJ-1',
        payload: {
          linkedin_url: 'https://www.linkedin.com/company/analytical-engines/',
          methods: [{ method_type: 'social', value: LINKEDIN }],
        },
      });

      const fields =
        createStoredStateBlockingKeyService(access).loadStoredFields(
          'direct-junk'
        );

      expect(fields?.linkedin_url).toBe(LINKEDIN);
    });

    it("ignores a tombstoned record's values, even when it is the oldest", () => {
      seedEntity('tomb', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'tomb',
        remoteId: 'TB-1:ABPerson',
        payload: applePayload('Deleted Corp', [
          'https://linkedin.com/in/deleted',
        ]),
        deleted: true,
        createdAt: 100,
      });
      seedEntity('tomb-only', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'tomb-only',
        remoteId: 'TO-1:ABPerson',
        payload: applePayload('Deleted Corp', [
          'https://linkedin.com/in/deleted',
        ]),
        deleted: true,
      });
      appleRecord({
        entityId: 'tomb',
        remoteId: 'TB-2:ABPerson',
        payload: applePayload('Analytical Engines SA', [LINKEDIN]),
        createdAt: 200,
      });
      const service = createStoredStateBlockingKeyService(access);

      service.recomputeForEntities(['tomb', 'tomb-only']);

      expect(parentOf('tomb')?.companyDomain).toBe('analytical engines');
      expect(parentOf('tomb')?.linkedinUrlNorm).toBe(
        'linkedin.com/in/ada-lovelace'
      );
      expect(parentOf('tomb-only')?.companyDomain).toBeNull();
      expect(parentOf('tomb-only')?.linkedinUrlNorm).toBeNull();
      expect(service.loadStoredFields('tomb')?.company).toBe(
        'Analytical Engines SA'
      );
    });

    it('takes the oldest live record that has a value, in both paths', () => {
      seedEntity('two', 'Contact', { first_name: 'Ada' });
      appleRecord({
        entityId: 'two',
        remoteId: 'TW-2:ABPerson',
        payload: applePayload('Newer SA', ['https://linkedin.com/in/newer']),
        createdAt: 300,
      });
      appleRecord({
        entityId: 'two',
        remoteId: 'TW-0:ABPerson',
        payload: { first_name: 'Ada' },
        createdAt: 100,
      });
      appleRecord({
        entityId: 'two',
        remoteId: 'TW-1:ABPerson',
        payload: applePayload('Older SA', ['https://linkedin.com/in/older']),
        createdAt: 200,
      });
      const service = createStoredStateBlockingKeyService(access);

      const single = service.loadStoredFields('two');
      const batch = service.loadStoredFieldsBatch(['two']).get('two');

      expect(single?.company).toBe('Older SA');
      expect(single?.linkedin_url).toBe('https://linkedin.com/in/older');
      expect(batch).toEqual(single);
    });
  });
});
