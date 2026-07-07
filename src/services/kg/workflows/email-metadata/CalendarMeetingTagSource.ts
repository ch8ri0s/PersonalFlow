// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar tag source (Epic 46, calendar half).
 *
 * Yields synced calendar meetings as `ResolvedTagItem`s for the
 * EmailMetadataTagWorkflow. Unlike the email path, calendar attendees that
 * already match a contact are stored as `participated_in` relations in the
 * canonical contact → meeting direction (#589), so the contacts are ALREADY
 * resolved — we read them directly from the relations rather than
 * re-resolving emails. This needs no OAuth re-fetch: it operates on meetings
 * already in the graph.
 */

import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { Entity } from '../../EntityService.types';
import type { ResolvedTagItem } from '../EmailMetadataTagWorkflow';
import type { RelationQueryLike } from './KgEmailMetadataAdapters';

export interface MeetingEntityQueryLike {
  getEntitiesByType(type: string): Promise<ServiceResult<Entity[]>>;
}

export interface CalendarMeetingTagSourceDeps {
  entityService: MeetingEntityQueryLike;
  relations: RelationQueryLike;
}

/**
 * Stream calendar meetings as resolved tag items: the meeting title becomes the
 * subject, and the `participated_in` participants become the contact ids.
 * Meetings with no title or no matched participants are skipped.
 */
export async function* calendarMeetingTagItems(
  deps: CalendarMeetingTagSourceDeps
): AsyncIterable<ResolvedTagItem> {
  const meetings = await deps.entityService.getEntitiesByType('Meeting');
  if (!meetings.success || !meetings.data) return;

  for (const meeting of meetings.data) {
    const subject = (meeting.name ?? '').trim();
    if (!subject) continue;

    // Canonical direction is contact → meeting (#589): the meeting sits on
    // the to side, the participant contact on the from side.
    const rel = await deps.relations.queryRelations({
      to_entity_id: meeting.id,
      relation_type: 'participated_in',
      is_current: true,
    });
    const contactIds =
      rel.success && rel.data
        ? [...new Set(rel.data.map((r) => r.from_entity_id).filter(Boolean))]
        : [];
    if (contactIds.length === 0) continue;

    const startAt = meeting.properties?.startAt;
    const occurredAt =
      typeof startAt === 'string' ? startAt : (meeting.created_at ?? '');

    yield {
      sourceId: meeting.id,
      occurredAt,
      subject,
      sourcePlugin: 'calendar',
      contactIds,
    };
  }
}
