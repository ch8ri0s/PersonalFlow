// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3: RecordTimelineService merges the per-source reads into one
 * cursor-paginated stream. Runs the real repository on in-memory SQLite so
 * ordering and pagination are proven end to end, not against canned rows.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');

import type Database from 'better-sqlite3';
import { RecordTimelineRepository } from '../../../../../src/repositories/RecordTimelineRepository';
import {
  RecordTimelineService,
  decodeTimelineCursor,
  encodeTimelineCursor,
  type TimelineEvent,
} from '../../../../../src/services/kg/records/RecordTimelineService';
import {
  createTimelineDb,
  makeDbAccess,
  TimelineSeeder,
} from '../../../repositories/helpers/timelineSchema';

describe('RecordTimelineService (Story 11-3)', () => {
  let rawDb: Database.Database;
  let seed: TimelineSeeder;
  let service: RecordTimelineService;
  let contactId: string;

  beforeEach(async () => {
    rawDb = await createTimelineDb();
    seed = new TimelineSeeder(rawDb);
    service = new RecordTimelineService(
      new RecordTimelineRepository(makeDbAccess(rawDb))
    );
    contactId = seed.entity({ type: 'Contact', name: 'Ada Lovelace' });
  });

  afterEach(() => {
    rawDb.close();
  });

  function seedOneOfEach(): void {
    seed.interaction({
      id: 'int-1',
      contact_id: contactId,
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-01-05T10:00:00.000Z',
      source_ref: 'msg-1',
    });
    const meetingId = seed.entity({
      id: 'meet-1',
      type: 'Meeting',
      name: 'Kickoff',
      properties: { externalId: 'evt-1', startAt: '2026-02-01T09:00:00Z' },
    });
    seed.relation({ from: contactId, to: meetingId, type: 'participated_in' });
    const noteId = seed.entity({
      id: 'note-1',
      type: 'Note',
      properties: { title: 'Recap' },
      created_at: '2026-03-01 12:00:00',
    });
    seed.relation({ from: contactId, to: noteId, type: 'has_note' });
    seed.observation({
      id: 'obs-1',
      entity_id: contactId,
      observed_at: '2026-04-01T08:00:00.000Z',
      observation_type: 'field_update',
      data: {
        field: 'attr:a1',
        list_id: null,
        old_value: 'Lead',
        new_value: 'Customer',
        source: 'user',
      },
    });
    const loser = seed.entity({
      type: 'Contact',
      name: 'Ada L.',
      is_current: 0,
    });
    seed.merge({
      id: 'merge-1',
      target: contactId,
      source_entity_ids: JSON.stringify([loser]),
      merged_at: '2026-05-01 10:00:00',
    });
  }

  async function getAll(
    opts: { kinds?: TimelineEvent['kind'][]; limit?: number } = {}
  ): Promise<TimelineEvent[]> {
    const events: TimelineEvent[] = [];
    let cursor: string | undefined;
    for (let guard = 0; guard < 100; guard++) {
      const result = service.getTimeline({
        entity_id: contactId,
        kinds: opts.kinds,
        limit: opts.limit ?? 2,
        before_cursor: cursor,
      });
      expect(result.success).toBe(true);
      const page = result.data!;
      events.push(...page.events);
      if (!page.next_cursor) return events;
      cursor = page.next_cursor;
    }
    throw new Error('pagination did not terminate');
  }

  it('merges all five sources newest first with typed payloads (AC-001, AC-002, AC-012, AC-013)', () => {
    seedOneOfEach();

    const result = service.getTimeline({ entity_id: contactId });

    expect(result.success).toBe(true);
    expect(result.data!.next_cursor).toBeNull();
    expect(result.data!.events).toEqual([
      {
        id: 'merge-1',
        kind: 'merge',
        occurred_at: '2026-05-01T10:00:00.000Z',
        data: {
          merge_id: 'merge-1',
          merged_count: 1,
          source_entity_names: ['Ada L.'],
          merged_by: 'user',
          strategy: 'manual',
          is_undone: false,
        },
      },
      {
        id: 'obs-1',
        kind: 'field_update',
        occurred_at: '2026-04-01T08:00:00.000Z',
        data: {
          field: 'attr:a1',
          old_value: 'Lead',
          new_value: 'Customer',
          source: 'user',
          list_id: null,
        },
      },
      {
        id: 'note-1',
        kind: 'note',
        occurred_at: '2026-03-01T12:00:00.000Z',
        data: { note_id: 'note-1', title: 'Recap' },
      },
      {
        id: 'meet-1',
        kind: 'meeting',
        occurred_at: '2026-02-01T09:00:00.000Z',
        data: { meeting_id: 'meet-1', title: 'Kickoff', is_cancelled: false },
      },
      {
        id: 'int-1',
        kind: 'interaction',
        occurred_at: '2026-01-05T10:00:00.000Z',
        data: { interaction_type: 'email', source: 'gmail' },
      },
    ]);
  });

  it('filters by kinds; an empty list means all kinds (AC-003)', () => {
    seedOneOfEach();

    const notesAndMeetings = service.getTimeline({
      entity_id: contactId,
      kinds: ['note', 'meeting'],
    });
    expect(notesAndMeetings.data!.events.map((e) => e.kind)).toEqual([
      'note',
      'meeting',
    ]);

    const all = service.getTimeline({ entity_id: contactId, kinds: [] });
    expect(all.data!.events).toHaveLength(5);
  });

  it('paginates into disjoint pages whose union is the full ordered stream (AC-004)', async () => {
    seedOneOfEach();
    // Same-instant events across kinds and within one kind exercise every
    // keyset mode (lt, lte, tie).
    const instant = '2026-04-01T08:00:00.000Z';
    for (const id of ['tie-a', 'tie-b', 'tie-c']) {
      seed.interaction({
        id,
        contact_id: contactId,
        source: 'gmail',
        interaction_type: 'email',
        occurred_at: instant,
        source_ref: id,
      });
    }
    seed.observation({
      id: 'obs-2',
      entity_id: contactId,
      observed_at: instant,
      observation_type: 'field_update',
      data: { field: 'title' },
    });

    const full = service.getTimeline({ entity_id: contactId, limit: 100 }).data!
      .events;
    for (const limit of [1, 2, 3]) {
      const paged = await getAll({ limit });
      expect(paged.map((e) => `${e.kind}:${e.id}`)).toEqual(
        full.map((e) => `${e.kind}:${e.id}`)
      );
    }
    // At one instant: field_update < interaction (kind ASC), ids ASC within kind.
    expect(
      full
        .filter((e) => e.occurred_at === instant)
        .map((e) => `${e.kind}:${e.id}`)
    ).toEqual([
      'field_update:obs-1',
      'field_update:obs-2',
      'interaction:tie-a',
      'interaction:tie-b',
      'interaction:tie-c',
    ]);
  });

  it('pages within a kind filter too', async () => {
    seedOneOfEach();
    const paged = await getAll({ kinds: ['interaction', 'merge'], limit: 1 });
    expect(paged.map((e) => e.id)).toEqual(['merge-1', 'int-1']);
  });

  it('degrades malformed field_update and merge payloads to nulls (AC-010, AC-012)', () => {
    seed.observation({
      id: 'obs-bad',
      entity_id: contactId,
      observed_at: '2026-04-01T08:00:00.000Z',
      observation_type: 'field_update',
      data: '{not json',
    });
    seed.observation({
      id: 'obs-array',
      entity_id: contactId,
      observed_at: '2026-03-01T08:00:00.000Z',
      observation_type: 'field_update',
      data: '[1,2]',
    });
    seed.observation({
      id: 'obs-partial',
      entity_id: contactId,
      observed_at: '2026-02-01T08:00:00.000Z',
      observation_type: 'field_update',
      data: { field: 42, new_value: { amount: 3 } },
    });
    seed.merge({
      id: 'merge-bad',
      target: contactId,
      source_entity_ids: 'not json',
      merged_at: '2026-01-01 10:00:00',
      is_undone: 1,
    });

    const events = service.getTimeline({ entity_id: contactId }).data!.events;
    const empty = {
      field: null,
      old_value: null,
      new_value: null,
      source: null,
      list_id: null,
    };

    expect(events.map((e) => e.data)).toEqual([
      empty,
      empty,
      { ...empty, new_value: { amount: 3 } },
      {
        merge_id: 'merge-bad',
        merged_count: 0,
        source_entity_names: [],
        merged_by: 'user',
        strategy: 'manual',
        is_undone: true,
      },
    ]);
  });

  it('rejects an undecodable cursor with INVALID_CURSOR (AC-006)', () => {
    for (const bad of [
      'not-base64!!',
      encodeBase64Url('{"t":"x","k":"note","i":"a"}'),
      encodeBase64Url('{"t":1,"k":"unknown","i":"a"}'),
      encodeBase64Url('[]'),
    ]) {
      const result = service.getTimeline({
        entity_id: contactId,
        before_cursor: bad,
      });
      expect(result).toEqual({
        success: false,
        error: 'Invalid timeline cursor',
        code: 'INVALID_CURSOR',
      });
    }
  });

  it('round-trips cursors', () => {
    const key = { t: 1767225600000, k: 'note' as const, i: 'n-1' };
    expect(decodeTimelineCursor(encodeTimelineCursor(key))).toEqual(key);
  });

  it('wraps an unexpected repository error as a failed result', () => {
    const broken = new RecordTimelineService({
      listInteractions: () => {
        throw new Error('disk I/O error');
      },
    } as never);
    expect(
      broken.getTimeline({ entity_id: contactId, kinds: ['interaction'] })
    ).toEqual({
      success: false,
      error: 'disk I/O error',
    });
  });
});

function encodeBase64Url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64url');
}
