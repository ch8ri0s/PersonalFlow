// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11-3: the record timeline over the full KG harness. Entities and
 * relations come from the real EntityService / RelationshipService writers,
 * interactions from the production choke point
 * (`ContactInteractionRepository.recordInteraction`) on the real migration
 * DDL. This re-proves the unit mirror in
 * `tests/unit/repositories/helpers/timelineSchema.ts` and checks the query
 * plans (AC-018).
 */
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import {
  setupKGTestEnvironment,
  teardownKGTestEnvironment,
  type KGTestEnvironment,
} from './helpers/kg-test-setup';
import { up as upContactInteractions } from '../../../src/database/migrations/20260713010000-add-contact-interactions';
import { up as upEntitiesLastInteraction } from '../../../src/database/migrations/20260713050000-add-entities-last-interaction';
import { up as upRecordedSourcesOnly } from '../../../src/database/migrations/20261210000000-last-interaction-recorded-sources-only';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { RecordTimelineRepository } from '../../../src/repositories/RecordTimelineRepository';
import { RecordTimelineService } from '../../../src/services/kg/records/RecordTimelineService';

describe('Record timeline on the KG harness (Story 11-3)', () => {
  let env: KGTestEnvironment;
  let service: RecordTimelineService;
  let contactId: string;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    env.db.exec('DROP TABLE IF EXISTS contact_interactions');
    await upContactInteractions(env.db as never);
    await upEntitiesLastInteraction(env.db as never);
    service = new RecordTimelineService(
      new RecordTimelineRepository(env.dbService)
    );
    contactId = await create('Contact', 'Ada Lovelace', {
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  async function create(
    type: string,
    name: string,
    data: Record<string, unknown>
  ): Promise<string> {
    const result = await env.entityService.createEntity({
      type: type as never,
      name,
      data,
    });
    if (!result.success || !result.data) {
      throw new Error(`createEntity ${type} failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  async function link(from: string, to: string, type: string): Promise<string> {
    const result = await env.relationshipService.createRelation({
      from,
      to,
      type: type as never,
    });
    if (!result.success || !result.data) {
      throw new Error(`createRelation ${type} failed: ${String(result.error)}`);
    }
    return result.data.id;
  }

  it('merges real writer output, dedups the calendar interaction, drops deleted links (AC-002, AC-008, AC-009)', async () => {
    // EntityService validation requires title + start_time for a Meeting, and
    // it stores data keys snake-cased (externalId lands as external_id).
    const meetingId = await create('Meeting', 'Kickoff', {
      title: 'Kickoff',
      start_time: '2026-02-01T08:00:00.000Z',
      externalId: 'evt-1',
    });
    await link(contactId, meetingId, 'participated_in');
    const noteId = await create('Note', 'Recap', { title: 'Recap' });
    await link(contactId, noteId, 'has_note');
    const goneNote = await create('Note', 'Gone', { title: 'Gone' });
    const goneRel = await link(contactId, goneNote, 'has_note');
    const del = await env.relationshipService.deleteRelation(goneRel);
    expect(del.success).toBe(true);

    const interactions = new ContactInteractionRepository(env.dbService);
    interactions.recordInteraction({
      contact_id: contactId,
      source: 'calendar',
      interaction_type: 'meeting',
      occurred_at: '2026-02-01T09:00:00+01:00',
      source_ref: 'evt-1',
    });
    interactions.recordInteraction({
      contact_id: contactId,
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-01-05T10:00:00.000Z',
      source_ref: 'msg-1',
    });

    const result = service.getTimeline({ entity_id: contactId, limit: 100 });

    expect(result.success).toBe(true);
    const events = result.data!.events;
    const byKind = events.map((e) => `${e.kind}:${e.id}`);
    expect(byKind).toContain(`meeting:${meetingId}`);
    expect(byKind).toContain(`note:${noteId}`);
    expect(byKind).not.toContain(`note:${goneNote}`);
    expect(events.filter((e) => e.kind === 'interaction')).toEqual([
      expect.objectContaining({
        kind: 'interaction',
        occurred_at: '2026-01-05T10:00:00.000Z',
        data: { interaction_type: 'email', source: 'gmail' },
      }),
    ]);
    const meeting = events.find((e) => e.kind === 'meeting')!;
    expect(meeting.occurred_at).toBe('2026-02-01T08:00:00.000Z');
  });

  it('still lists a hidden-source (gmail) interaction with its date after Story 89.5 (AC3)', () => {
    const interactions = new ContactInteractionRepository(env.dbService);
    interactions.recordInteraction({
      contact_id: contactId,
      source: 'gmail',
      interaction_type: 'email',
      occurred_at: '2026-01-05T10:00:00.000Z',
      source_ref: 'msg-1',
    });
    upRecordedSourcesOnly(env.db as never);

    // "Last contacted" ignores it ...
    expect(
      env.db
        .prepare('SELECT last_interaction_at FROM entities WHERE id = ?')
        .get(contactId)
    ).toEqual({ last_interaction_at: null });
    // ... but the contact's history still shows it.
    const events = service
      .getTimeline({ entity_id: contactId, limit: 100 })
      .data!.events.filter((e) => e.kind === 'interaction');
    expect(events).toEqual([
      expect.objectContaining({
        occurred_at: '2026-01-05T10:00:00.000Z',
        data: { interaction_type: 'email', source: 'gmail' },
      }),
    ]);
  });

  it('reads field_update observations of the ADR-0048 shape (AC-012)', () => {
    env.db
      .prepare(
        `INSERT INTO observations (id, entity_id, observed_at, observer_type,
           observation_type, data)
         VALUES ('obs-1', ?, '2026-04-01T08:00:00.000Z', 'system', 'field_update', ?)`
      )
      .run(
        contactId,
        JSON.stringify({
          field: 'attr:stage',
          list_id: 'list-1',
          old_value: 'Lead',
          new_value: 'Won',
          source: 'import:abc',
        })
      );

    const events = service.getTimeline({
      entity_id: contactId,
      kinds: ['field_update'],
    }).data!.events;

    expect(events).toEqual([
      {
        id: 'obs-1',
        kind: 'field_update',
        occurred_at: '2026-04-01T08:00:00.000Z',
        data: {
          field: 'attr:stage',
          list_id: 'list-1',
          old_value: 'Lead',
          new_value: 'Won',
          source: 'import:abc',
        },
      },
    ]);
  });

  it('uses an index keyed on the record for every source (AC-018)', () => {
    const plans: Record<string, string> = {};
    const db = env.db;
    const repo = new RecordTimelineRepository({
      ...env.dbService,
      prepare: (sql: string) => {
        const plan = db
          .prepare(`EXPLAIN QUERY PLAN ${sql}`)
          .all(
            ...new Array((sql.match(/\?/g) ?? []).length).fill('x')
          ) as Array<{
          detail: string;
        }>;
        plans[sql] = plan.map((p) => p.detail).join(' | ');
        return db.prepare(sql);
      },
    } as never);
    const q = { entity_id: contactId, limit: 5 };
    repo.listInteractions(q);
    repo.listMeetings(q);
    repo.listNotes(q);
    repo.listFieldUpdates(q);
    repo.listMerges(q);

    const details = Object.values(plans);
    expect(details).toHaveLength(5);
    for (const detail of details) {
      expect(detail).toMatch(/USING (COVERING )?INDEX/);
      // The outer scan of each source must be an index search, not a full scan.
      expect(detail.split(' | ')[0]).toMatch(/^SEARCH /);
    }
  });
});
