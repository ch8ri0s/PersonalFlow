// SPDX-License-Identifier: EUPL-1.2
/**
 * add-contact tool — Propose a contact the user asked for, with company,
 * tags and a note, in one call. Story 32.2; Story 77.4 made it a proposal.
 *
 * Story 77.4: nothing is created before the user approves. In every mode the
 * gate admits (`propose`; `direct` is treated as `propose` until Story 79.2;
 * `off` never reaches the handler, the gate answers `TOOL_OFF`), the call
 * queues one `ai_suggestions` row of kind `contact` and answers `proposed`
 * with its `suggestion_id`. Approving it in the Inbox creates the contact
 * with every field sent here (`suggestionAppliers.ts`).
 *
 * - Through the ledger the row is filed `agent:<host_id>` with the 77.1
 *   provenance (`tool: 'add-contact'`) and created through the per-session
 *   pending cap; on the headless path it keeps the legacy `mcp-agent`
 *   source.
 * - A visible contact owning one of the emails answers `refused` /
 *   `already_contact` with that contact, whatever `duplicate_handling` says;
 *   an owner the agent may not see answers `dismissed` (Story 72.5 D3), the
 *   very answer an email the user dismissed before gets (a dismissed contact
 *   suggestion or the FR-25 blocklist), so the two cannot be told apart. An
 *   email already in a pending or deferred contact suggestion answers
 *   `already_pending` with its id; without an email, a pending proposal
 *   with the same first and last name (and company, when given) does.
 * - A blank `first_name` or a malformed email refuses the call `invalid`;
 *   a `linkedin_url` that is not http(s) is dropped, never stored.
 * - A near-duplicate is never refused: the proposal is flagged
 *   `possible_duplicate_of` (Story 77.2), by email, name and company, so a
 *   call without an email is checked too. `create_anyway` only suppresses
 *   the flag. There is no noise filter: the user asked for this person.
 *
 * Story 72.5 (D3): a `company` with the key of a hidden Company writes
 * nothing and gets the generic failure text, the same text every genuine
 * failure of this tool returns.
 *
 * The suggestion repository is reached through `proposeContact.ts`
 * (`findPendingContactProposal`, `findDismissedEmail`,
 * `createContactProposal`), never from here.
 */

import * as z from 'zod/v4';
import { ADD_CONTACT, type AgentToolArgs } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import { HANDLER_FAILED_MESSAGE } from '../../../../shared/agentSurface/agentSurfaceTypes';
import { errorResponse } from '../../../utils';
import {
  proposed,
  refused,
  writeResultResponse,
} from '../../../catalog/writeResults';
import {
  corporateDomainFor,
  createContactProposal,
  findDismissedEmail,
  findExistingContact,
  findPendingByName,
  findPendingContactProposal,
  normalizeEmail,
  proposalSource,
} from './proposeContact';

type AddContactArgs = AgentToolArgs<typeof ADD_CONTACT>;
type ToolError = ReturnType<typeof errorResponse>;

/** The confidence a named company hint travels with (as `propose-contact`). */
const COMPANY_HINT_CONFIDENCE = 0.5;

/**
 * The one answer for every failure of this tool, collisions included (D3).
 * A genuine failure logs its cause to stderr by name only (never the text,
 * which can carry contact data); a collision passes no cause.
 */
function addContactFailure(cause?: unknown): ToolError {
  if (cause !== undefined) {
    const name =
      cause instanceof Error ? cause.name : `service error (${typeof cause})`;
    // eslint-disable-next-line no-console -- stderr: stdout is the MCP transport
    console.error(`[agent] add-contact failed: ${name}`);
  }
  return errorResponse(HANDLER_FAILED_MESSAGE);
}

/** Trimmed, non-empty, de-duplicated values, in input order. */
function cleanList(values: readonly string[] | undefined): string[] {
  const seen = new Set<string>();
  for (const value of values ?? []) {
    const text = value.trim();
    if (text) seen.add(text);
  }
  return [...seen];
}

function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text || undefined;
}

/** `value` when it is an http(s) URL, else undefined (dropped, not stored). */
export function httpUrl(value: string | undefined): string | undefined {
  const text = trimmed(value);
  if (!text) return undefined;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? text
      : undefined;
  } catch {
    return undefined;
  }
}

