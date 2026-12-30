// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.6 (AD-23, AR-14) — the closed set of suggestion kinds that can be
 * approved.
 *
 * A stored suggestion is identified by `suggestion_type` and, for some types,
 * `payload.kind`. `resolveSuggestionKind` turns a row into exactly one
 * `SuggestionKind`, keeping the order the old guard chain used (a coalesced
 * LinkedIn-DMA event must win over a plain job-change hint). A row that
 * resolves to nothing — an agent kind whose applier has not shipped yet
 * (77.5 / 78.1; `new_relation` shipped with 95.7), `merge_duplicate`, `enrich_data`, or any row whose
 * `payload.kind` is not one of the known ones (a `contact` row included) —
 * throws `UnknownSuggestionKindError`, so approval can never fall back to
 * "create a Contact".
 *
 * Agent proposals (`source_context = 'agent:<host_id>'`) are held to the
 * strict side (AD-23): they may resolve only to the kinds `AGENT_MAY_PROPOSE`
 * allows; any other kind throws `AgentKindNotAllowedError`.
 *
 * Adding a kind here without an entry in the applier registry
 * (`suggestionAppliers.ts`) fails `npm run typecheck`.
 */
import type { AISuggestion } from '../../../../repositories/AISuggestionRepository';
import {
  isEmploymentConflictSuggestion,
  isJobChangeHintSuggestion,
  isLinkedInDmaJobChangeSuggestion,
  isLinkedInFieldConflictSuggestion,
  isTagLinkSuggestion,
} from './suggestionApprovalGuards';

export const SUGGESTION_KINDS = [
  'contact',
  'company',
  'email',
  'phone',
  'tag_link',
  'linkedin_field_conflict',
  'employment_conflict',
  'linkedin_dma_job_change',
  'job_change_hint',
  // Story 95.7: a person-to-person relation an assistant proposed
  // (`link-contacts`); its one applier is `relationProposalApproval.ts`.
  'new_relation',
] as const;

export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

/** Approval of a stored suggestion that maps to no applier. */
export class UnknownSuggestionKindError extends Error {
  constructor(
    readonly suggestionType: string,
    readonly payloadKind: string | undefined
  ) {
    super(
      `No applier for suggestion type "${suggestionType}"` +
        (payloadKind ? ` with kind "${payloadKind}"` : '') +
        '; it stays pending'
    );
    this.name = 'UnknownSuggestionKindError';
  }
}

/** An approvable kind that an agent proposal may not carry. */
export class AgentKindNotAllowedError extends Error {
  constructor(readonly kind: SuggestionKind) {
    super(`An agent proposal cannot be a ${kind} suggestion; it stays pending`);
    this.name = 'AgentKindNotAllowedError';
  }
}

/** `agent:<host_id>` — the source an agent proposal carries (AD-24). */
const AGENT_SOURCE = /^agent:\S+$/;

export function isAgentSource(source: string | undefined): source is string {
  return !!source && AGENT_SOURCE.test(source);
}

/**
 * Which kinds an `agent:<host_id>` proposal may resolve to — an allowlist,
 * decided per kind (AD-23, strict side). `satisfies Record<SuggestionKind, …>`
 * makes a new kind fail to compile until someone decides it here.
 *
 * Allowed: the kinds the Agent Surface and the Agent Sensor produce (a
 * proposed contact, a tag link, a job-change hint, a proposed person
 * relation). Refused: kinds no agent
 * path produces, and every engine that rewrites an existing contact.
 */
export const AGENT_MAY_PROPOSE = {
  contact: true,
  tag_link: true,
  job_change_hint: true,
  new_relation: true,
  company: false,
  email: false,
  phone: false,
  linkedin_field_conflict: false,
  employment_conflict: false,
  linkedin_dma_job_change: false,
} as const satisfies Record<SuggestionKind, boolean>;

function payloadKind(suggestion: AISuggestion): string | undefined {
  const kind = (suggestion.payload as { kind?: unknown } | undefined)?.kind;
  return typeof kind === 'string' ? kind : undefined;
}

/** The one kind a stored suggestion is, or a throw. */
export function resolveSuggestionKind(
  suggestion: AISuggestion
): SuggestionKind {
  const kind = resolveByShape(suggestion);
  if (isAgentSource(suggestion.sourceContext) && !AGENT_MAY_PROPOSE[kind]) {
    throw new AgentKindNotAllowedError(kind);
  }
  return kind;
}

function resolveByShape(suggestion: AISuggestion): SuggestionKind {
  if (isTagLinkSuggestion(suggestion)) return 'tag_link';
  if (isLinkedInFieldConflictSuggestion(suggestion)) {
    return 'linkedin_field_conflict';
  }
  if (isEmploymentConflictSuggestion(suggestion)) return 'employment_conflict';
  if (isLinkedInDmaJobChangeSuggestion(suggestion)) {
    return 'linkedin_dma_job_change';
  }
  if (isJobChangeHintSuggestion(suggestion)) return 'job_change_hint';

  const unknownKind = payloadKind(suggestion);
  if (unknownKind !== undefined) {
    throw new UnknownSuggestionKindError(
      suggestion.suggestionType,
      unknownKind
    );
  }
  switch (suggestion.suggestionType) {
    case 'contact':
    case 'company':
    case 'email':
    case 'phone':
      return suggestion.suggestionType;
    // Story 95.7: matched by type alone; its applier validates the payload.
    case 'new_relation':
      return 'new_relation';
    default:
      throw new UnknownSuggestionKindError(
        suggestion.suggestionType,
        undefined
      );
  }
}
