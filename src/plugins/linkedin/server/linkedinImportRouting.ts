// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Import Routing — lookup-first create/update/skip decision.
 * Extracted from linkedinApiHandlers.ts for file-size compliance.
 *
 * Story 50.3 (arch review UU-2 — "the duplicate factory"): the pre-50.3
 * handlers always called `createContact`, regardless of `duplicate_handling`
 * — `check` mapped to `auto_deduplicate` (which auto-merges or
 * creates-anyway with a warning), and the batch classifier then lied about
 * `skipped_duplicate` for rows that had ALREADY been persisted. The fix is
 * to decide create/update/skip BEFORE persisting, by looking up the contact
 * via the normalized LinkedIn URL first.
 *
 * `routeSingleCapture` is the single decision point shared by both
 * `handleContactImport` and `handleBatchImport` so the two paths cannot
 * diverge again.
 */

import type {
  CreateContactFn,
  SearchByLinkedinUrlFn,
  UpdateContactFn,
  DuplicateHandling,
} from './linkedinApiHandlers';

/**
 * Normalize email/phone arrays from mixed string/object to object-only.
 */
export function normalizeEmails(emails: any[] | undefined) {
  return emails?.map((e: any) =>
    typeof e === 'string' ? { address: e, is_primary: false } : e
  );
}

export function normalizePhones(phones: any[] | undefined) {
  return phones?.map((p: any) =>
    typeof p === 'string' ? { number: p, is_primary: false } : p
  );
}

export type RouteOutcome =
  | { status: 'created'; contact: any }
  | { status: 'updated'; contact: any }
  | { status: 'merged'; contact: any }
  | { status: 'skipped_duplicate'; contact: any; match_reason: string }
  | { status: 'checked'; duplicates_found: any[] }
  | { status: 'error'; error: string };

export interface RouteCaptureDeps {
  createContact: CreateContactFn;
  searchByLinkedinUrl: SearchByLinkedinUrlFn;
  updateContact: UpdateContactFn;
}

/** Map a `createContact` ServiceResult to a route outcome. A `null` contact
 * with no error means the workflow's `check_only` short-circuit fired (with
 * or without duplicates found) — in every case nothing was persisted. */
function mapCreateResultToOutcome(result: any): RouteOutcome {
  if (!result.success) {
    return {
      status: 'error',
      error: result.error || 'Contact creation failed',
    };
  }
  if (result.data.was_merged) {
    return { status: 'merged', contact: result.data.contact };
  }
  if (!result.data.contact) {
    return {
      status: 'checked',
      duplicates_found: result.data.duplicates_found || [],
    };
  }
  return { status: 'created', contact: result.data.contact };
}

/** Build the never-delete-guarded `contact_data` for an update: strip
 * `emails`/`phones` (handled via `add_emails`/`add_phones`) and any field
 * whose captured value is null/undefined/'' so a blank capture field can
 * never blank a stored value (AC7). */
function buildUpdateContactData(contact_data: any): Record<string, any> {
  const { emails: _emails, phones: _phones, ...rest } = contact_data;
  const stripped: Record<string, any> = {};
  for (const [key, value] of Object.entries(rest)) {
    if (value === null || value === undefined || value === '') continue;
    stripped[key] = value;
  }
  return stripped;
}

/**
 * Decide create vs. update vs. skip for a single capture, BEFORE anything
 * is persisted. Shared by `handleContactImport` and `handleBatchImport`.
 */
