// SPDX-License-Identifier: EUPL-1.2
/**
 * Calendar provider vocabulary — the one place that maps a
 * {@link CalendarProviderId} to the Knowledge-Graph `Integration` ENTITY
 * `provider` property used to locate that provider's account.
 *
 * Three vocabularies coexist in the codebase and must not be confused:
 *   - `CalendarProviderId`         — the connector-facing id ('google', ...).
 *   - integrations-TABLE provider  — 'google-calendar'/'microsoft-calendar'
 *                                    (that table is dead; ignore for lookups).
 *   - Integration-ENTITY provider  — what the KG stores in entity properties
 *                                    and what account resolution queries.
 *
 * This module bridges the first to the third. Google Calendar v1 reuses the
 * Gmail Google grant, so it resolves against the `gmail` integration entity.
 */
import type { CalendarProviderId } from './types';

/**
 * Calendar provider → KG Integration entity `provider` value used to find its
 * account. Keep in sync with how each provider's OAuth flow tags the entity it
 * creates.
 */
export const CALENDAR_ACCOUNT_ENTITY_PROVIDER: Record<
  CalendarProviderId,
  string
> = {
  // v1 reuses the Gmail Google OAuth grant (single consent covers Calendar).
  google: 'gmail',
  microsoft: 'outlook',
  caldav: 'caldav',
};
