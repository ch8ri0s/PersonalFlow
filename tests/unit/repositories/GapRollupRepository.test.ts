// SPDX-License-Identifier: EUPL-1.2
/**
 * GapRollupRepository (Epic 49, Story 49.2): each bulk read on real SQLite.
 * The population, soft-delete and direction filters are SQL semantics a
 * mocked `prepare` cannot prove.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { GapRollupRepository } from '../../../src/repositories/GapRollupRepository';
import {
  createGapRollupSchema,
  gapRollupDbAccess,
  gapRollupSeeder,
  type GapRollupSeeder,
} from '../../helpers/gapRollupTestDb';

describe('GapRollupRepository', () => {
  let rawDb: Database.Database;
  let repo: GapRollupRepository;
  let seed: GapRollupSeeder;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    createGapRollupSchema(rawDb);
    repo = new GapRollupRepository(gapRollupDbAccess(rawDb));
    seed = gapRollupSeeder(rawDb);
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('getContacts', () => {
    it('returns current, non-deleted contacts with the columns the rules read', () => {
      seed.entity('c-1', 'Contact', {
        name: 'Ada Lovelace',
        properties: { email: 'a@example.com' },
        createdAt: '2026-01-02 03:04:05',
        lastInteractionAt: '2026-02-01T00:00:00.000Z',
      });
      seed.entity('c-old', 'Contact', { isCurrent: 0 });
      seed.entity('c-deleted', 'Contact', {
        deletedAt: '2026-03-01 00:00:00',
      });
      seed.entity('co-1', 'Company');

      expect(repo.getContacts()).toEqual([
        {
          id: 'c-1',
          name: 'Ada Lovelace',
          properties: '{"email":"a@example.com"}',
          created_at: '2026-01-02 03:04:05',
          last_interaction_at: '2026-02-01T00:00:00.000Z',
        },
      ]);
    });

    it('returns an empty list on an empty base', () => {
      expect(repo.getContacts()).toEqual([]);
    });
  });

  describe('getConnectedContactIds', () => {
    it('counts a current relation in either direction, including to a deleted endpoint', () => {
      seed.entity('c-out', 'Contact');
      seed.entity('c-in', 'Contact');
      seed.entity('c-dead-end', 'Contact');
      seed.entity('c-ended', 'Contact');
      seed.entity('c-lonely', 'Contact');
      seed.entity('co-1', 'Company');
      seed.entity('gone', 'Company', { deletedAt: '2026-03-01 00:00:00' });

      seed.relation('r-1', 'c-out', 'co-1', 'works_at');
      seed.relation('r-2', 'co-1', 'c-in', 'employs');
      seed.relation('r-3', 'c-dead-end', 'gone', 'works_at');
      seed.relation('r-4', 'c-ended', 'co-1', 'works_at', { isCurrent: 0 });

      expect(repo.getConnectedContactIds().sort()).toEqual([
        'c-dead-end',
        'c-in',
        'c-out',
      ]);
    });

    it('never returns a non-contact endpoint', () => {
      seed.entity('co-1', 'Company');
      seed.entity('co-2', 'Company');
      seed.relation('r-1', 'co-1', 'co-2', 'partner_of');
      expect(repo.getConnectedContactIds()).toEqual([]);
    });
  });

  describe('getPresenceRelations', () => {
    it('returns current outgoing presence relations of contacts with parsed properties', () => {
      seed.entity('c-1', 'Contact');
      seed.entity('c-2', 'Contact');
      seed.entity('co-1', 'Company');
      seed.entity('e-1', 'Email');

      seed.relation('r-email', 'c-1', 'e-1', 'has_email');
      seed.relation('r-job', 'c-1', 'co-1', 'works_at', {
        properties: '{"is_current":false}',
      });
      seed.relation('r-null', 'c-1', 'e-1', 'has_phone', { properties: null });
      seed.relation('r-bad', 'c-1', 'e-1', 'has_social_profile', {
        properties: '{not json',
      });
      seed.relation('r-ended', 'c-1', 'e-1', 'has_note', { isCurrent: 0 });
      seed.relation('r-other', 'c-1', 'c-2', 'knows');
      // Incoming has_email names c-2 only as the target: not its presence.
      seed.relation('r-incoming', 'e-1', 'c-2', 'has_email');
      seed.relation('r-company', 'co-1', 'e-1', 'has_email');

      const relations = repo
        .getPresenceRelations()
        .sort((a, b) => a.id.localeCompare(b.id));

      expect(relations).toEqual([
        {
          id: 'r-bad',
          from_entity_id: 'c-1',
          to_entity_id: 'e-1',
          relation_type: 'has_social_profile',
          properties: {},
        },
        {
          id: 'r-email',
          from_entity_id: 'c-1',
          to_entity_id: 'e-1',
          relation_type: 'has_email',
          properties: {},
        },
        {
          id: 'r-job',
          from_entity_id: 'c-1',
          to_entity_id: 'co-1',
          relation_type: 'works_at',
          properties: { is_current: false },
        },
        {
          id: 'r-null',
          from_entity_id: 'c-1',
          to_entity_id: 'e-1',
          relation_type: 'has_phone',
          properties: {},
        },
      ]);
    });
  });

  describe('getNoteTimestamps', () => {
    it('dates each owned note by the note entity and skips deleted notes and ended relations', () => {
      seed.entity('c-1', 'Contact');
      seed.entity('n-live', 'Note', { createdAt: '2026-04-01 10:00:00' });
      seed.entity('n-gone', 'Note', {
        createdAt: '2026-05-01 10:00:00',
        deletedAt: '2026-05-02 00:00:00',
      });
      seed.entity('n-ended', 'Note', { createdAt: '2026-06-01 10:00:00' });
      seed.relation('r-1', 'c-1', 'n-live', 'has_note');
      seed.relation('r-2', 'c-1', 'n-gone', 'has_note');
      seed.relation('r-3', 'c-1', 'n-ended', 'has_note', { isCurrent: 0 });

      expect(repo.getNoteTimestamps()).toEqual([
        { contact_id: 'c-1', created_at: '2026-04-01 10:00:00' },
      ]);
    });
  });

  describe('getLatestInteractions', () => {
    it('returns each contact newest row at or before the bound', () => {
      seed.interaction('i-1', 'c-1', '2026-01-01T00:00:00.000Z');
      seed.interaction('i-2', 'c-1', '2026-03-01T00:00:00.000Z');
      seed.interaction('i-far', 'c-1', '2030-01-01T00:00:00.000Z');
      seed.interaction('i-3', 'c-2', '2026-02-01T00:00:00.000Z');
      seed.interaction('i-only-far', 'c-3', '2031-01-01T00:00:00.000Z');

      const rows = repo
        .getLatestInteractions('2026-12-31T00:00:00.000Z')
        .sort((a, b) => a.contact_id.localeCompare(b.contact_id));

      expect(rows).toEqual([
        { contact_id: 'c-1', occurred_at: '2026-03-01T00:00:00.000Z' },
        { contact_id: 'c-2', occurred_at: '2026-02-01T00:00:00.000Z' },
      ]);
    });

    it('includes a row exactly at the bound', () => {
      seed.interaction('i-1', 'c-1', '2026-12-31T00:00:00.000Z');
      expect(repo.getLatestInteractions('2026-12-31T00:00:00.000Z')).toEqual([
        { contact_id: 'c-1', occurred_at: '2026-12-31T00:00:00.000Z' },
      ]);
    });

    it('skips hidden-source rows (Story 89.5)', () => {
      seed.interaction('i-agent', 'c-1', '2026-01-01T00:00:00.000Z', 'agent');
      seed.interaction('i-gmail', 'c-1', '2026-06-01T00:00:00.000Z', 'gmail');
      seed.interaction('i-cal', 'c-2', '2026-06-01T00:00:00.000Z', 'calendar');

      expect(repo.getLatestInteractions('2026-12-31T00:00:00.000Z')).toEqual([
        { contact_id: 'c-1', occurred_at: '2026-01-01T00:00:00.000Z' },
      ]);
    });
  });

  it('propagates an SQL error instead of returning an empty result', () => {
    rawDb.exec('DROP TABLE contact_interactions');
    expect(() =>
      repo.getLatestInteractions('2026-12-31T00:00:00.000Z')
    ).toThrow(/no such table/);
  });

  it('rejects the BaseRepository CRUD surface (read-only)', async () => {
    await expect(repo.create()).rejects.toThrow(/read-only/);
    await expect(repo.createMany()).rejects.toThrow(/read-only/);
    await expect(repo.findById()).rejects.toThrow(/read-only/);
    await expect(repo.findByIds()).rejects.toThrow(/read-only/);
    await expect(repo.update()).rejects.toThrow(/read-only/);
    await expect(repo.delete()).rejects.toThrow(/read-only/);
  });
});
