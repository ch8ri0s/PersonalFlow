// SPDX-License-Identifier: EUPL-1.2
/**
 * One announcement per calendar sync pass that touched data (AD-28,
 * Story 80.3), shared by the scheduler path (./index.ts) and the manual
 * `calendar:syncNow` handler so both send the same change.
 *
 * A sync updates contacts' `meeting_count` / `last_interaction_date` through
 * the interaction repository, not the entity facade, so nothing else
 * announces it. The coordinator returns counts, not contact ids, and the
 * renderer invalidates the whole contact type, so the change carries a
 * synthetic id.
 */
import type { GraphChangePort } from '../../services/kg/graphChange/GraphChangePort';

/** Synthetic id of a calendar sync pass (no per-contact ids are collected). */
export const CALENDAR_SYNC_CHANGE_ID = 'calendar-sync';

export function announceCalendarSync(port: GraphChangePort | null): void {
  port?.emit({
    entity_type: 'Contact',
    operation: 'updated',
    entity_ids: [CALENDAR_SYNC_CHANGE_ID],
  });
}
