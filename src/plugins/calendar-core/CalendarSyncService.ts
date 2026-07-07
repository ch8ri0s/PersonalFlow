// SPDX-License-Identifier: EUPL-1.2
/**
 * CalendarSyncService — orchestrates one sync pass for a (account, calendar)
 * pair. Provider-agnostic: it only talks to `ICalendarConnector` and the
 * three KG services (Entity, Relationship, Search).
 *
 * Responsibilities:
 *   1. Load cursor from `CalendarSyncStateStore` (null = first sync).
 *   2. Call `connector.pullEvents(...)`.
 *   3. For each event: upsert a Meeting entity; link matched attendees as
 *      `participated_in` relations in the canonical Contact -> Meeting
 *      direction (contact = from_entity_id, meeting = to_entity_id — the
 *      direction every cache/rebuild consumer expects, see #589); store
 *      unmatched/ambiguous attendees on the Meeting properties. Soft-delete
 *      when the event is cancelled.
 *   4. On success: persist `nextCursor` via the store.
 *   5. On failure: record the error via the store (keeping the prior cursor
 *      intact) and re-throw so the caller can back off.
 *
 * Intentionally NOT in scope for CAL-3:
 *   - Full-resync reconciliation (orphaned-Meeting cleanup) — we only
 *     surface `isFullResync` in the outcome so callers can schedule a
 *     follow-up pass when that story lands.
 *   - Promoting unmatched attendees to new Contact entities.
 *   - Parallelism across calendars — one account+calendar per call.
 */

import type { ICalendarConnector, CalendarEvent } from './types';
import type { CalendarSyncStateStore } from './calendarSyncStateStore';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import { eventToMeeting } from './eventToMeeting';
import { linkAttendees } from './attendeeLinker';
import {
  MEETING_ATTENDED_BY_RELATION,
  type MeetingProperties,
} from './meetingEntity';

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface CalendarSyncServiceDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  syncStateStore: CalendarSyncStateStore;
  connector: ICalendarConnector;
}

export interface SyncCalendarOptions {
  accountId: string;
  calendarExternalId: string;
}

export interface SyncOutcome {
  /** Number of incoming events that were processed (including cancellations). */
  synced: number;
  /** Newly created Meeting entities in this pass. */
  created: number;
  /** Existing Meetings whose properties were refreshed this pass. */
  updated: number;
  /** Meetings soft-deleted because their upstream event was cancelled. */
  cancelled: number;
  /** Total `participated_in` relations created this pass (excludes pre-existing). */
  attendeesLinked: number;
  /**
   * True when the connector asked for a full resync (cursor rejected).
   * CAL-3 does not itself reconcile orphaned Meetings — a later story does.
   */
  isFullResync: boolean;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

export class CalendarSyncService {
  constructor(private readonly deps: CalendarSyncServiceDeps) {}

