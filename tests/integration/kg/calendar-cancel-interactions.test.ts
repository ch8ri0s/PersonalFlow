// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-54 / DW-55 — a cancelled calendar event stops counting as any attendee's
 * last interaction.
 *
 * Real SQLite end to end: the KG harness's real Entity/Relationship/Search
 * facades drive the REAL CalendarSyncService, with the interaction table and
 * the denormalized `entities.last_interaction_*` columns built by their real
 * migrations. The meeting is recorded by a first (live) sync pass through the
 * production attendee-link path, then cancelled by a second pass.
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
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { CalendarSyncService } from '../../../src/plugins/calendar-core/CalendarSyncService';
import type {
  CalendarEvent,
  ICalendarConnector,
} from '../../../src/plugins/calendar-core/types';
import type { CalendarSyncStateStore } from '../../../src/plugins/calendar-core/calendarSyncStateStore';

const EVENT_ID = 'evt-cancel-me';
const MEETING_AT = '2026-06-01T10:00:00.000Z';
const OLDER_EMAIL_AT = '2026-03-01T09:00:00.000Z';

describe('Cancelled calendar event clears last interaction (DW-54/DW-55)', () => {
  let env: KGTestEnvironment;
  let interactions: ContactInteractionRepository;

  beforeEach(async () => {
    env = await setupKGTestEnvironment();
    // The harness ships an FK-less mirror; swap in the real migration DDL.
    env.db.exec('DROP TABLE contact_interactions');
    await upContactInteractions(env.db as never);
    await upEntitiesLastInteraction(env.db as never);
    interactions = new ContactInteractionRepository(env.dbService);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await teardownKGTestEnvironment(env);
  });

  function unwrap<T>(
    result: { success: boolean; data?: T; error?: unknown },
    what: string
  ): T {
    if (!result.success || !result.data) {
      throw new Error(`${what} failed: ${String(result.error)}`);
    }
    return result.data;
  }

  /** A Contact owning an Email entity, so attendee linking resolves it. */
  async function createContactWithEmail(
    firstName: string,
    address: string
  ): Promise<string> {
    const contact = unwrap(
      await env.entityService.createEntity({
        type: 'Contact',
        name: `${firstName} Cancel`,
        data: { first_name: firstName, last_name: 'Cancel' },
      }),
      'create contact'
    );
    const email = unwrap(
      await env.entityService.createEntity({
        type: 'Email',
        name: address,
        data: { address },
      }),
      'create email'
    );
    unwrap(
      await env.relationshipService.createRelation({
        from: contact.id,
        to: email.id,
        type: 'has_email',
      }),
      'link email'
    );
    return contact.id;
  }

  function event(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
    return {
      externalId: EVENT_ID,
      calendarExternalId: 'cal-primary',
      title: 'Never held',
      startAt: MEETING_AT,
      endAt: '2026-06-01T11:00:00.000Z',
      isAllDay: false,
      attendees: [
        { email: 'ada@example.com', isOrganizer: false },
        { email: 'bob@example.com', isOrganizer: true },
      ],
      raw: {},
      ...overrides,
    } as CalendarEvent;
  }

  function syncOnce(events: CalendarEvent[]) {
    const connector = {
      providerId: 'google',
      listCalendars: vi.fn(async () => []),
      pullEvents: vi.fn(async () => ({
        events,
        nextCursor: { kind: 'google-sync-token', token: 't' },
        isFullResync: false,
      })),
      testConnection: vi.fn(async () => ({ ok: true })),
    } as unknown as ICalendarConnector;
    const store = {
      getCursor: async () => null,
      saveCursor: async () => {},
      recordFailure: async () => {},
    } as unknown as CalendarSyncStateStore;
    return new CalendarSyncService({
      entityService: env.entityService,
      relationshipService: env.relationshipService,
      searchService: env.searchService,
      syncStateStore: store,
      connector,
      interactionRepo: interactions,
    }).syncCalendar({ accountId: 'acct-1', calendarExternalId: 'cal-primary' });
  }

  const lastInteractionAt = (id: string) =>
    (
      env.db
        .prepare('SELECT last_interaction_at FROM entities WHERE id = ?')
        .get(id) as { last_interaction_at: string | null }
    ).last_interaction_at;

  const calendarRowCount = () =>
    (
      env.db
        .prepare(
          `SELECT COUNT(*) AS n FROM contact_interactions
           WHERE source = 'calendar' AND source_ref = ?`
        )
        .get(EVENT_ID) as { n: number }
    ).n;

  it('drops the meeting from both attendees: keeps the older recorded row, or NULL', async () => {
    const ada = await createContactWithEmail('Ada', 'ada@example.com');
    const bob = await createContactWithEmail('Bob', 'bob@example.com');
    interactions.recordInteraction({
      contact_id: ada,
      source: 'agent',
      interaction_type: 'email',
      occurred_at: OLDER_EMAIL_AT,
      source_ref: 'msg-older',
    });

    const live = await syncOnce([event()]);
    expect(live.created).toBe(1);
    expect(calendarRowCount()).toBe(2);
    // Story 89.5: a calendar row is history only — "Last contacted" stays on
    // what the user or an assistant recorded.
    expect(lastInteractionAt(ada)).toBe(OLDER_EMAIL_AT);
    expect(lastInteractionAt(bob)).toBeNull();

    const cancelled = await syncOnce([event({ isCancelled: true })]);

    expect(cancelled.cancelled).toBe(1);
    expect(calendarRowCount()).toBe(0);
    expect(lastInteractionAt(ada)).toBe(OLDER_EMAIL_AT);
    expect(lastInteractionAt(bob)).toBeNull();
    expect(interactions.getLatestInteraction(ada)).toMatchObject({
      occurred_at: OLDER_EMAIL_AT,
      source: 'agent',
    });
    expect(interactions.getLatestInteraction(bob)).toBeNull();
  });

  it('getLatestInteraction ignores a soft-deleted contact that still has rows', async () => {
    const ada = await createContactWithEmail('Ada', 'ada@example.com');
    interactions.recordInteraction({
      contact_id: ada,
      source: 'agent',
      interaction_type: 'email',
      occurred_at: OLDER_EMAIL_AT,
      source_ref: 'msg-older',
    });
    expect(interactions.getLatestInteraction(ada)).not.toBeNull();

    unwrap(await env.entityService.deleteEntity(ada), 'delete contact');

    expect(interactions.getLatestInteraction(ada)).toBeNull();
    expect(interactions.getLatestInteraction(ada, MEETING_AT)).toBeNull();
  });
});
