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
import type { CalendarInteractionStoreLike } from '../../repositories/ContactInteractionRepository.types';
import { logger } from '../../utils/logger';
import type { EntityKind } from '../../services/kg/entityType';

/** KG entity kind every synced calendar event is stored as. */
const MEETING_KIND = 'Meeting' satisfies EntityKind;

function requireWrite<T>(
  result: { success: boolean; data?: T; error?: string },
  message: string
): T {
  if (!result.success || result.data === undefined || result.data === null) {
    throw new Error(result.error || message);
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface CalendarSyncServiceDeps {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  syncStateStore: CalendarSyncStateStore;
  connector: ICalendarConnector;
  /**
   * Story 55.4 — optional interaction store. When present, each linked
   * attendee-contact records a `('calendar','meeting')` interaction alongside
   * (and independent of) the existing `participated_in` relation write. Absent
   * in pre-55.4 wiring, leaving the relation-only behavior unchanged.
   *
   * DW-54: on a cancelled event the same store drops that event's calendar
   * rows and recomputes each affected contact's `last_interaction_*`.
   */
  interactionRepo?: CalendarInteractionStoreLike;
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

    try {
      for (const event of pullResult.events) {
        outcome.synced += 1;
        await this.processEvent(event, accountId, outcome);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await syncStateStore.recordFailure(
        accountId,
        calendarExternalId,
        message
      );
      throw err;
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
    // Either way, drop the event's interaction rows (DW-54) so a never-held
    // meeting stops counting as anyone's last interaction.
    if (event.isCancelled === true) {
      if (existing) {
        requireWrite(
          await this.deps.entityService.deleteEntity(existing.id),
          `Failed to cancel Meeting for event ${event.externalId}`
        );
        outcome.cancelled += 1;
      }
      await this.clearCancelledInteractions(event, accountId, existing?.id);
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
    // unmatched / ambiguous lists round-trip on re-sync. Both keys are ALWAYS
    // written (empty when nothing is pending): EntityUpdateService merges
    // properties and retains absent keys, so omitting an emptied list would
    // leave stale entries behind forever once attendees get matched.
    const properties: MeetingProperties = {
      ...meetingInput.properties,
      unmatchedAttendees: linkResult.unmatched,
      ambiguousAttendees: linkResult.ambiguous,
    };

    // Upsert the Meeting. A failed write must throw so syncCalendar does
    // not persist nextCursor — Google/Graph will not redeliver this page.
    let meetingId: string;
    if (existing) {
      requireWrite(
        await this.deps.entityService.updateEntity(existing.id, {
          name: meetingInput.name,
          properties,
        }),
        `Failed to update Meeting for event ${event.externalId}`
      );
      meetingId = existing.id;
      outcome.updated += 1;
    } else {
      const created = requireWrite(
        await this.deps.entityService.createEntity(MEETING_KIND, {
          name: meetingInput.name,
          properties,
          source: meetingInput.source,
          source_metadata: meetingInput.sourceMetadata,
        }),
        `Failed to create Meeting for event ${event.externalId}`
      );
      meetingId = created.id;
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

    this.recordAttendeeInteractions(event, linkResult.linked);
  }

  /**
   * Story 55.4 — record a `('calendar','meeting')` interaction per linked
   * attendee-contact, reusing the attendee-link results already computed for
   * `participated_in`. Intentionally independent of that relation's idempotency
   * guard: interactions dedup on `(contact_id, source, source_ref)` via
   * ON CONFLICT DO NOTHING, so every linked attendee is recorded on every pass
   * and re-syncs are no-ops — even for attendees whose relation already
   * existed. `event.startAt` is the meeting timestamp; `event.externalId` the
   * stable idempotency ref. No-op when no interaction store is wired.
   */
  private recordAttendeeInteractions(
    event: CalendarEvent,
    linked: Array<{ contactEntityId: string }>
  ): void {
    const repo = this.deps.interactionRepo;
    if (!repo) return;
    for (const link of linked) {
      // Best-effort enrichment folded into the primary calendar pass: a
      // transient DB error recording ONE interaction must not abort the
      // remaining attendees/events. Log and continue.
      try {
        repo.recordInteraction({
          contact_id: link.contactEntityId,
          source: 'calendar',
          interaction_type: 'meeting',
          occurred_at: event.startAt,
          source_ref: event.externalId,
        });
      } catch (error) {
        logger.warn('CalendarSyncService: interaction recording failed', {
          externalId: event.externalId,
          contactId: link.contactEntityId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  /**
   * DW-54 — remove every `('calendar', externalId)` interaction row for a
   * cancelled event and recompute `last_interaction_*` for each contact that
   * lost one. Runs whether or not the Meeting was known locally, so stray rows
   * are cleared too. Only calendar rows with this exact ref are touched.
   * Best-effort like {@link recordAttendeeInteractions}: a DB error is logged
   * and the sync pass continues. No-op when no interaction store is wired.
   */
  private async clearCancelledInteractions(
    event: CalendarEvent,
    accountId: string,
    cancelledMeetingId: string | undefined
  ): Promise<void> {
    const repo = this.deps.interactionRepo;
    if (!repo) return;
    try {
      // Google gives every invitee's copy the same event id, and a removed
      // attendee's copy arrives cancelled: keep the rows while another
      // connected account still holds a live Meeting for this event.
      if (
        await this.isLiveInOtherAccount(
          event.externalId,
          accountId,
          cancelledMeetingId
        )
      ) {
        return;
      }
      const contactIds = repo.removeBySourceRef('calendar', event.externalId);
      for (const contactId of contactIds) {
        repo.recomputeLastInteraction(contactId);
      }
    } catch (error) {
      logger.warn(
        'CalendarSyncService: cancelled-event interaction cleanup failed',
        {
          externalId: event.externalId,
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  /**
   * True when a current Meeting for `externalId` exists under a calendar
   * account other than `accountId` (ignoring the Meeting just cancelled).
   */
  private async isLiveInOtherAccount(
    externalId: string,
    accountId: string,
    cancelledMeetingId: string | undefined
  ): Promise<boolean> {
    const result = await this.deps.entityService.queryEntities({
      type: MEETING_KIND,
      is_current: true,
      properties: { externalId },
    });
    if (!result.success) {
      throw new Error(
        result.error || `Failed to look up Meetings for event ${externalId}`
      );
    }
    return (result.data?.entities ?? []).some((meeting) => {
      if (meeting.id === cancelledMeetingId) return false;
      const props = meeting.properties as
        { calendarAccountId?: unknown } | undefined;
      return props?.calendarAccountId !== accountId;
    });
  }

  /** Look up a previously-synced Meeting by externalId + calendarAccountId. */
  private async findExistingMeeting(
    accountId: string,
    externalId: string
  ): Promise<{ id: string } | null> {
    const result = await this.deps.entityService.queryEntities(
      {
        type: MEETING_KIND,
        is_current: true,
        properties: {
          externalId,
          calendarAccountId: accountId,
        },
      },
      { limit: 1 }
    );
    if (!result.success) {
      throw new Error(
        result.error || `Failed to look up Meeting for event ${externalId}`
      );
    }
    const entities = result.data?.entities ?? [];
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
