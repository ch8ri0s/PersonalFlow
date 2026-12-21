// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactPhoneRepository (Story 90.4): the phone-search read path on real
 * SQLite. Soft-delete, direction, JSON-guard and agent-scope filters are SQL
 * semantics a mocked `prepare` cannot prove.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactPhoneRepository } from '../../../src/repositories/ContactPhoneRepository';
import { createAgentReadScope } from '../../../src/types/kg/agentReadScope';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
  type GapRollupSeeder,
} from '../../helpers/gapRollupTestDb';

describe('ContactPhoneRepository', () => {
  let rawDb: Database.Database;
  let repo: ContactPhoneRepository;
  let seed: GapRollupSeeder;

  /** Seed a Phone entity linked from `contactId` by `has_phone`. */
  function phone(
    id: string,
    contactId: string,
    properties: Record<string, unknown> | null,
    options: { name?: string; isCurrent?: number } = {}
  ): void {
    seed.entity(id, 'Phone', {
      name: options.name ?? null,
      properties,
      isCurrent: options.isCurrent,
    });
    seed.relation(`r-${id}`, contactId, id, 'has_phone');
  }

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    rawDb.exec('CREATE TABLE entity_sensitivity (entity_id TEXT PRIMARY KEY)');
    repo = new ContactPhoneRepository(gapRollupDbAccess(rawDb));
    seed = gapRollupSeeder(rawDb);

    seed.entity('c-alice', 'Contact', { name: 'Alice' });
    seed.entity('c-bob', 'Contact', { name: 'Bob' });
    phone('p-alice', 'c-alice', { number: '+41791234567', country: 'CH' });
    phone('p-bob', 'c-bob', { number: '12-34-5678', country_code: 'US' });
  });

  afterEach(() => {
    rawDb.close();
  });

  function byContact() {
    return repo
      .listContactPhones()
      .sort((a, b) => a.contact_id.localeCompare(b.contact_id));
  }

  describe('listContactPhones', () => {
    it('lists each current contact phone with its number and country', () => {
      expect(byContact()).toEqual([
        {
          contact_id: 'c-alice',
          contact_name: 'Alice',
          number: '+41791234567',
          country: 'CH',
        },
        {
          contact_id: 'c-bob',
          contact_name: 'Bob',
          number: '12-34-5678',
          country: 'US',
        },
      ]);
    });

    it('falls back to the phone name when properties has no number or is invalid JSON', () => {
      seed.entity('c-carol', 'Contact', { name: 'Carol' });
      phone('p-carol', 'c-carol', {}, { name: '+33612345678' });
      seed.entity('c-dan', 'Contact', { name: 'Dan' });
      phone('p-dan', 'c-dan', {}, { name: '0612' });
      rawDb
        .prepare(`UPDATE entities SET properties = '{not json' WHERE id = ?`)
        .run('p-dan');

      const rows = byContact();
      expect(rows.find((r) => r.contact_id === 'c-carol')).toMatchObject({
        number: '+33612345678',
        country: null,
      });
      expect(rows.find((r) => r.contact_id === 'c-dan')).toMatchObject({
        number: '0612',
        country: null,
      });
    });

    it('returns a number stored as a JSON number as text', () => {
      seed.entity('c-erin', 'Contact', { name: 'Erin' });
      phone('p-erin', 'c-erin', { number: 41791234567 });
      expect(byContact().find((r) => r.contact_id === 'c-erin')).toMatchObject({
        number: '41791234567',
      });
    });

    it('excludes soft-deleted contacts, phones and relations', () => {
      seed.entity('c-gone', 'Contact', { name: 'Gone', isCurrent: 0 });
      phone('p-gone', 'c-gone', { number: '+41790000001' });
      seed.entity('c-deleted', 'Contact', {
        name: 'Deleted',
        deletedAt: '2026-01-02 00:00:00',
      });
      phone('p-deleted', 'c-deleted', { number: '+41790000002' });
      phone('p-old', 'c-alice', { number: '+41790000003' }, { isCurrent: 0 });
      phone('p-unlinked', 'c-alice', { number: '+41790000004' });
      rawDb
        .prepare(`UPDATE relations SET is_current = 0 WHERE id = ?`)
        .run('r-p-unlinked');
      phone('p-unlinked2', 'c-alice', { number: '+41790000005' });
      rawDb
        .prepare(`UPDATE relations SET deleted_at = '2026-01-02' WHERE id = ?`)
        .run('r-p-unlinked2');

      expect(byContact().map((r) => r.number)).toEqual([
        '+41791234567',
        '12-34-5678',
      ]);
    });

    it('reads only has_phone from a Contact to a Phone', () => {
      seed.entity('co-1', 'Company', { name: 'Acme' });
      phone('p-company', 'co-1', { number: '+41790000006' });
      seed.entity('e-1', 'Email', { properties: { number: '+41790000007' } });
      seed.relation('r-email', 'c-alice', 'e-1', 'has_phone');
      seed.entity('p-reverse', 'Phone', {
        properties: { number: '+41790000008' },
      });
      seed.relation('r-reverse', 'p-reverse', 'c-bob', 'has_phone');
      seed.entity('p-other', 'Phone', {
        properties: { number: '+41790000009' },
      });
      seed.relation('r-other', 'c-bob', 'p-other', 'has_email');

      expect(byContact()).toHaveLength(2);
    });

    it('with an agent scope, keeps only contacts in scope', () => {
      rawDb
        .prepare('INSERT INTO entity_sensitivity (entity_id) VALUES (?)')
        .run('c-bob');
      const scoped = repo.listContactPhones(createAgentReadScope());
      expect(scoped.map((r) => r.contact_id)).toEqual(['c-alice']);
      expect(byContact()).toHaveLength(2);
    });

    it('with an agent scope, drops a Sensitive Phone and a Phone shared with a Sensitive contact (Story 90.6)', () => {
      const markSensitive = rawDb.prepare(
        'INSERT INTO entity_sensitivity (entity_id) VALUES (?)'
      );
      // A Sensitive Phone on a visible contact.
      phone('p-alice-secret', 'c-alice', { number: '+41790000010' });
      markSensitive.run('p-alice-secret');
      // A Phone shared by visible Bob and a Sensitive contact.
      seed.entity('c-secret', 'Contact', { name: 'Secret' });
      markSensitive.run('c-secret');
      phone('p-shared', 'c-bob', { number: '+41790000011' });
      seed.relation('r-p-shared-secret', 'c-secret', 'p-shared', 'has_phone');

      const scoped = repo.listContactPhones(createAgentReadScope());
      expect(scoped.map((r) => r.number).sort()).toEqual([
        '+41791234567',
        '12-34-5678',
      ]);
      // Unscoped (in-app) reads are unchanged.
      expect(repo.listContactPhones().map((r) => r.number)).toEqual(
        expect.arrayContaining(['+41790000010', '+41790000011'])
      );
    });
  });

  describe('findContactsByIds', () => {
    it('returns the current Contact rows among the ids', () => {
      seed.entity('c-gone', 'Contact', { name: 'Gone', isCurrent: 0 });
      seed.entity('c-deleted', 'Contact', {
        deletedAt: '2026-01-02 00:00:00',
      });
      const rows = repo.findContactsByIds([
        'c-bob',
        'c-alice',
        'c-bob',
        'p-alice',
        'c-gone',
        'c-deleted',
        'missing',
      ]);
      expect(rows.map((r) => r.id).sort()).toEqual(['c-alice', 'c-bob']);
      expect(rows.find((r) => r.id === 'c-alice')).toMatchObject({
        type: 'Contact',
        name: 'Alice',
      });
    });

    it('returns nothing for no ids', () => {
      expect(repo.findContactsByIds([])).toEqual([]);
    });

    it('reads more ids than one SQL statement can bind', () => {
      const ids = Array.from({ length: 1200 }, (_, i) => `c-bulk-${i}`);
      const insert = rawDb.prepare(
        `INSERT INTO entities (id, type, name, properties) VALUES (?, 'Contact', ?, '{}')`
      );
      rawDb.transaction(() => {
        for (const id of ids) insert.run(id, id);
      })();
      expect(repo.findContactsByIds(ids)).toHaveLength(1200);
    });
  });

  it('rejects BaseRepository CRUD (read-only)', async () => {
    await expect(repo.create()).rejects.toThrow(/read-only/);
    await expect(repo.createMany()).rejects.toThrow(/read-only/);
    await expect(repo.findById()).rejects.toThrow(/read-only/);
    await expect(repo.findByIds()).rejects.toThrow(/read-only/);
    await expect(repo.update()).rejects.toThrow(/read-only/);
    await expect(repo.delete()).rejects.toThrow(/read-only/);
  });
});
