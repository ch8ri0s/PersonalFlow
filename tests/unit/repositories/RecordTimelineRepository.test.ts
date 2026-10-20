// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3: RecordTimelineRepository, the per-source reads behind
 * `kg:timeline:get`. Real in-memory SQLite: julianday normalisation,
 * json_valid guards and keyset predicates cannot be proven against a mock.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');

import type Database from 'better-sqlite3';
import { RecordTimelineRepository } from '../../../src/repositories/RecordTimelineRepository';
import {
  createTimelineDb,
  makeDbAccess,
  TimelineSeeder,
} from './helpers/timelineSchema';

const ms = (iso: string): number => Date.parse(iso);

describe('RecordTimelineRepository (Story 11-3)', () => {
  let rawDb: Database.Database;
  let seed: TimelineSeeder;
  let repo: RecordTimelineRepository;
  let contactId: string;

  beforeEach(async () => {
    rawDb = await createTimelineDb();
    seed = new TimelineSeeder(rawDb);
    repo = new RecordTimelineRepository(makeDbAccess(rawDb));
    contactId = seed.entity({ type: 'Contact', name: 'Ada Lovelace' });
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('listInteractions', () => {
    it('returns only non-content columns, newest first, with epoch ms (AC-020, AC-011)', () => {
      seed.interaction({
        id: 'i-old',
        contact_id: contactId,
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-01-01T10:00:00.000Z',
        source_ref: 'm1',
      });
      seed.interaction({
        id: 'i-new',
        contact_id: contactId,
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-03-01T10:00:00.000Z',
        source_ref: 'm2',
      });

      const rows = repo.listInteractions({ entity_id: contactId, limit: 10 });

      expect(rows).toEqual([
        {
          id: 'i-new',
          occurred_ms: ms('2026-03-01T10:00:00.000Z'),
          interaction_type: 'email',
          source: 'gmail',
        },
        {
          id: 'i-old',
          occurred_ms: ms('2026-01-01T10:00:00.000Z'),
          interaction_type: 'email',
          source: 'gmail',
        },
      ]);
      expect(Object.keys(rows[0]).sort()).toEqual([
        'id',
        'interaction_type',
        'occurred_ms',
        'source',
      ]);
    });

    it('drops a calendar interaction duplicated by a participated Meeting (AC-008)', () => {
      const meetingId = seed.entity({
        type: 'Meeting',
        name: 'Kickoff',
        properties: { externalId: 'evt-1', startAt: '2026-02-01T09:00:00Z' },
      });
      seed.relation({
        from: contactId,
        to: meetingId,
        type: 'participated_in',
      });
      seed.interaction({
        contact_id: contactId,
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-02-01T09:00:00.000Z',
        source_ref: 'evt-1',
      });
      seed.interaction({
        id: 'i-unlinked',
        contact_id: contactId,
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-02-02T09:00:00.000Z',
        source_ref: 'evt-2',
      });

      const rows = repo.listInteractions({ entity_id: contactId, limit: 10 });

      expect(rows.map((r) => r.id)).toEqual(['i-unlinked']);
    });

    it('also dedups against external_id (EntityService snake-cases data keys)', () => {
      const meetingId = seed.entity({
        type: 'Meeting',
        name: 'Kickoff',
        properties: { title: 'Kickoff', external_id: 'evt-7' },
      });
      seed.relation({
        from: contactId,
        to: meetingId,
        type: 'participated_in',
      });
      seed.interaction({
        contact_id: contactId,
        source: 'calendar',
        interaction_type: 'meeting',
        occurred_at: '2026-02-01T09:00:00.000Z',
        source_ref: 'evt-7',
      });

      expect(
        repo.listInteractions({ entity_id: contactId, limit: 10 })
      ).toEqual([]);
    });

    it('applies the keyset bound modes lt, lte and tie', () => {
      const t = '2026-05-01T00:00:00.000Z';
      for (const id of ['a', 'b', 'c']) {
        seed.interaction({
          id,
          contact_id: contactId,
          source: 'gmail',
          interaction_type: 'email',
          occurred_at: t,
          source_ref: id,
        });
      }
      seed.interaction({
        id: 'older',
        contact_id: contactId,
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: '2026-04-01T00:00:00.000Z',
        source_ref: 'older',
      });
      const q = (mode: 'lt' | 'lte' | 'tie') =>
        repo
          .listInteractions({
            entity_id: contactId,
            limit: 10,
            bound: { ts_ms: ms(t), id: 'a', mode },
          })
          .map((r) => r.id);

      expect(q('lt')).toEqual(['older']);
      expect(q('lte')).toEqual(['a', 'b', 'c', 'older']);
      expect(q('tie')).toEqual(['b', 'c', 'older']);
    });

    it('honours limit', () => {
      for (const id of ['a', 'b', 'c']) {
        seed.interaction({
          id,
          contact_id: contactId,
          source: 'gmail',
          interaction_type: 'email',
          occurred_at: '2026-05-01T00:00:00.000Z',
          source_ref: id,
        });
      }
      expect(
        repo.listInteractions({ entity_id: contactId, limit: 2 })
      ).toHaveLength(2);
    });
  });

  describe('listMeetings', () => {
    it('reads startAt (any format), falls back to created_at, skips soft-deleted links (AC-009, AC-010, AC-011)', () => {
      const m1 = seed.entity({
        type: 'Meeting',
        name: 'Offset meeting',
        properties: { startAt: '2026-02-01T11:00:00+02:00', isCancelled: true },
      });
      const m2 = seed.entity({
        type: 'Meeting',
        name: 'All day',
        properties: { startAt: '2026-01-15' },
      });
      const m3 = seed.entity({
        type: 'Meeting',
        name: 'Malformed props',
        properties: '{not json',
        created_at: '2025-12-01 08:00:00',
      });
      const deletedLink = seed.entity({ type: 'Meeting', name: 'Gone' });
      const deletedMeeting = seed.entity({
        type: 'Meeting',
        name: 'Gone too',
        is_current: 0,
      });
      seed.relation({ from: contactId, to: m1, type: 'participated_in' });
      seed.relation({ from: contactId, to: m2, type: 'participated_in' });
      seed.relation({ from: contactId, to: m3, type: 'participated_in' });
      seed.relation({
        from: contactId,
        to: deletedLink,
        type: 'participated_in',
        is_current: 0,
        deleted_at: '2026-01-01 00:00:00',
      });
      seed.relation({
        from: contactId,
        to: deletedMeeting,
        type: 'participated_in',
      });

      const rows = repo.listMeetings({ entity_id: contactId, limit: 10 });

      expect(rows).toEqual([
        {
          id: m1,
          occurred_ms: ms('2026-02-01T09:00:00Z'),
          title: 'Offset meeting',
          is_cancelled: 1,
        },
        {
          id: m2,
          occurred_ms: ms('2026-01-15T00:00:00Z'),
          title: 'All day',
          is_cancelled: 0,
        },
        {
          id: m3,
          occurred_ms: ms('2025-12-01T08:00:00Z'),
          title: 'Malformed props',
          is_cancelled: 0,
        },
      ]);
    });
  });

  describe('listMeetings (manual Meeting shape)', () => {
    it('reads start_time and title written through EntityService validation', () => {
      // EntityValidationService requires `title` + `start_time` for Meetings
      // created through the KG EntityService; calendar sync writes `startAt`.
      const manual = seed.entity({
        type: 'Meeting',
        name: null as never,
        properties: {
          title: 'Board review',
          start_time: '2026-03-04T15:30:00.000Z',
        },
      });
      seed.relation({ from: contactId, to: manual, type: 'participated_in' });

      expect(repo.listMeetings({ entity_id: contactId, limit: 10 })).toEqual([
        {
          id: manual,
          occurred_ms: ms('2026-03-04T15:30:00.000Z'),
          title: 'Board review',
          is_cancelled: 0,
        },
      ]);
    });
  });

  describe('listNotes', () => {
    it('returns current notes linked by has_note with their title (AC-009)', () => {
      const n1 = seed.entity({
        type: 'Note',
        name: 'Note entity name',
        properties: { title: 'Lunch recap' },
        created_at: '2026-03-03 12:00:00',
      });
      const n2 = seed.entity({
        type: 'Note',
        name: 'Fallback name',
        properties: '{broken',
        created_at: '2026-03-02 12:00:00',
      });
      const gone = seed.entity({ type: 'Note', is_current: 0 });
      seed.relation({ from: contactId, to: n1, type: 'has_note' });
      seed.relation({ from: contactId, to: n2, type: 'has_note' });
      seed.relation({ from: contactId, to: gone, type: 'has_note' });

      const rows = repo.listNotes({ entity_id: contactId, limit: 10 });

      expect(rows).toEqual([
        {
          id: n1,
          occurred_ms: ms('2026-03-03T12:00:00Z'),
          title: 'Lunch recap',
        },
        {
          id: n2,
          occurred_ms: ms('2026-03-02T12:00:00Z'),
          title: 'Fallback name',
        },
      ]);
    });
  });

  describe('listFieldUpdates', () => {
    it('returns raw field_update data for this entity only, skipping unparseable timestamps (AC-011)', () => {
      seed.observation({
        id: 'o1',
        entity_id: contactId,
        observed_at: '2026-04-01T08:00:00.000Z',
        observation_type: 'field_update',
        data: { field: 'title', old_value: 'CTO', new_value: 'CEO' },
      });
      seed.observation({
        entity_id: contactId,
        observed_at: '2026-04-02T08:00:00.000Z',
        observation_type: 'linkedin_profile',
        data: {},
      });
      seed.observation({
        entity_id: contactId,
        observed_at: 'not a date',
        observation_type: 'field_update',
        data: {},
      });

      const rows = repo.listFieldUpdates({ entity_id: contactId, limit: 10 });

      expect(rows).toEqual([
        {
          id: 'o1',
          occurred_ms: ms('2026-04-01T08:00:00.000Z'),
          data: JSON.stringify({
            field: 'title',
            old_value: 'CTO',
            new_value: 'CEO',
          }),
        },
      ]);
    });
  });

  describe('listMerges', () => {
    it('returns merges into this record, undone ones flagged', () => {
      seed.merge({
        id: 'mg1',
        target: contactId,
        source_entity_ids: '["x"]',
        merged_at: '2026-06-01 10:00:00',
        is_undone: 1,
      });

      const rows = repo.listMerges({ entity_id: contactId, limit: 10 });

      expect(rows).toEqual([
        {
          id: 'mg1',
          occurred_ms: ms('2026-06-01T10:00:00Z'),
          source_entity_ids: '["x"]',
          merged_by: 'user',
          merge_strategy: 'manual',
          is_undone: 1,
        },
      ]);
    });
  });

  describe('resolveEntityNames', () => {
    it('maps ids to names, including soft-deleted (merged-away) entities', () => {
      const loser = seed.entity({
        type: 'Contact',
        name: 'Ada L.',
        is_current: 0,
      });
      expect(repo.resolveEntityNames([loser, 'missing'])).toEqual({
        [loser]: 'Ada L.',
      });
      expect(repo.resolveEntityNames([])).toEqual({});
    });
  });
});