const EMAIL = z.email();

/**
 * Story 77.4: why the call is refused `invalid`, or null — a blank first
 * name, or an email that is not an address. Never echoes the value.
 */
export function invalidInput(
  args: AddContactArgs,
  emails: string[]
): string | null {
  if (!args.first_name.trim()) return 'first_name is blank.';
  const bad = emails.findIndex((email) => !EMAIL.safeParse(email).success);
  return bad === -1 ? null : `emails[${bad}] is not an email address.`;
}

/** The addresses as every dedup set keys them, de-duplicated, in order. */
export function cleanEmails(emails: readonly string[] | undefined): string[] {
  return cleanList((emails ?? []).map(normalizeEmail));
}

/**
 * The proposal payload: every field the assistant sent, keyed as the
 * contact applier reads it. `email` is the first (primary) address, so the
 * pending checks, the blocklist on dismiss and the 77.2 merge keep working;
 * `emails` lists all of them. `note` and `how_we_met` become the contact's
 * note on approval, never entity properties.
 */
export function buildProposalPayload(
  args: AddContactArgs,
  emails: string[]
): Record<string, unknown> {
  const first_name = args.first_name.trim();
  const last_name = args.last_name?.trim() ?? '';
  const phones = cleanList(args.phones);
  const tags = cleanList(args.tags);
  const company = trimmed(args.company);
  const optional: Record<string, unknown> = {
    email: emails[0],
    emails: emails.length > 0 ? emails : undefined,
    phones: phones.length > 0 ? phones : undefined,
    company: company
      ? {
          company_name: company,
          domain: emails[0] ? corporateDomainFor(emails[0]) : '',
          confidence: COMPANY_HINT_CONFIDENCE,
        }
      : undefined,
    job_title: trimmed(args.job_title),
    tags: tags.length > 0 ? tags : undefined,
    linkedin_url: httpUrl(args.linkedin_url),
    note: trimmed(args.note),
    how_we_met: trimmed(args.how_we_met),
  };
  return {
    name: [first_name, last_name].filter(Boolean).join(' '),
    first_name,
    last_name,
    ...Object.fromEntries(
      Object.entries(optional).filter(([, value]) => value !== undefined)
    ),
  };
}

/**
 * `'hidden'` when an owner of one of `emails` is out of scope (that answer
 * wins, so nothing about a private owner leaks), else the first visible
 * owner, else null.
 */
async function findEmailOwner(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  emails: string[]
): Promise<Record<string, any> | 'hidden' | null> {
  let visible: Record<string, any> | null = null;
  for (const email of emails) {
    const owner = await findExistingContact(services, scope, email);
    if (owner === 'hidden') return 'hidden';
    visible ??= owner;
  }
  return visible;
}

/** Id of a pending or deferred proposal for one of `emails`, or null. */
async function findPendingFor(
  services: AgentHandlerServices,
  emails: string[]
): Promise<string | null> {
  for (const email of emails) {
    const id = await findPendingContactProposal(services, email);
    if (id) return id;
  }
  return null;
}

/** Log a scoring failure without contact data (lazy logger). */
async function logScoringFailure(error: unknown): Promise<void> {
  try {
    const { logger } = await import('../../../../utils/logger');
    logger.warn(
      'add-contact: duplicate scoring failed; proposal still queued',
      { error: error instanceof Error ? error.name : typeof error }
    );
  } catch {
    // Logging is best-effort; the proposal is queued either way.
  }
}

/**
 * Story 77.2: id of the in-scope contact this person may already be, by
 * email, name and company (no email needed), or undefined. A scoring
 * failure never blocks the proposal: it is queued unflagged.
 */
async function possibleDuplicateOf(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  payload: Record<string, unknown>
): Promise<string | undefined> {
  const company = payload.company as
    { company_name: string; domain: string } | undefined;
  try {
    const id = await services.proposalDuplicateMatcher.findPossibleDuplicate(
      scope,
      {
        email: payload.email as string | undefined,
        first_name: (payload.first_name as string) || undefined,
        last_name: (payload.last_name as string) || undefined,
        company: company?.company_name,
        // '' for a public or missing domain: recall the company by name.
        company_domain: company?.domain || undefined,
      }
    );
    return id ?? undefined;
  } catch (error) {
    await logScoringFailure(error);
    return undefined;
  }
}