  async syncCalendar(options: SyncCalendarOptions): Promise<SyncOutcome> {
    const { accountId, calendarExternalId } = options;
    const { connector, syncStateStore } = this.deps;

    const priorCursor = await syncStateStore.getCursor(
      accountId,
      calendarExternalId
    );

    let pullResult;
    try {
      pullResult = await connector.pullEvents(
        accountId,
        calendarExternalId,
        priorCursor
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await syncStateStore.recordFailure(
        accountId,
        calendarExternalId,
        message
      );
      throw err;
    }

    const outcome: SyncOutcome = {
      synced: 0,
      created: 0,
      updated: 0,
      cancelled: 0,
      attendeesLinked: 0,
      isFullResync: pullResult.isFullResync === true,
    };

    for (const event of pullResult.events) {
      outcome.synced += 1;
      await this.processEvent(event, accountId, outcome);
    }

    await syncStateStore.saveCursor(
      accountId,
      calendarExternalId,
      pullResult.nextCursor
    );

    return outcome;
  }

  // -------------------------------------------------------------------------
  // Internals
  // -------------------------------------------------------------------------

  private async processEvent(
    event: CalendarEvent,
    accountId: string,
    outcome: SyncOutcome
  ): Promise<void> {
    const existing = await this.findExistingMeeting(
      accountId,
      event.externalId
    );

    // Cancellation: soft-delete if we know about it; silently skip otherwise.
    if (event.isCancelled === true) {
      if (existing) {
        await this.deps.entityService.deleteEntity(existing.id);
        outcome.cancelled += 1;
      }
      return;
    }

    // Resolve attendees against the KG before we write, so unmatched /
    // ambiguous can be persisted on the Meeting's properties.
    const linkResult = await linkAttendees(event.attendees, {
      searchService: this.deps.searchService,
      relationshipService: this.deps.relationshipService,
    });

    const meetingInput = eventToMeeting(event, {
      accountId,
      provider: this.deps.connector.providerId,
    });

    // Merge attendee-linker output into the Meeting's properties so the
    // unmatched / ambiguous lists round-trip on re-sync.
    const properties: MeetingProperties = { ...meetingInput.properties };
    if (linkResult.unmatched.length > 0) {
      properties.unmatchedAttendees = linkResult.unmatched;
    }
    if (Object.keys(linkResult.ambiguous).length > 0) {
      properties.ambiguousAttendees = linkResult.ambiguous;
    }

    // Upsert the Meeting.
    let meetingId: string;
    if (existing) {
      await this.deps.entityService.updateEntity(existing.id, {
        name: meetingInput.name,
        properties,
      });
      meetingId = existing.id;
      outcome.updated += 1;
    } else {
      const created = await this.deps.entityService.createEntity('Meeting', {
        name: meetingInput.name,
        properties,
        source: meetingInput.source,
        source_metadata: meetingInput.sourceMetadata,
      });
      if (!created.success || !created.data) {
        // Skip this event — the caller will see it missing on the next pass.
        return;
      }
      meetingId = created.data.id;
      outcome.created += 1;
    }

    // Link matched attendees via participated_in relations, skipping ones
    // that already exist so re-syncs don't create duplicates. Canonical
    // direction is Contact -> Meeting (#589): the contact-list cache rebuild,
    // trigger 12b (migration 20260609000000), and
    // EntityCacheService.recalculateActivityFields all expect the contact on
    // the from side — writing Meeting -> Contact left last_interaction_date
    // and meeting_count permanently empty.
    for (const link of linkResult.linked) {
      const alreadyLinked = await this.participatedRelationExists(
        meetingId,
        link.contactEntityId
      );
      if (alreadyLinked) continue;

      await this.deps.relationshipService.createRelation({
        from: link.contactEntityId,
        to: meetingId,
        type: MEETING_ATTENDED_BY_RELATION,
        properties: {
          ...(link.responseStatus
            ? { responseStatus: link.responseStatus }
            : {}),
          isOrganizer: link.isOrganizer,
        },
        source: meetingInput.source,
      });
      outcome.attendeesLinked += 1;
    }
  }

  /** Look up a previously-synced Meeting by externalId + calendarAccountId. */
  private async findExistingMeeting(
    accountId: string,
    externalId: string
  ): Promise<{ id: string } | null> {
    const result = await this.deps.entityService.queryEntities(
      {
        type: 'Meeting',
        is_current: true,
        properties: {
          externalId,
          calendarAccountId: accountId,
        },
      },
      { limit: 1 }
    );
    if (!result.success || !result.data) return null;
    const entities = result.data.entities ?? [];
    return entities.length > 0 ? { id: entities[0].id } : null;
  }

  /**
   * Check whether a `participated_in` relation already exists between a
   * given Contact and Meeting (canonical Contact -> Meeting direction).
   * Falls back to `queryRelations` because `relationExists` is optional on
   * the narrow type used by unit tests.
   */
  private async participatedRelationExists(
    meetingId: string,
    contactId: string
  ): Promise<boolean> {
    const rs = this.deps.relationshipService;
    // Prefer `relationExists` when the impl offers it (avoids the heavier
    // queryRelations round-trip). Real RelationshipServiceFacade returns
    // ServiceResult<boolean>, NOT Promise<boolean> — the original
    // `as unknown as { relationExists?(): Promise<boolean> }` cast hid this,
    // so the optimistic branch silently returned the truthy ServiceResult
    // object and every attendee skipped relation creation. Unwrap explicitly.
    type RSWithExists = typeof rs & {
      relationExists(
        from: string,
        to: string,
        type: string
      ): Promise<{ success: boolean; data?: boolean }>;
    };
    if (typeof (rs as RSWithExists).relationExists === 'function') {
      const probe = await (rs as RSWithExists).relationExists(
        contactId,
        meetingId,
        MEETING_ATTENDED_BY_RELATION
      );
      return probe.success === true && probe.data === true;
    }
    const result = await rs.queryRelations({
      from_entity_id: contactId,
      to_entity_id: meetingId,
      relation_type: MEETING_ATTENDED_BY_RELATION,
      is_current: true,
    });
    return Boolean(result.success && (result.data?.length ?? 0) > 0);
  }
}
