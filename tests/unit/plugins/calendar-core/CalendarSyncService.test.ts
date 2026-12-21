// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for CalendarSyncService (CAL-3).
 *
 * The service orchestrates:
 *   load cursor -> connector.pullEvents -> eventToMeeting / linkAttendees
 *   -> upsert Meeting entities -> create participated_in relations in the
 *      canonical Contact -> Meeting direction (#589)
 *   -> persist cursor + sync metadata
 *
 * Real-world dependencies (EntityService, RelationshipService, SearchService,
 * connector, cursor store) are faked here with minimal in-memory shims so we
 * exercise the orchestration logic end-to-end without touching SQLite.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CalendarSyncService } from '../../../../src/plugins/calendar-core/CalendarSyncService';
import type {
  ICalendarConnector,
  CalendarEvent,
  PullEventsResult,
  SyncCursor,
} from '../../../../src/plugins/calendar-core/types';
import type { CalendarSyncStateStore } from '../../../../src/plugins/calendar-core/calendarSyncStateStore';

// ---------------------------------------------------------------------------
// Test doubles
// ---------------------------------------------------------------------------

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    externalId: 'evt-1',
    calendarExternalId: 'cal-primary',
    title: 'Design review',
    startAt: '2026-05-01T10:00:00Z',
    endAt: '2026-05-01T11:00:00Z',
    isAllDay: false,
    attendees: [],
    raw: {},
    ...overrides,
  };
}

function makeConnector(
  pullResult: PullEventsResult,
  providerId: 'google' | 'microsoft' | 'caldav' = 'google'
): ICalendarConnector {
  return {
    providerId,
    listCalendars: vi.fn(async () => []),
    pullEvents: vi.fn(async () => pullResult),
    testConnection: vi.fn(async () => ({ ok: true })),
  };
}

function makeStore(
  initialCursor: SyncCursor | null = null
): CalendarSyncStateStore & {
  saved: Array<{
    accountId: string;
    calendarExternalId: string;
    cursor: SyncCursor;
  }>;
  failures: Array<{
    accountId: string;
    calendarExternalId: string;
    error: string;
  }>;
} {
  let cursor = initialCursor;
  const saved: any[] = [];
  const failures: any[] = [];
  return {
    async getCursor() {
      return cursor;
    },
    async saveCursor(accountId, calendarExternalId, nextCursor) {
      cursor = nextCursor;
      saved.push({ accountId, calendarExternalId, cursor: nextCursor });
    },
    async recordFailure(accountId, calendarExternalId, error) {
      failures.push({ accountId, calendarExternalId, error });
    },
    saved,
    failures,
  };
}

function makeEntityService(preExisting: Array<Partial<any>> = []) {
  const entities: any[] = preExisting.map((e, i) => ({
    id: e.id ?? `ent-${i}`,
    type: e.type ?? 'Meeting',
    name: e.name ?? null,
    properties: e.properties ?? {},
    is_current: 1,
    confidence: 1,
    created_at: '',
    updated_at: '',
    deleted_at: null,
  }));
  let nextId = preExisting.length;

  const queryEntities = vi.fn(async (filter: any) => {
    const matching = entities.filter((e) => {
      if (filter.type && e.type !== filter.type) return false;
      if (filter.is_current === true && e.is_current !== 1) return false;
      if (filter.properties) {
        for (const [k, v] of Object.entries(filter.properties)) {
          if (e.properties?.[k] !== v) return false;
        }
      }
      return true;
    });
    return {
      success: true,
      data: {
        entities: matching,
        total: matching.length,
        limit: 100,
        offset: 0,
      },
    };
  });
  const createEntity = vi.fn(async (type: string, data: any) => {
    const e = {
      id: `ent-${nextId++}`,
      type,
      name: data.name ?? null,
      properties: data.properties ?? {},
      source: data.source,
      source_metadata: data.source_metadata,
      is_current: 1,
      confidence: 1,
      created_at: '',
      updated_at: '',
      deleted_at: null,
    };
    entities.push(e);
    return { success: true, data: e };
  });
  const updateEntity = vi.fn(async (id: string, updates: any) => {
    const e = entities.find((x) => x.id === id);
    if (!e) return { success: false, error: 'not found' };
    Object.assign(e, updates);
    if (updates.properties) e.properties = updates.properties;
    return { success: true, data: e };
  });
  const deleteEntity = vi.fn(async (id: string) => {
    const e = entities.find((x) => x.id === id);
    if (!e) return { success: false, error: 'not found' };
    e.is_current = 0;
    return { success: true, data: { deleted: true } };
  });

  return {
    entities,
    service: {
      queryEntities,
      createEntity,
      updateEntity,
      deleteEntity,
    } as any,
    queryEntities,
    createEntity,
    updateEntity,
    deleteEntity,
  };
}

