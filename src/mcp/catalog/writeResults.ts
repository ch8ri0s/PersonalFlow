// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.1: the one source of result codes for every agent write tool
 * (`add-contact`, `update-contact`, `add-note`, `record-interaction`,
 * `link-contacts`, `remove-relation`, `propose-contact`, `propose-batch`).
 *
 * Every non-error result of those tools carries, per item (or per field):
 *
 * - `result`: `applied` (the graph changed), `proposed` (a suggestion waits
 *   in the Inbox; `suggestion_id` names it) or `refused` (nothing written);
 * - `reason`: on `refused` only, one of the closed {@link WRITE_REFUSAL_REASONS}.
 *
 * An agent must never be told a value was written while it waits in the
 * Inbox. `tests/unit/mcp/catalog/writeResults.guard.test.ts` fails when a
 * write tool returns a code outside this module.
 *
 * Pure, with type-only imports: the catalog snapshot (70.5) must stay
 * importable without a service.
 */
import type { AgentToolResult } from './handlerTypes';

/** What happened to one item (or field) of a write call. */
export const WRITE_RESULT_CODES = ['applied', 'proposed', 'refused'] as const;

export type WriteResultCode = (typeof WRITE_RESULT_CODES)[number];

/**
 * Why an item was refused: a closed list (AD-23).
 *
 * Emitted today: `dismissed`, `already_contact`, `already_pending`,
 * `invalid`, `pending_cap` (Story 77.1) and `over_limit` (Story 77.3, a
 * batch over `PROPOSE_BATCH_MAX_ITEMS`) and `already_recorded`
 * (Story 95.7, `link-contacts`: the two contacts are already linked this
 * way, current or ended, under the 95.1 matching — the reverse direction
 * counts only for a symmetric type or `reports_to`↔`manages`;
 * `link-contacts` also answers `already_pending` / `dismissed` for the same
 * link in Suggestions). Reserved for later stories:
 * `human_owned` (77.4 / 77.5 edits),
 * `tool_off` and `not_available_to_hosts` (per-item answers inside a batch,
 * 77.2–77.5). A whole call the gate or the dispatcher refuses (`TOOL_OFF`,
 * `NOT_AVAILABLE_TO_HOSTS`, …) still answers with a typed agent error
 * (`agentSurfaceTypes.ts`), not an item result.
 */
export const WRITE_REFUSAL_REASONS = [
  'dismissed',
  'already_contact',
  'already_pending',
  'invalid',
  'over_limit',
  'human_owned',
  'tool_off',
  'not_available_to_hosts',
  'pending_cap',
  'already_recorded',
] as const;

export type WriteRefusalReason = (typeof WRITE_REFUSAL_REASONS)[number];

/** The agent write tools that answer through this module. */
export const AGENT_WRITE_TOOLS = [
  'add-contact',
  'update-contact',
  'add-note',
  'record-interaction',
  'link-contacts',
  'remove-relation',
  'propose-contact',
  'propose-batch',
] as const;

export type WriteItemResult =
  | { result: 'applied' }
  | { result: 'proposed'; suggestion_id: string }
  | { result: 'refused'; reason: WriteRefusalReason };

export function isWriteResultCode(value: unknown): value is WriteResultCode {
  return (
    typeof value === 'string' &&
    (WRITE_RESULT_CODES as readonly string[]).includes(value)
  );
}

export function isWriteRefusalReason(
  value: unknown
): value is WriteRefusalReason {
  return (
    typeof value === 'string' &&
    (WRITE_REFUSAL_REASONS as readonly string[]).includes(value)
  );
}

/** `{ result: 'applied', ...fields }`. */
export function applied<T extends Record<string, unknown>>(
  fields: T
): T & { result: 'applied' } {
  return { ...fields, result: 'applied' };
}

/** `{ result: 'proposed', suggestion_id, ...fields }`. */
export function proposed<T extends Record<string, unknown>>(
  suggestion_id: string,
  fields: T
): T & { result: 'proposed'; suggestion_id: string } {
  return { ...fields, result: 'proposed', suggestion_id };
}

/** `{ result: 'refused', reason, ...fields }`. */
export function refused<T extends Record<string, unknown>>(
  reason: WriteRefusalReason,
  fields: T
): T & { result: 'refused'; reason: WriteRefusalReason } {
  return { ...fields, result: 'refused', reason };
}

/** A write tool's MCP result for one item built by this module. */
export function writeResultResponse(
  body: WriteItemResult & Record<string, unknown>
): AgentToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(body, null, 2) }],
  };
}

/** Story 77.3: one item of a batch answer, at its input position. */
export type WriteBatchItemResult = WriteItemResult & {
  index: number;
} & Record<string, unknown>;

/**
 * Story 77.3: a batch answer — one result per input item, in input order,
 * with the call's tallies and one shared message.
 */
