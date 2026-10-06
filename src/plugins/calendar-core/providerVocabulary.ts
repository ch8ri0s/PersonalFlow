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

/**
 * Scope a provider's Integration entity must RECORD (in `properties.scopes`,
 * i.e. the scopes its OAuth flow requested and stored) before it counts as a
 * calendar account. Providers without an entry have no requirement. Matching
 * is exact (short form or resource-qualified URI): broader scopes such as
 * `Calendars.ReadWrite` are deliberately not expanded — fail closed.
 *
 * Microsoft: Story 54.1's Outlook contacts grant is also an
 * `Integration{provider:'outlook'}`, but it records only `Contacts.Read` and
 * keeps its tokens in `personalflow-outlook-oauth`, while
 * `MicrosoftCalendarConnector` reads `personalflow-microsoft-oauth` — treating
 * it as a calendar account makes every calendar sync for it fail
 * (deferred-work DW-2).
 *
 * INVARIANT: this scope check stands in for "the calendar connector can get a
 * token for this account". If the Outlook flow ever requests `Calendars.Read`,
 * it MUST also make its tokens readable by the calendar connector (shared
 * keychain blob or a shared token provider) in the same change — otherwise
 * the account is listed again and DW-2 returns.
 * Google needs no entry: v1 Calendar rides the Gmail grant by design.
 */
export const CALENDAR_ACCOUNT_REQUIRED_SCOPE: Partial<
  Record<CalendarProviderId, string>
> = {
  microsoft: 'Calendars.Read',
};
