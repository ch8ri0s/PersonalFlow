// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 55.4 — CalendarSyncService records a `('calendar','meeting')`
 * interaction per linked attendee-contact, alongside (and independent of) the
 * existing `participated_in` relation write. Faked KG services, no SQLite.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CalendarSyncService } from '../../../../src/plugins/calendar-core/CalendarSyncService';
import type {
  ICalendarConnector,
  CalendarEvent,
  PullEventsResult,
} from '../../../../src/plugins/calendar-core/types';
import type { CalendarSyncStateStore } from '../../../../src/plugins/calendar-core/calendarSyncStateStore';
import { MEETING_ATTENDED_BY_RELATION } from '../../../../src/plugins/calendar-core/meetingEntity';
import type {
  RecordInteractionInput,
  InteractionRecorderLike,
} from '../../../../src/repositories/ContactInteractionRepository.types';

class FakeInteractionRecorder implements InteractionRecorderLike {
  readonly calls: RecordInteractionInput[] = [];
  private readonly rows = new Map<string, RecordInteractionInput>();
  recordInteraction(input: RecordInteractionInput): void {
    this.calls.push(input);
    const key = `${input.contact_id}|${input.source}|${input.source_ref}`;
    if (!this.rows.has(key)) this.rows.set(key, input);
  }
  get rowCount(): number {
    return this.rows.size;
  }
  rows_(): RecordInteractionInput[] {
    return [...this.rows.values()];
  }
}

/**
 * A recorder that throws on its FIRST call (transient DB error), then records
 * normally. Proves the sync loop's best-effort isolation.
 */
class ThrowOnceRecorder implements InteractionRecorderLike {
  readonly calls: RecordInteractionInput[] = [];
  private readonly rows = new Map<string, RecordInteractionInput>();
  private threw = false;
  recordInteraction(input: RecordInteractionInput): void {
    this.calls.push(input);
    if (!this.threw) {
      this.threw = true;
      throw new Error('transient DB error');
    }
    const key = `${input.contact_id}|${input.source}|${input.source_ref}`;
    if (!this.rows.has(key)) this.rows.set(key, input);
  }
  get rowCount(): number {
    return this.rows.size;
  }
  rows_(): RecordInteractionInput[] {
    return [...this.rows.values()];
  }
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    externalId: 'evt-1',
    calendarExternalId: 'cal-primary',
    title: 'Design review',
    startAt: '2026-05-01T10:00:00Z',
    endAt: '2026-05-01T11:00:00Z',
    isAllDay: false,
    attendees: [{ email: 'dana@acme.com', isOrganizer: false }],
    raw: {},
    ...overrides,
  } as CalendarEvent;
}

function makeConnector(pullResult: PullEventsResult): ICalendarConnector {
  return {
    providerId: 'google',
    listCalendars: vi.fn(async () => []),
    pullEvents: vi.fn(async () => pullResult),
    testConnection: vi.fn(async () => ({ ok: true })),
  } as unknown as ICalendarConnector;
}

function makeStore(): CalendarSyncStateStore {
  let cursor: any = null;
  return {
    async getCursor() {
      return cursor;
    },
    async saveCursor(_a: string, _c: string, next: any) {
      cursor = next;
    },
    async recordFailure() {},
  } as unknown as CalendarSyncStateStore;
}

function makeEntityService() {
  const entities: any[] = [];
  let nextId = 0;
  return {
    queryEntities: vi.fn(async () => ({
      success: true,
      data: { entities: [], total: 0, limit: 100, offset: 0 },
    })),
    createEntity: vi.fn(async (type: string, data: any) => {
      const e = { id: `ent-${nextId++}`, type, ...data, is_current: 1 };
      entities.push(e);
      return { success: true, data: e };
    }),
    updateEntity: vi.fn(async () => ({ success: true, data: {} })),
    deleteEntity: vi.fn(async () => ({ success: true, data: {} })),
  } as any;
}

/** Relationship double whose queryRelations serves both has_email lookup and
 * the participated_in existence guard from the same in-memory array. */
function makeRelationshipService(seed: any[] = []) {
  const relations: any[] = [...seed];
  const createRelation = vi.fn(async (opts: any) => {
    relations.push({
      id: `rel-${relations.length}`,
      from_entity_id: opts.from,
      to_entity_id: opts.to,
      relation_type: opts.type,
      is_current: 1,
    });
    return { success: true, data: relations[relations.length - 1] };
  });
  const queryRelations = vi.fn(async (opts: any) => {
    const matching = relations.filter((r) => {
      if (opts.from_entity_id && r.from_entity_id !== opts.from_entity_id)
        return false;
      if (opts.to_entity_id && r.to_entity_id !== opts.to_entity_id)
        return false;
      if (opts.relation_type && r.relation_type !== opts.relation_type)
        return false;
      if (opts.is_current === true && r.is_current !== 1) return false;
      return true;
    });
    return { success: true, data: matching };
  });
  return {
    relations,
    // No relationExists → forces the queryRelations fallback guard.
    service: { createRelation, queryRelations } as any,
    createRelation,
  };
}