export interface WriteBatchResult {
  results: WriteBatchItemResult[];
  counts: {
    proposed: number;
    refused_by_reason: Partial<Record<WriteRefusalReason, number>>;
    /** Items carrying an `error`: their write failed or was not confirmed. */
    errors: number;
  };
  message: string;
  /** Only on a call refused whole (`over_limit`): then `results` is empty. */
  result?: 'refused';
  reason?: WriteRefusalReason;
}

/** The tallies of a batch's item results. */
export function countBatchResults(
  results: ReadonlyArray<WriteItemResult & { error?: unknown }>
): WriteBatchResult['counts'] {
  const refused_by_reason: Partial<Record<WriteRefusalReason, number>> = {};
  let proposedCount = 0;
  let errors = 0;
  for (const item of results) {
    if (item.result === 'proposed') proposedCount++;
    if (item.result === 'refused') {
      refused_by_reason[item.reason] =
        (refused_by_reason[item.reason] ?? 0) + 1;
    }
    if (typeof item.error === 'string') errors++;
  }
  return { proposed: proposedCount, refused_by_reason, errors };
}

/**
 * A batch item is a well-formed item result, except that a `proposed` item
 * may lack its `suggestion_id` when it carries an `error`: the row was
 * written but its id could not be read back.
 */
function isWriteBatchItem(item: unknown, position: number): boolean {
  if (typeof item !== 'object' || item === null) return false;
  const fields = item as Record<string, unknown>;
  if (fields.index !== position) return false;
  if (
    fields.result === 'proposed' &&
    fields.suggestion_id === undefined &&
    fields.reason === undefined
  ) {
    return typeof fields.error === 'string';
  }
  return isWriteItemResult(item);
}

/** A batch tool's MCP result: compact JSON (up to 500 items travel). */
export function writeBatchResponse(body: WriteBatchResult): AgentToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(body) }] };
}

/**
 * Whether `body` is a well-formed batch answer: every item a well-formed
 * item result whose `index` is its position, and counts that add up.
 */
export function isWriteBatchResult(body: unknown): body is WriteBatchResult {
  if (typeof body !== 'object' || body === null) return false;
  const { results, counts } = body as Record<string, unknown>;
  if (!Array.isArray(results)) return false;
  const wellFormed = results.every((item, position) =>
    isWriteBatchItem(item, position)
  );
  if (!wellFormed || typeof counts !== 'object' || counts === null) {
    return false;
  }
  const expected = countBatchResults(results as WriteItemResult[]);
  const {
    proposed: proposedCount,
    refused_by_reason,
    errors,
  } = counts as Record<string, unknown>;
  return (
    proposedCount === expected.proposed &&
    errors === expected.errors &&
    typeof refused_by_reason === 'object' &&
    refused_by_reason !== null &&
    JSON.stringify(sortedEntries(refused_by_reason)) ===
      JSON.stringify(sortedEntries(expected.refused_by_reason))
  );
}

function sortedEntries(record: object): Array<[string, unknown]> {
  return Object.entries(record).sort(([a], [b]) => a.localeCompare(b));
}

/**
 * Whether `body` is a well-formed item result: a known `result`, a known
 * `reason` exactly when refused, and a string `suggestion_id` when proposed.
 */
export function isWriteItemResult(body: unknown): body is WriteItemResult {
  if (typeof body !== 'object' || body === null) return false;
  const { result, reason, suggestion_id } = body as Record<string, unknown>;
  if (!isWriteResultCode(result)) return false;
  if (result === 'refused') return isWriteRefusalReason(reason);
  if (reason !== undefined) return false;
  if (result === 'proposed') {
    return typeof suggestion_id === 'string' && suggestion_id.length > 0;
  }
  return true;
}

/** The JSON body of a non-error tool result, or null. */
export function readWriteResultBody(result: AgentToolResult): unknown {
  if (result.isError === true) return null;
  const first = result.content[0];
  if (first?.type !== 'text' || typeof first.text !== 'string') return null;
  try {
    return JSON.parse(first.text) as unknown;
  } catch {
    return null;
  }
}

/**
 * The refusal reason the dispatcher audits a call with, or null.
 * `pending_cap` (Story 77.1): the call ran, but the host has too many
 * proposals waiting. Story 77.3: a batch is audited `pending_cap` when any of
 * its items was capped, and `over_limit` when it was refused whole.
 */
export function writeResultAuditReason(
  result: AgentToolResult
): 'pending_cap' | 'over_limit' | null {
  const body = readWriteResultBody(result);
  if (isWriteBatchResult(body)) {
    if (body.result === 'refused' && body.reason === 'over_limit') {
      return 'over_limit';
    }
    return body.results.some(
      (item) => item.result === 'refused' && item.reason === 'pending_cap'
    )
      ? 'pending_cap'
      : null;
  }
  if (!isWriteItemResult(body)) return null;
  return body.result === 'refused' && body.reason === 'pending_cap'
    ? 'pending_cap'
    : null;
}
