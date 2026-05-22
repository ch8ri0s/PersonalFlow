// SPDX-License-Identifier: EUPL-1.2
/**
 * Attendee Linker — map CalendarEvent attendee emails to Person/Contact entities.
 *
 * Resolution flow:
 *   1. Normalize email (lowercase, trim).
 *   2. `searchService.findByEmail(email)` → zero or more `Email` entities.
 *   3. For each Email entity, follow `has_email` relations backwards to
 *      find the owning `Contact`/`User` entity (the KG stores contacts
 *      as the FROM side of `has_email`).
 *   4. Classify the attendee:
 *        - no Email entities OR no Contact owner  → unmatched
 *        - exactly one Contact owner across all Email hits → linked
 *        - multiple distinct Contact owners    → ambiguous
 *
 * Policy in v1: we DO NOT auto-create Contact entities for unmatched
 * attendees. The UI can expose a "promote to contact" action later.
 */

import type { CalendarAttendee } from './types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { MeetingProperties } from './meetingEntity';

export interface AttendeeLink {
  /** The normalized email we searched for. */
  email: string;
  /** The matched Contact/User entity id. */
  contactEntityId: string;
  /** Pass-through metadata for the attended_by relation. */
  responseStatus?: string;
  isOrganizer: boolean;
}

export interface AttendeeLinkResult {
  /** Attendees unambiguously resolved to a single Contact — create relations. */
  linked: AttendeeLink[];
  /** Attendees with no KG match at all — store as properties.unmatchedAttendees. */
  unmatched: NonNullable<MeetingProperties['unmatchedAttendees']>;
  /** Attendees matching multiple distinct Contacts — store as properties.ambiguousAttendees. */
  ambiguous: NonNullable<MeetingProperties['ambiguousAttendees']>;
}

export interface AttendeeLinkerDeps {
  searchService: SearchService;
  relationshipService: RelationshipService;
}

export interface LinkAttendeesOptions {
  /** True to skip attendees flagged as resources (rooms, equipment). Defaults true. */
  skipResources?: boolean;
}

/**
 * Entity types considered "owners" of an email for attendee linking.
 * A `has_email` relation from any of these to an Email entity links the
 * attendee.
 */
const CONTACT_OWNER_TYPES = new Set(['Contact', 'User']);

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Find Contact entity ids that own a given email address.
 *
 * One email can be shared across contacts (shared inbox, family). We collect
 * the DISTINCT set of contact ids so the caller can distinguish "matched"
 * from "ambiguous".
 */
async function findContactsForEmail(
  email: string,
  deps: AttendeeLinkerDeps
): Promise<string[]> {
  const emailSearchResult = await deps.searchService.findByEmail(email);
  // The runtime implementation returns Entity[] (Email entities). The
  // `.types.ts` signature says `Entity | null` but callers in-tree read
  // `.data` as an array — trust the implementation.
  const emailEntities = (emailSearchResult?.data ?? []) as Array<{
    id: string;
  }>;
  if (!Array.isArray(emailEntities) || emailEntities.length === 0) {
    return [];
  }

  const contactIds = new Set<string>();
  for (const emailEntity of emailEntities) {
    if (!emailEntity?.id) continue;
    const relationsResult = await deps.relationshipService.queryRelations({
      to_entity_id: emailEntity.id,
      relation_type: 'has_email',
      is_current: true,
    });
    const relations = relationsResult?.data ?? [];
    for (const rel of relations) {
      // Cast because we access a field not on the narrow Relation type.
      const r = rel as { from_entity_id?: string; from_entity_type?: string };
      const ownerId = r.from_entity_id;
      if (!ownerId) continue;
      // When the relation result includes a type hint, filter to contact
      // owners. Absence of the hint is tolerated — the assumption is that
      // `has_email` almost always points from a Contact/User, so we include.
      if (r.from_entity_type && !CONTACT_OWNER_TYPES.has(r.from_entity_type)) {
        continue;
      }
      contactIds.add(ownerId);
    }
  }
  return Array.from(contactIds);
}

/**
 * Decide whether an attendee should be processed, and return its normalized
 * email. Returns `null` when the attendee should be skipped (resource,
 * blank email, duplicate).
 */
function prepareAttendee(
  attendee: CalendarAttendee,
  seen: Set<string>,
  skipResources: boolean
): string | null {
  if (skipResources && attendee.isResource) return null;
  if (!attendee.email) return null;
  const email = normalizeEmail(attendee.email);
  if (!email) return null;
  if (seen.has(email)) return null;
  seen.add(email);
  return email;
}

/** Build the unmatched-attendee record, omitting undefined fields. */
function toUnmatched(
  attendee: CalendarAttendee,
  email: string
): NonNullable<MeetingProperties['unmatchedAttendees']>[number] {
  return {
    email,
    ...(attendee.name ? { name: attendee.name } : {}),
    ...(attendee.responseStatus
      ? { responseStatus: attendee.responseStatus }
      : {}),
    ...(attendee.isOrganizer ? { isOrganizer: true } : {}),
  };
}

/** Build the linked-attendee record for a single matched contact. */
function toLinked(
  attendee: CalendarAttendee,
  email: string,
  contactId: string
): AttendeeLink {
  return {
    email,
    contactEntityId: contactId,
    ...(attendee.responseStatus
      ? { responseStatus: attendee.responseStatus }
      : {}),
    isOrganizer: attendee.isOrganizer === true,
  };
}

/**
 * Resolve a list of attendees to KG contact entities.
 *
 * Pure orchestration — no writes. The caller decides what to do with
 * `linked` (create `participated_in` relations), `unmatched`, and
 * `ambiguous` (persist on the Meeting properties).
 */
export async function linkAttendees(
  attendees: CalendarAttendee[],
  deps: AttendeeLinkerDeps,
  options: LinkAttendeesOptions = {}
): Promise<AttendeeLinkResult> {
  const skipResources = options.skipResources ?? true;

  const linked: AttendeeLink[] = [];
  const unmatched: AttendeeLinkResult['unmatched'] = [];
  const ambiguous: AttendeeLinkResult['ambiguous'] = {};

  // Deduplicate by normalized email — some providers list the same address
  // twice (once as delegate, once as mailbox).
  const seen = new Set<string>();

  for (const attendee of attendees) {
    const email = prepareAttendee(attendee, seen, skipResources);
    if (email === null) continue;

    const contactIds = await findContactsForEmail(email, deps);

    if (contactIds.length === 0) {
      unmatched.push(toUnmatched(attendee, email));
    } else if (contactIds.length === 1) {
      linked.push(toLinked(attendee, email, contactIds[0]));
    } else {
      // Multiple distinct contacts — defer to a future dedup/merge pass.
      ambiguous[email] = contactIds;
    }
  }

  return { linked, unmatched, ambiguous };
}