const PROPOSED_MESSAGE =
  'Queued for review in PersonalFLOW → Suggestions. Nothing is added until the user approves it: tell them it is waiting for their approval, not that it was added.';

const FLAGGED_MESSAGE =
  'Queued for review in PersonalFLOW → Suggestions, flagged as a possible duplicate of an existing contact (possible_duplicate_of). Nothing is added until the user decides whether it is a new contact or the same person; do not merge or re-propose.';

/** Story 72.5 (D3): also the answer for an email whose owner is private. */
const DISMISSED_MESSAGE =
  'The user dismissed a suggestion for this person before. Not proposed; tell the user, who can add them in PersonalFLOW if they changed their mind.';

const ALREADY_CONTACT_MESSAGE =
  'This person is already a contact (one of the emails belongs to them). Nothing was proposed; use update-contact or add-note on the existing contact instead.';

const ALREADY_PENDING_MESSAGE =
  'A suggestion for this person is already waiting for the user in the Suggestions Inbox. Not re-proposed.';

const PENDING_CAP_MESSAGE =
  'This session already has the maximum number of proposals waiting for the user. Not proposed; ask the user to review the Suggestions Inbox first.';

/** One body for a dismissed email and a private owner (D3). */
function dismissedResponse() {
  return writeResultResponse(
    refused('dismissed', { message: DISMISSED_MESSAGE })
  );
}

export function createAddContactHandler(
  services: AgentHandlerServices
): AgentToolHandler<typeof ADD_CONTACT> {
  // Every admitted mode proposes: `direct` is `propose` until Story 79.2.
  return async (args, { scope, caller }) => {
    try {
      // Validate first: the answer to an invalid call must never depend on
      // whether its company is hidden, or the refusal would reveal it (D3).
      const emails = cleanEmails(args.emails);
      const invalid = invalidInput(args, emails);
      if (invalid) {
        return writeResultResponse(
          refused('invalid', {
            message: `${invalid} Nothing was proposed; fix the input and try again.`,
          })
        );
      }

      // D3: a company that resolves to a hidden Company writes nothing.
      if (
        args.company &&
        services.agentReadService.findCompanyCollision(scope, args.company)
      ) {
        return addContactFailure();
      }
      const owner = await findEmailOwner(services, scope, emails);
      if (owner === 'hidden') return dismissedResponse();
      if (owner) {
        return writeResultResponse(
          refused('already_contact', {
            contact: owner,
            message: ALREADY_CONTACT_MESSAGE,
          })
        );
      }

      const pending =
        emails.length > 0
          ? await findPendingFor(services, emails)
          : await findPendingByName(services, {
              first_name: args.first_name,
              last_name: args.last_name ?? '',
              company: trimmed(args.company),
            });
      if (pending) {
        return writeResultResponse(
          refused('already_pending', {
            suggestion_id: pending,
            message: ALREADY_PENDING_MESSAGE,
          })
        );
      }
      if (await findDismissedEmail(services, emails)) {
        return dismissedResponse();
      }

      const payload = buildProposalPayload(args, emails);
      const duplicateOf =
        args.duplicate_handling === 'create_anyway'
          ? undefined
          : await possibleDuplicateOf(services, scope, payload);

      const write = await createContactProposal(
        services,
        duplicateOf
          ? { ...payload, possible_duplicate_of: duplicateOf }
          : payload,
        proposalSource(ADD_CONTACT.name, undefined, caller)
      );
      if (write.status === 'pending_cap') {
        return writeResultResponse(
          refused('pending_cap', { message: PENDING_CAP_MESSAGE })
        );
      }
      return writeResultResponse(
        proposed(
          write.suggestion_id,
          duplicateOf
            ? { possible_duplicate_of: duplicateOf, message: FLAGGED_MESSAGE }
            : { message: PROPOSED_MESSAGE }
        )
      );
    } catch (error) {
      return addContactFailure(error);
    }
  };
}