function makeRelationshipService() {
  const relations: any[] = [];
  const createRelation = vi.fn(async (opts: any) => {
    const r = {
      id: `rel-${relations.length}`,
      from_entity_id: opts.from,
      to_entity_id: opts.to,
      relation_type: opts.type,
      properties: opts.properties ?? {},
      is_current: 1,
      confidence: opts.confidence ?? 1,
      created_at: '',
      updated_at: '',
      deleted_at: null,
    };
    relations.push(r);
    return { success: true, data: r };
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
  const relationExists = vi.fn(
    async (from: string, to: string, type: string) => {
      // RelationshipServiceFacade.relationExists returns ServiceResult<boolean>,
      // not Promise<boolean> — match the real shape so the production unwrap
      // in CalendarSyncService.participatedRelationExists is exercised.
      const found = relations.some(
        (r) =>
          r.from_entity_id === from &&
          r.to_entity_id === to &&
          r.relation_type === type &&
          r.is_current === 1
      );
      return { success: true, data: found };
    }
  );

  return {
    relations,
    service: { createRelation, queryRelations, relationExists } as any,
    createRelation,
    queryRelations,
    relationExists,
  };
}

function makeSearchService(emailsByAddress: Record<string, string[]> = {}) {
  const findByEmail = vi.fn(async (email: string) => {
    const ids = emailsByAddress[email.toLowerCase()] ?? [];
    return { success: true, data: ids.map((id) => ({ id })) };
  });
  return { service: { findByEmail } as any, findByEmail };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CalendarSyncService', () => {
  let store: ReturnType<typeof makeStore>;
  let entitySvc: ReturnType<typeof makeEntityService>;
  let relSvc: ReturnType<typeof makeRelationshipService>;
  let searchSvc: ReturnType<typeof makeSearchService>;

  beforeEach(() => {
    store = makeStore();
    entitySvc = makeEntityService();
    relSvc = makeRelationshipService();
    searchSvc = makeSearchService();
  });

  function makeService(connector: ICalendarConnector) {
    return new CalendarSyncService({
      entityService: entitySvc.service,
      relationshipService: relSvc.service,
      searchService: searchSvc.service,
      syncStateStore: store,
      connector,
    });
  }

  describe('first sync (no prior cursor)', () => {
    it('loads null cursor, pulls, and creates a new Meeting per event', async () => {
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'evt-1', title: 'Design review' })],
        nextCursor: { kind: 'google-sync-token', token: 'next-token' },
        isFullResync: false,
      });

      const svc = makeService(connector);
      const result = await svc.syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(connector.pullEvents).toHaveBeenCalledWith(
        'acct-1',
        'cal-primary',
        null
      );
      expect(entitySvc.createEntity).toHaveBeenCalledTimes(1);
      const [type, data] = entitySvc.createEntity.mock.calls[0];
      expect(type).toBe('Meeting');
      expect(data.name).toBe('Design review');
      expect(data.properties.externalId).toBe('evt-1');
      expect(data.properties.calendarAccountId).toBe('acct-1');
      expect(data.properties.provider).toBe('google');
      expect(result).toMatchObject({
        created: 1,
        updated: 0,
        cancelled: 0,
        attendeesLinked: 0,
        isFullResync: false,
      });
    });

    it('persists the next cursor via the sync state store', async () => {
      const nextCursor: SyncCursor = {
        kind: 'google-sync-token',
        token: 'next-token',
      };
      const connector = makeConnector({
        events: [makeEvent()],
        nextCursor,
        isFullResync: false,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(store.saved).toHaveLength(1);
      expect(store.saved[0]).toEqual({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
        cursor: nextCursor,
      });
    });
  });

  describe('subsequent sync (existing cursor)', () => {
    it('passes the stored cursor to connector.pullEvents', async () => {
      const existing: SyncCursor = {
        kind: 'google-sync-token',
        token: 'prev-token',
      };
      store = makeStore(existing);
      const connector = makeConnector({
        events: [],
        nextCursor: { kind: 'google-sync-token', token: 'new-token' },
        isFullResync: false,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(connector.pullEvents).toHaveBeenCalledWith(
        'acct-1',
        'cal-primary',
        existing
      );
    });

    it('updates an existing Meeting entity when externalId already persisted', async () => {
      entitySvc = makeEntityService([
        {
          id: 'meeting-1',
          type: 'Meeting',
          name: 'Old title',
          properties: {
            externalId: 'evt-1',
            calendarAccountId: 'acct-1',
            calendarExternalId: 'cal-primary',
            provider: 'google',
            startAt: '2026-05-01T10:00:00Z',
            endAt: '2026-05-01T11:00:00Z',
            isAllDay: false,
          },
        },
      ]);
      const connector = makeConnector({
        events: [
          makeEvent({
            externalId: 'evt-1',
            title: 'Updated title',
          }),
        ],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      const result = await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(entitySvc.createEntity).not.toHaveBeenCalled();
      expect(entitySvc.updateEntity).toHaveBeenCalledTimes(1);
      const [id, updates] = entitySvc.updateEntity.mock.calls[0];
      expect(id).toBe('meeting-1');
      expect(updates.name).toBe('Updated title');
      expect(result).toMatchObject({ created: 0, updated: 1 });
    });
  });

  describe('attendee linking', () => {
    it('creates participated_in relations for each matched attendee', async () => {
      searchSvc = makeSearchService({
        'alice@example.com': ['email-alice'],
        'bob@example.com': ['email-bob'],
      });
      // Pre-seed has_email relations so the linker finds contact owners.
      const relSvc2 = makeRelationshipService();
      relSvc = relSvc2;
      relSvc.relations.push(
        {
          id: 'r1',
          from_entity_id: 'contact-alice',
          to_entity_id: 'email-alice',
          relation_type: 'has_email',
          properties: {},
          is_current: 1,
          confidence: 1,
          created_at: '',
          updated_at: '',
          deleted_at: null,
        },
        {
          id: 'r2',
          from_entity_id: 'contact-bob',
          to_entity_id: 'email-bob',
          relation_type: 'has_email',
          properties: {},
          is_current: 1,
          confidence: 1,
          created_at: '',
          updated_at: '',
          deleted_at: null,
        }
      );

      const connector = makeConnector({
        events: [
          makeEvent({
            attendees: [
              { email: 'alice@example.com', responseStatus: 'accepted' },
              { email: 'bob@example.com', responseStatus: 'tentative' },
            ],
          }),
        ],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      const result = await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      // Expect two participated_in relations in the canonical
      // Contact -> Meeting direction (#589): contact = from, meeting = to.
      const participated = relSvc.relations.filter(
        (r) => r.relation_type === 'participated_in'
      );
      expect(participated).toHaveLength(2);
      const contactIds = participated
        .map((r) => r.from_entity_id)
        .sort((a, b) => a.localeCompare(b));
      expect(contactIds).toEqual(['contact-alice', 'contact-bob']);
      // Relations should point at the newly created Meeting.
      const meetings = entitySvc.entities.filter((e) => e.type === 'Meeting');
      expect(meetings).toHaveLength(1);
      for (const r of participated) {
        expect(r.to_entity_id).toBe(meetings[0].id);
      }
      expect(result.attendeesLinked).toBe(2);
    });

    it('stores unmatched attendees on Meeting.properties.unmatchedAttendees', async () => {
      searchSvc = makeSearchService({}); // nothing matches
      const connector = makeConnector({
        events: [
          makeEvent({
            attendees: [{ email: 'stranger@example.com', name: 'Stranger' }],
          }),
        ],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      const [, data] = entitySvc.createEntity.mock.calls[0];
      expect(data.properties.unmatchedAttendees).toEqual([
        { email: 'stranger@example.com', name: 'Stranger' },
      ]);
    });

    it('clears stale unmatched/ambiguous lists once attendees get matched', async () => {
      // Seed an existing Meeting whose earlier sync left stale attendee lists.
      entitySvc = makeEntityService([
        {
          id: 'meeting-1',
          type: 'Meeting',
          name: 'Design review',
          properties: {
            externalId: 'evt-1',
            calendarAccountId: 'acct-1',
            calendarExternalId: 'cal-primary',
            provider: 'google',
            startAt: '2026-05-01T10:00:00Z',
            endAt: '2026-05-01T11:00:00Z',
            isAllDay: false,
            unmatchedAttendees: [{ email: 'alice@example.com' }],
            ambiguousAttendees: { 'bob@example.com': ['c1', 'c2'] },
          },
        },
      ]);
      // This pass: alice now matches a single contact, bob left the event.
      relSvc.relations.push({
        id: 'r1',
        from_entity_id: 'contact-alice',
        to_entity_id: 'email-alice',
        relation_type: 'has_email',
        properties: {},
        is_current: 1,
        confidence: 1,
        created_at: '',
        updated_at: '',
        deleted_at: null,
      });
      searchSvc = makeSearchService({ 'alice@example.com': ['email-alice'] });

      const connector = makeConnector({
        events: [makeEvent({ attendees: [{ email: 'alice@example.com' }] })],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      // Both keys must be written EVERY pass (empty when resolved) — the
      // entity update merge retains absent keys, so omitting them would leave
      // the stale lists behind forever.
      const [, updates] = entitySvc.updateEntity.mock.calls[0];
      expect(updates.properties.unmatchedAttendees).toEqual([]);
      expect(updates.properties.ambiguousAttendees).toEqual({});
    });

    it('does not create duplicate participated_in relations on re-sync', async () => {
      // Seed: one existing Meeting AND an existing participated_in relation.
      entitySvc = makeEntityService([
        {
          id: 'meeting-1',
          type: 'Meeting',
          name: 'Design review',
          properties: {
            externalId: 'evt-1',
            calendarAccountId: 'acct-1',
            calendarExternalId: 'cal-primary',
            provider: 'google',
            startAt: '2026-05-01T10:00:00Z',
            endAt: '2026-05-01T11:00:00Z',
            isAllDay: false,
          },
        },
      ]);
      relSvc.relations.push(
        {
          id: 'has-email-alice',
          from_entity_id: 'contact-alice',
          to_entity_id: 'email-alice',
          relation_type: 'has_email',
          properties: {},
          is_current: 1,
          confidence: 1,
          created_at: '',
          updated_at: '',
          deleted_at: null,
        },
        {
          id: 'participated-1',
          from_entity_id: 'contact-alice',
          to_entity_id: 'meeting-1',
          relation_type: 'participated_in',
          properties: {},
          is_current: 1,
          confidence: 1,
          created_at: '',
          updated_at: '',
          deleted_at: null,
        }
      );
      searchSvc = makeSearchService({
        'alice@example.com': ['email-alice'],
      });

      const connector = makeConnector({
        events: [
          makeEvent({
            attendees: [{ email: 'alice@example.com' }],
          }),
        ],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      const participated = relSvc.relations.filter(
        (r) => r.relation_type === 'participated_in'
      );
      expect(participated).toHaveLength(1); // unchanged — no duplicate
    });
  });

  describe('cancellation', () => {
    it('soft-deletes the Meeting when event.isCancelled is true', async () => {
      entitySvc = makeEntityService([
        {
          id: 'meeting-1',
          type: 'Meeting',
          properties: {
            externalId: 'evt-1',
            calendarAccountId: 'acct-1',
            calendarExternalId: 'cal-primary',
            provider: 'google',
            startAt: 's',
            endAt: 'e',
            isAllDay: false,
          },
        },
      ]);
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'evt-1', isCancelled: true })],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      const result = await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(entitySvc.deleteEntity).toHaveBeenCalledWith('meeting-1');
      expect(result.cancelled).toBe(1);
    });

    it('skips a cancellation for an unknown event (never synced here)', async () => {
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'ghost', isCancelled: true })],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      });

      const result = await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(entitySvc.deleteEntity).not.toHaveBeenCalled();
      expect(entitySvc.createEntity).not.toHaveBeenCalled();
      expect(result.cancelled).toBe(0);
    });
  });

  describe('error handling', () => {
    it('does not save the cursor when Meeting create fails', async () => {
      entitySvc.createEntity.mockResolvedValue({
        success: false,
        error: 'Meeting title is required, Meeting start_time is required',
      });
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'evt-lost' })],
        nextCursor: { kind: 'google-sync-token', token: 'must-not-persist' },
        isFullResync: false,
      });

      await expect(
        makeService(connector).syncCalendar({
          accountId: 'acct-1',
          calendarExternalId: 'cal-primary',
        })
      ).rejects.toThrow('Meeting title is required');

      expect(store.saved).toHaveLength(0);
      expect(store.failures).toHaveLength(1);
      expect(store.failures[0]).toMatchObject({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
        error: 'Meeting title is required, Meeting start_time is required',
      });
    });

    it('does not save the cursor when Meeting update fails', async () => {
      entitySvc = makeEntityService([
        {
          id: 'meeting-1',
          type: 'Meeting',
          properties: {
            externalId: 'evt-1',
            calendarAccountId: 'acct-1',
          },
        },
      ]);
      entitySvc.updateEntity.mockResolvedValue({
        success: false,
        error: 'Entity meeting-1 not found',
      });
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'evt-1', title: 'Renamed' })],
        nextCursor: { kind: 'google-sync-token', token: 'must-not-persist' },
        isFullResync: false,
      });

      await expect(
        makeService(connector).syncCalendar({
          accountId: 'acct-1',
          calendarExternalId: 'cal-primary',
        })
      ).rejects.toThrow('Entity meeting-1 not found');

      expect(store.saved).toHaveLength(0);
      expect(store.failures).toHaveLength(1);
    });

    it('does not create a duplicate or save the cursor when the existing-meeting lookup fails', async () => {
      entitySvc.queryEntities.mockResolvedValue({
        success: false,
        error: 'database locked',
      });
      const connector = makeConnector({
        events: [makeEvent({ externalId: 'evt-1' })],
        nextCursor: { kind: 'google-sync-token', token: 'must-not-persist' },
        isFullResync: false,
      });

      await expect(
        makeService(connector).syncCalendar({
          accountId: 'acct-1',
          calendarExternalId: 'cal-primary',
        })
      ).rejects.toThrow('database locked');

      expect(entitySvc.createEntity).not.toHaveBeenCalled();
      expect(store.saved).toHaveLength(0);
      expect(store.failures).toHaveLength(1);
    });

    it('records failure and does not save cursor when connector throws', async () => {
      const connector: ICalendarConnector = {
        providerId: 'google',
        listCalendars: vi.fn(),
        pullEvents: vi.fn(async () => {
          throw new Error('rate limited');
        }),
        testConnection: vi.fn(),
      };

      const svc = makeService(connector);
      await expect(
        svc.syncCalendar({
          accountId: 'acct-1',
          calendarExternalId: 'cal-primary',
        })
      ).rejects.toThrow('rate limited');

      expect(store.saved).toHaveLength(0);
      expect(store.failures).toHaveLength(1);
      expect(store.failures[0]).toMatchObject({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
        error: 'rate limited',
      });
    });
  });

  describe('full resync flag', () => {
    it('reports isFullResync in the outcome when connector returns it', async () => {
      const connector = makeConnector({
        events: [makeEvent()],
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: true,
      });

      const result = await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(result.isFullResync).toBe(true);
    });

    it('resets the stored cursor when the connector reports a full resync (410)', async () => {
      store = makeStore({ kind: 'google-sync-token', token: 'stale-token' });
      // A 410-Gone pull: the connector returns the empty cursor + the
      // full-resync flag — the ONE case where overwriting the cursor is right.
      const connector = makeConnector({
        events: [],
        nextCursor: { kind: 'google-sync-token', token: '' },
        isFullResync: true,
      });

      await makeService(connector).syncCalendar({
        accountId: 'acct-1',
        calendarExternalId: 'cal-primary',
      });

      expect(store.saved).toHaveLength(1);
      expect(store.saved[0].cursor).toEqual({
        kind: 'google-sync-token',
        token: '',
      });
      expect(store.failures).toHaveLength(0);
    });
  });
});
