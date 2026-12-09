// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactEmailRepository (Story 90.3): the email-search read path on real
 * SQLite. Soft-delete, direction, JSON-guard and agent-scope filters are SQL
 * semantics a mocked `prepare` cannot prove.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { ContactEmailRepository } from '../../../src/repositories/ContactEmailRepository';
import { createAgentReadScope } from '../../../src/types/kg/agentReadScope';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
  type GapRollupSeeder,
} from '../../helpers/gapRollupTestDb';

describe('ContactEmailRepository', () => {
  let rawDb: Database.Database;
  let repo: ContactEmailRepository;
  let seed: GapRollupSeeder;

  /** Seed an Email entity linked from `contactId` by `has_email`. */
  function email(
    id: string,
    contactId: string,
    properties: Record<string, unknown> | null,
    options: { name?: string; isCurrent?: number } = {}
  ): void {
    seed.entity(id, 'Email', {
      name: options.name ?? null,
      properties,
      isCurrent: options.isCurrent,
    });
    seed.relation(`r-${id}`, contactId, id, 'has_email');
  }

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    rawDb.exec('CREATE TABLE entity_sensitivity (entity_id TEXT PRIMARY KEY)');
    repo = new ContactEmailRepository(gapRollupDbAccess(rawDb));
    seed = gapRollupSeeder(rawDb);

    seed.entity('c-alice', 'Contact', { name: 'Alice' });
    seed.entity('c-bob', 'Contact', {
      name: 'Bob',
      properties: { email: 'Bob@Legacy.com' },
    });
    email('e-alice', 'c-alice', { address: 'alice@example.org' });
  });

  afterEach(() => {
    rawDb.close();
  });

  function rows() {
    return repo
      .listContactEmails()
      .sort(
        (a, b) =>
          a.contact_id.localeCompare(b.contact_id) ||
          String(a.address).localeCompare(String(b.address))
      );
  }

  it('lists linked Email addresses and the contact property address', () => {
    expect(rows()).toEqual([
      {
        contact_id: 'c-alice',
        contact_name: 'Alice',
        address: 'alice@example.org',
      },
      { contact_id: 'c-bob', contact_name: 'Bob', address: 'Bob@Legacy.com' },
    ]);
  });

  it('falls back to the Email name when there is no address or invalid JSON', () => {
    email('e-alice2', 'c-alice', {}, { name: 'alice@work.ch' });
    email('e-alice3', 'c-alice', {}, { name: 'alice@bad.ch' });
    rawDb
      .prepare(`UPDATE entities SET properties = '{not json' WHERE id = ?`)
      .run('e-alice3');
    rawDb
      .prepare(`UPDATE entities SET properties = '{not json' WHERE id = ?`)
      .run('c-bob');
    expect(rows().map((r) => r.address)).toEqual([
      'alice@bad.ch',
      'alice@example.org',
      'alice@work.ch',
    ]);
  });

  it("reads the contact form's emails list, objects or strings", () => {
    seed.entity('c-carol', 'Contact', {
      name: 'Carol',
      properties: {
        emails: [
          { address: 'carol@form.ch', type: 'work', is_primary: true },
          'carol@plain.ch',
          { type: 'other' },
          42,
        ],
      },
    });
    seed.entity('c-dan', 'Contact', {
      name: 'Dan',
      properties: { emails: 'not-a-list@x.ch' },
    });
    const carol = repo
      .listContactEmails()
      .filter((r) => r.contact_id === 'c-carol')
      .map((r) => r.address);
    expect(carol).toEqual(['carol@form.ch', 'carol@plain.ch', null, null]);
    expect(rows().some((r) => r.contact_id === 'c-dan')).toBe(false);
  });

  it('falls back to the Email name when the address is empty', () => {
    email('e-alice-empty', 'c-alice', { address: '' }, { name: 'alice@n.ch' });
    expect(rows().map((r) => r.address)).toContain('alice@n.ch');
  });

  it('excludes soft-deleted contacts, emails and relations', () => {
    seed.entity('c-gone', 'Contact', {
      name: 'Gone',
      isCurrent: 0,
      properties: { email: 'gone@prop.com' },
    });
    email('e-gone', 'c-gone', { address: 'gone@example.org' });
    seed.entity('c-deleted', 'Contact', {
      name: 'Deleted',
      deletedAt: '2026-01-02 00:00:00',
    });
    email('e-deleted', 'c-deleted', { address: 'deleted@example.org' });
    email('e-old', 'c-alice', { address: 'old@example.org' }, { isCurrent: 0 });
    email('e-unlinked', 'c-alice', { address: 'unlinked@example.org' });
    rawDb
      .prepare(`UPDATE relations SET is_current = 0 WHERE id = ?`)
      .run('r-e-unlinked');
    email('e-unlinked2', 'c-alice', { address: 'unlinked2@example.org' });
    rawDb
      .prepare(`UPDATE relations SET deleted_at = '2026-01-02' WHERE id = ?`)
      .run('r-e-unlinked2');

    expect(rows().map((r) => r.address)).toEqual([
      'alice@example.org',
      'Bob@Legacy.com',
    ]);
  });

  it('reads only has_email from a Contact to an Email', () => {
    seed.entity('co-1', 'Company', {
      name: 'Acme',
      properties: { email: 'info@acme.com' },
    });
    email('e-company', 'co-1', { address: 'sales@acme.com' });
    seed.entity('p-1', 'Phone', { properties: { address: 'x@phone.com' } });
    seed.relation('r-phone', 'c-alice', 'p-1', 'has_email');
    seed.entity('e-reverse', 'Email', {
      properties: { address: 'reverse@example.org' },
    });
    seed.relation('r-reverse', 'e-reverse', 'c-bob', 'has_email');
    seed.entity('e-other', 'Email', {
      properties: { address: 'other@example.org' },
    });
    seed.relation('r-other', 'c-bob', 'e-other', 'has_phone');

    expect(rows()).toHaveLength(2);
  });

  it('with an agent scope, keeps only contacts and emails in scope', () => {
    email('e-alice-private', 'c-alice', { address: 'private@example.org' });
    rawDb
      .prepare('INSERT INTO entity_sensitivity (entity_id) VALUES (?), (?)')
      .run('c-bob', 'e-alice-private');
    const scoped = repo.listContactEmails(createAgentReadScope());
    expect(scoped.map((r) => r.address)).toEqual(['alice@example.org']);
    expect(rows()).toHaveLength(3);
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
