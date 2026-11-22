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
  CalendarInteractionStoreLike,
} from '../../../../src/repositories/ContactInteractionRepository.types';
import { logger } from '../../../../src/utils/logger';

class FakeInteractionRecorder implements CalendarInteractionStoreLike {
  readonly calls: RecordInteractionInput[] = [];
  readonly removeCalls: Array<[string, string]> = [];
  readonly recomputed: string[] = [];
  private readonly rows = new Map<string, RecordInteractionInput>();
  recordInteraction(input: RecordInteractionInput): void {
    this.calls.push(input);
    const key = `${input.contact_id}|${input.source}|${input.source_ref}`;
    if (!this.rows.has(key)) this.rows.set(key, input);
  }
  removeBySourceRef(source: string, sourceRef: string): string[] {
    this.removeCalls.push([source, sourceRef]);
    const removed = new Set<string>();
    for (const [key, row] of this.rows) {
      if (row.source === source && row.source_ref === sourceRef) {
        this.rows.delete(key);
        removed.add(row.contact_id);
      }
    }
    return [...removed];
  }
  recomputeLastInteraction(contactId: string): void {
    this.recomputed.push(contactId);
  }
  seed(input: RecordInteractionInput): void {
    this.rows.set(
      `${input.contact_id}|${input.source}|${input.source_ref}`,
      input
    );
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
class ThrowOnceRecorder implements CalendarInteractionStoreLike {
  readonly calls: RecordInteractionInput[] = [];
  removeBySourceRef(): string[] {
    return [];
  }
  recomputeLastInteraction(): void {}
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

describe('CalendarSyncService — cancelled events clear interactions (DW-54)', () => {
  const cursor = { kind: 'google-sync-token', token: 't' } as any;
  const row = (
    contactId: string,
    overrides: Partial<RecordInteractionInput> = {}
  ): RecordInteractionInput => ({
    contact_id: contactId,
    source: 'calendar',
    interaction_type: 'meeting',
    occurred_at: '2026-05-01T10:00:00Z',
    source_ref: 'evt-1',
    ...overrides,
  });

  function makeDeps(
    repo: CalendarInteractionStoreLike,
    events: CalendarEvent[],
    existingMeetingId: string | null
  ) {
    const entitySvc = makeEntityService();
    entitySvc.queryEntities = vi.fn(async () => ({
      success: true,
      data: {
        entities: existingMeetingId ? [{ id: existingMeetingId }] : [],
        total: existingMeetingId ? 1 : 0,
        limit: 1,
        offset: 0,
      },
    }));
    const store = makeStore();
    const saveCursor = vi.spyOn(store, 'saveCursor');
    const svc = new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: makeRelationshipService().service,
      searchService: makeSearchService({}),
      syncStateStore: store,
      connector: makeConnector({
        events,
        nextCursor: cursor,
        isFullResync: false,
      }),
      interactionRepo: repo,
    });
    return { svc, entitySvc, saveCursor };
  }

  const sync = (svc: CalendarSyncService) =>
    svc.syncCalendar({
      accountId: 'acct-1',
      calendarExternalId: 'cal-primary',
    });

  it('known meeting: soft-deletes it, removes its calendar rows and recomputes each attendee', async () => {
    const repo = new FakeInteractionRecorder();
    repo.seed(row('contact-a'));
    repo.seed(row('contact-b'));
    // Untouched: another channel with the same ref, and another event.
    repo.seed(row('contact-a', { source: 'gmail', interaction_type: 'email' }));
    repo.seed(row('contact-a', { source_ref: 'evt-2' }));
    const { svc, entitySvc } = makeDeps(
      repo,
      [makeEvent({ isCancelled: true })],
      'meeting-1'
    );

    const outcome = await sync(svc);

    expect(entitySvc.deleteEntity).toHaveBeenCalledWith('meeting-1');
    expect(outcome.cancelled).toBe(1);
    expect(repo.removeCalls).toEqual([['calendar', 'evt-1']]);
    expect(repo.recomputed.sort()).toEqual(['contact-a', 'contact-b']);
    expect(
      repo
        .rows_()
        .map((r) => `${r.source}|${r.source_ref}`)
        .sort()
    ).toEqual(['calendar|evt-2', 'gmail|evt-1']);
  });

  it('unknown meeting: stray rows are still removed and recomputed, cancelled count unchanged', async () => {
    const repo = new FakeInteractionRecorder();
    repo.seed(row('contact-a'));
    const { svc, entitySvc } = makeDeps(
      repo,
      [makeEvent({ isCancelled: true })],
      null
    );

    const outcome = await sync(svc);

    expect(entitySvc.deleteEntity).not.toHaveBeenCalled();
    expect(outcome.cancelled).toBe(0);
    expect(repo.removeCalls).toEqual([['calendar', 'evt-1']]);
    expect(repo.recomputed).toEqual(['contact-a']);
    expect(repo.rowCount).toBe(0);
  });

  it('nothing recorded: removal finds no rows and recomputes nobody', async () => {
    const repo = new FakeInteractionRecorder();
    const { svc } = makeDeps(repo, [makeEvent({ isCancelled: true })], null);

    await sync(svc);

    expect(repo.removeCalls).toEqual([['calendar', 'evt-1']]);
    expect(repo.recomputed).toEqual([]);
  });

  it('removal throwing is logged, and the pass continues and saves the cursor', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    const repo = new FakeInteractionRecorder();
    repo.seed(row('contact-b', { source_ref: 'evt-2' }));
    const original = repo.removeBySourceRef.bind(repo);
    repo.removeBySourceRef = vi.fn((source: string, ref: string) => {
      if (ref === 'evt-1') throw new Error('disk I/O error');
      return original(source, ref);
    });
    const { svc, saveCursor } = makeDeps(
      repo,
      [
        makeEvent({ externalId: 'evt-1', isCancelled: true }),
        makeEvent({ externalId: 'evt-2', isCancelled: true }),
      ],
      null
    );

    const outcome = await sync(svc);

    expect(outcome.synced).toBe(2);
    expect(warn).toHaveBeenCalledWith(
      'CalendarSyncService: cancelled-event interaction cleanup failed',
      expect.objectContaining({ externalId: 'evt-1', error: 'disk I/O error' })
    );
    expect(repo.recomputed).toEqual(['contact-b']);
    expect(saveCursor).toHaveBeenCalledWith('acct-1', 'cal-primary', cursor);
    warn.mockRestore();
  });

  it('two accounts sharing an externalId: keeps rows while a live copy exists elsewhere, removes them once none is left', async () => {
    const repo = new FakeInteractionRecorder();
    repo.seed(row('contact-a'));
    // Live Meetings by account; the cancelling account (acct-1) owns meeting-1.
    const live = new Map<string, string>([
      ['meeting-1', 'acct-1'],
      ['meeting-2', 'acct-2'],
    ]);
    const { svc, entitySvc } = makeDeps(
      repo,
      [makeEvent({ isCancelled: true })],
      null
    );
    entitySvc.queryEntities = vi.fn(async (filter: any) => {
      const entities = [...live]
        .filter(
          ([, account]) =>
            filter.properties.calendarAccountId === undefined ||
            filter.properties.calendarAccountId === account
        )
        .map(([id, account]) => ({
          id,
          properties: { externalId: 'evt-1', calendarAccountId: account },
        }));
      return {
        success: true,
        data: { entities, total: entities.length, limit: 1, offset: 0 },
      };
    });
    entitySvc.deleteEntity = vi.fn(async (id: string) => {
      live.delete(id);
      return { success: true, data: {} };
    });

    // acct-2 still holds a live copy → nothing removed.
    await sync(svc);
    expect(entitySvc.deleteEntity).toHaveBeenCalledWith('meeting-1');
    expect(repo.removeCalls).toEqual([]);
    expect(repo.rowCount).toBe(1);

    // acct-2's copy is gone too → its cancellation removes the rows.
    const second = new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: makeRelationshipService().service,
      searchService: makeSearchService({}),
      syncStateStore: makeStore(),
      connector: makeConnector({
        events: [makeEvent({ isCancelled: true })],
        nextCursor: cursor,
        isFullResync: false,
      }),
      interactionRepo: repo,
    });
    await second.syncCalendar({
      accountId: 'acct-2',
      calendarExternalId: 'cal-primary',
    });
    expect(entitySvc.deleteEntity).toHaveBeenCalledWith('meeting-2');
    expect(repo.removeCalls).toEqual([['calendar', 'evt-1']]);
    expect(repo.recomputed).toEqual(['contact-a']);
    expect(repo.rowCount).toBe(0);
  });

  it('is a no-op on cancellation when no interaction store is wired', async () => {
    const entitySvc = makeEntityService();
    const svc = new CalendarSyncService({
      entityService: entitySvc,
      relationshipService: makeRelationshipService().service,
      searchService: makeSearchService({}),
      syncStateStore: makeStore(),
      connector: makeConnector({
        events: [makeEvent({ isCancelled: true })],
        nextCursor: cursor,
        isFullResync: false,
      }),
    });
    await expect(sync(svc)).resolves.toMatchObject({ synced: 1, cancelled: 0 });
  });
});