export async function routeSingleCapture(
  contact_data: any,
  duplicate_handling: DuplicateHandling,
  deps: RouteCaptureDeps
): Promise<RouteOutcome> {
  const normalizedContactData = {
    ...contact_data,
    emails: normalizeEmails(contact_data.emails),
    phones: normalizePhones(contact_data.phones),
  };

  // AC6: create_anyway bypasses the URL lookup entirely.
  if (duplicate_handling === 'create_anyway') {
    const result = await deps.createContact({
      contact_data: normalizedContactData,
      auto_deduplicate: false,
      skip_deduplication: true,
      create_relations: true,
    });
    return mapCreateResultToOutcome(result);
  }

  // AC5/AC10: URL matching is the primary signal; only look up when a
  // usable linkedin_url is present.
  const match = contact_data.linkedin_url
    ? await deps.searchByLinkedinUrl(contact_data.linkedin_url)
    : null;

  if (match) {
    if (duplicate_handling === 'skip') {
      // AC2: persist nothing, report truthfully.
      return {
        status: 'skipped_duplicate',
        contact: match,
        match_reason: 'existing_contact',
      };
    }
    if (duplicate_handling === 'check') {
      // AC3: short-circuit, create/update nothing.
      return { status: 'checked', duplicates_found: [match] };
    }
    // 'update_existing' (or the default routing when a match exists)
    const updateResult = await deps.updateContact(match.id, {
      contact_data: buildUpdateContactData(contact_data),
      add_emails: normalizeEmails(contact_data.emails),
      add_phones: normalizePhones(contact_data.phones),
    });
    if (!updateResult.success) {
      return {
        status: 'error',
        error: updateResult.error || 'Contact update failed',
      };
    }
    return { status: 'updated', contact: updateResult.data?.contact };
  }

  // No match (or no URL to match on) — create. Under 'check', still request
  // check_only so a non-URL duplicate (email/phone) short-circuits without
  // persisting (AC3); the create actually goes through in every other mode.
  const result = await deps.createContact({
    contact_data: normalizedContactData,
    auto_deduplicate: duplicate_handling === 'check',
    skip_deduplication: false,
    check_only: duplicate_handling === 'check',
    create_relations: true,
  });
  return mapCreateResultToOutcome(result);
}

/** Map a route outcome to the `handleContactImport` HTTP response body. */
export function mapSingleOutcomeToResponse(outcome: RouteOutcome): {
  status: number;
  body: any;
} {
  switch (outcome.status) {
    case 'created':
      return {
        status: 200,
        body: {
          success: true,
          data: {
            contact: outcome.contact,
            is_new: true,
            was_updated: false,
            was_merged: false,
            duplicates_found: [],
          },
        },
      };
    case 'updated':
      return {
        status: 200,
        body: {
          success: true,
          data: {
            contact: outcome.contact,
            is_new: false,
            was_updated: true,
            was_merged: false,
          },
        },
      };
    case 'merged':
      return {
        status: 200,
        body: {
          success: true,
          data: {
            contact: outcome.contact,
            is_new: false,
            was_updated: false,
            was_merged: true,
          },
        },
      };
    case 'skipped_duplicate':
      return {
        status: 200,
        body: {
          success: true,
          data: {
            contact: outcome.contact,
            is_new: false,
            was_updated: false,
            skipped: true,
            duplicates_found: [outcome.contact],
          },
        },
      };
    case 'checked':
      return {
        status: 200,
        body: {
          success: true,
          data: {
            is_new: false,
            was_updated: false,
            duplicates_found: outcome.duplicates_found,
          },
        },
      };
    case 'error':
      return {
        status: 500,
        body: { success: false, error: outcome.error },
      };
    default:
      return {
        status: 500,
        body: { success: false, error: 'Unknown error' },
      };
  }
}

/** Map a route outcome to a batch result row. `checked` (the check_only
 * short-circuit) is folded into `skipped_duplicate` for batch purposes —
 * nothing was persisted either way, and batch rows only support the
 * statuses listed in AC9. */
export function mapOutcomeToBatchRow(
  name: string,
  outcome: RouteOutcome
): { name: string; status: string; id?: string; match_reason?: string } {
  switch (outcome.status) {
    case 'created':
      return { name, status: 'created', id: outcome.contact?.id };
    case 'updated':
      return { name, status: 'updated', id: outcome.contact?.id };
    case 'merged':
      return { name, status: 'merged', id: outcome.contact?.id };
    case 'skipped_duplicate':
      return {
        name,
        status: 'skipped_duplicate',
        match_reason: outcome.match_reason,
      };
    case 'checked':
      return {
        name,
        status: 'skipped_duplicate',
        match_reason:
          outcome.duplicates_found.length > 0 ? 'existing_contact' : undefined,
      };
    case 'error':
    default:
      return { name, status: 'error' };
  }
}