function makeSearchService(map: Record<string, string[]>) {
  return {
    findByEmail: vi.fn(async (email: string) => ({
      success: true,
      data: (map[email.toLowerCase()] ?? []).map((id) => ({ id })),
    })),
  } as any;
}

describe('CalendarSyncService — interaction recording (Story 55.4)', () => {
  let recorder: FakeInteractionRecorder;
  let entitySvc: any;
  let relSvc: ReturnType<typeof makeRelationshipService>;
  let searchSvc: any;

  beforeEach(() => {
    recorder = new FakeInteractionRecorder();
    entitySvc = makeEntityService();
    // Seed the has_email back-lookup: email-dana is owned by contact-dana.
    relSvc = makeRelationshipService([
      {
        id: 'he-1',
        from_entity_id: 'contact-dana',
        to_entity_id: 'email-dana',
        relation_type: 'has_email',
        is_current: 1,
      },
    ]);
    searchSvc = makeSearchService({ 'dana@acme.com': ['email-dana'] });
  });

  function makeService(connector: ICalendarConnector) {
    return new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: relSvc.service,
      searchService: searchSvc,
      syncStateStore: makeStore(),
      connector,
      interactionRepo: recorder,
    });
  }

  it('records a calendar/meeting interaction per linked attendee, and still writes participated_in', async () => {
    const connector = makeConnector({
      events: [makeEvent()],
      nextCursor: { kind: 'google-sync-token', token: 't' } as any,
      isFullResync: false,
    });

    const outcome = await makeService(connector).syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });

    // participated_in still written (existing behavior unchanged).
    expect(outcome.attendeesLinked).toBe(1);
    expect(relSvc.createRelation).toHaveBeenCalledTimes(1);
    expect(relSvc.createRelation.mock.calls[0][0]).toMatchObject({
      from: 'contact-dana',
      type: MEETING_ATTENDED_BY_RELATION,
    });

    // Interaction recorded with correct provenance.
    expect(recorder.rowCount).toBe(1);
    expect(recorder.rows_()[0]).toEqual({
      contact_id: 'contact-dana',
      source: 'calendar',
      interaction_type: 'meeting',
      occurred_at: '2026-05-01T10:00:00Z',
      source_ref: 'evt-1',
    });
  });

  it('is idempotent on re-sync: same event twice → one interaction row, unchanged timestamp', async () => {
    const connector = makeConnector({
      events: [makeEvent()],
      nextCursor: { kind: 'google-sync-token', token: 't' } as any,
      isFullResync: false,
    });
    const svc = makeService(connector);

    await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });
    // Second pass — findExistingMeeting still returns none in this double, but
    // the interaction store dedups on (contact, source, externalId).
    await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });

    expect(recorder.rowCount).toBe(1);
    expect(recorder.rows_()[0].occurred_at).toBe('2026-05-01T10:00:00Z');
    // The recorder was invoked on both passes; dedup collapsed them.
    expect(recorder.calls).toHaveLength(2);
  });

  it('records nothing for an unmatched attendee (no orphan rows)', async () => {
    searchSvc = makeSearchService({}); // dana no longer resolves
    const connector = makeConnector({
      events: [makeEvent()],
      nextCursor: { kind: 'google-sync-token', token: 't' } as any,
      isFullResync: false,
    });
    await makeService(connector).syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });
    expect(recorder.rowCount).toBe(0);
  });

  it('best-effort: a recordInteraction that throws does not abort the sync loop — later events still record', async () => {
    const throwing = new ThrowOnceRecorder();
    const connector = makeConnector({
      events: [
        makeEvent({ externalId: 'evt-1' }),
        makeEvent({ externalId: 'evt-2' }),
      ],
      nextCursor: { kind: 'google-sync-token', token: 't' } as any,
      isFullResync: false,
    });
    const svc = new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: relSvc.service,
      searchService: searchSvc,
      syncStateStore: makeStore(),
      connector,
      interactionRepo: throwing,
    });

    const outcome = await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });

    // Both events processed despite the first interaction write throwing.
    expect(outcome.synced).toBe(2);
    expect(throwing.calls).toHaveLength(2);
    // First call (evt-1) threw and was swallowed; evt-2 still recorded.
    expect(throwing.rowCount).toBe(1);
    expect(throwing.rows_()[0].source_ref).toBe('evt-2');
  });

  it('does not record interactions when no store is wired (relation-only legacy path)', async () => {
    const connector = makeConnector({
      events: [makeEvent()],
      nextCursor: { kind: 'google-sync-token', token: 't' } as any,
      isFullResync: false,
    });
    const svc = new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: relSvc.service,
      searchService: searchSvc,
      syncStateStore: makeStore(),
      connector,
      // interactionRepo omitted
    });
    const outcome = await svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });
    expect(outcome.attendeesLinked).toBe(1);
    expect(recorder.rowCount).toBe(0);
  });
});
