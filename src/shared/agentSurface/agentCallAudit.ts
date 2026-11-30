// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent-call audit vocabulary (Story 71.2, AD-25): the one closed set of
 * `outcome` and `reason` values every `agent_call` row uses, the row shape,
 * and the classifier Agent Activity (71.6) reads rows through.
 *
 * Pure, with no import beyond the shared agent vocabulary, so the proxy and
 * the renderer can import it. Only the dispatcher in Electron main writes
 * `agent_call` rows (AD-2; `tests/unit/architecture/agentAuditWriter.test.ts`).
 */
import {
  AGENT_ERROR_CODES,
  isAssistantHostId,
  type AssistantHostId,
} from './agentSurfaceTypes';

/** `metadata_json.action` of a dispatcher call record. */
export const AGENT_CALL_ACTION = 'agent_call';

/** `metadata_json.action` values of the ledger's session records (70.1). */
export const AGENT_SESSION_ACTIONS = [
  'agent_hello',
  'agent_hello_refused',
] as const;

/** How a call ended. */
export const AGENT_CALL_OUTCOMES = ['succeeded', 'refused', 'failed'] as const;

export type AgentCallOutcomeValue = (typeof AGENT_CALL_OUTCOMES)[number];

/**
 * Why a call did not succeed: every typed agent error code, plus the reasons
 * that have no code of their own. `tool_error` is a tool that ran and
 * returned an untyped error; `internal_error` is a tool or seam that threw;
 * `pending_cap` (Story 77.1) is a proposal refused because its host session
 * already has the maximum number of proposals waiting; `over_limit`
 * (Story 77.3) is a batch refused whole for carrying too many items.
 */
export const AGENT_CALL_EXTRA_REASONS = [
  'queue_full',
  'session_ceiling',
  'invalid',
  'tool_error',
  'internal_error',
  'pending_cap',
  'over_limit',
] as const;

export const AGENT_CALL_REASONS = [
  ...AGENT_ERROR_CODES,
  ...AGENT_CALL_EXTRA_REASONS,
] as const;

export type AgentCallReason = (typeof AGENT_CALL_REASONS)[number];

export function isAgentCallReason(value: unknown): value is AgentCallReason {
  return (
    typeof value === 'string' &&
    (AGENT_CALL_REASONS as readonly string[]).includes(value)
  );
}

export function isAgentCallOutcome(
  value: unknown
): value is AgentCallOutcomeValue {
  return (
    typeof value === 'string' &&
    (AGENT_CALL_OUTCOMES as readonly string[]).includes(value)
  );
}

/**
 * One `agent_call` row's `metadata_json`. Every value is safe by
 * construction: closed-union members, ledger-minted ids, a catalog tool name
 * (null for a name the ledger does not serve), uuid-shaped entity ids and a
 * hex HMAC. A summary row adds `coalesced` and spans calls, so its
 * `session_id`, `tool` and `params_hash` are null.
 */
export interface AgentCallAuditRecord {
  action: typeof AGENT_CALL_ACTION;
  at: string;
  host_id: AssistantHostId;
  session_id: string | null;
  profile: string;
  tool: string | null;
  outcome: AgentCallOutcomeValue;
  reason: AgentCallReason | null;
  entity_ids_returned: string[];
  params_hash: string | null;
  /** Summary rows only: refusals folded into this row's window. */
  coalesced?: number;
}

/** What an audit row is, for Agent Activity. */
export type AgentAuditEntryKind =
  'agent_call' | 'agent_session' | 'before_upgrade' | 'not_agent';

/** The audit row fields the classifier reads. */
export interface ClassifiableAuditEntry {
  event_type: string;
  integration: string | null;
  metadata_json: string | null;
}

function readAction(metadata_json: string | null): unknown {
  if (!metadata_json) return undefined;
  try {
    const parsed: unknown = JSON.parse(metadata_json);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as { action?: unknown }).action
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Classify one audit row. Keys on `metadata_json.action`, not on
 * `integration`: 70.1 hello rows and the user's own `consent_change` rows
 * also carry `integration: 'mcp'`. An `mcp` row with no action predates the
 * AD-25 record ("before upgrade"); headless MCP server calls read that way
 * until 70.8.
 */
export function classifyAgentAuditEntry(
  entry: ClassifiableAuditEntry
): AgentAuditEntryKind {
  if (entry.event_type === 'consent_change') return 'not_agent';
  const action = readAction(entry.metadata_json);
  if (action === AGENT_CALL_ACTION) return 'agent_call';
  if ((AGENT_SESSION_ACTIONS as readonly unknown[]).includes(action)) {
    return 'agent_session';
  }
  if (entry.integration === 'mcp' && action === undefined) {
    return 'before_upgrade';
  }
  return 'not_agent';
}

/** True for an `agent_call` row (Agent Activity's list, Story 71.6). */
export function isAgentCallEntry(entry: ClassifiableAuditEntry): boolean {
  return classifyAgentAuditEntry(entry) === AGENT_CALL_ACTION;
}

function isStringOrNull(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

/**
 * Decode one `agent_call` row's `metadata_json` into the record, or null when
 * it is not one (wrong action, a value outside the closed sets, a malformed
 * field). A reader that gets null drops the row instead of guessing.
 */
export function parseAgentCallRecord(
  metadata_json: string | null
): AgentCallAuditRecord | null {
  if (!metadata_json) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(metadata_json);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const record = parsed as Record<string, unknown>;
  return hasRecordIdentity(record) && hasRecordResult(record)
    ? (record as unknown as AgentCallAuditRecord)
    : null;
}

/** Action, time, host, session, profile and tool. */
function hasRecordIdentity(record: Record<string, unknown>): boolean {
  return (
    record.action === AGENT_CALL_ACTION &&
    typeof record.at === 'string' &&
    isAssistantHostId(record.host_id) &&
    isStringOrNull(record.session_id) &&
    typeof record.profile === 'string' &&
    isStringOrNull(record.tool)
  );
}

/** Outcome, reason, returned ids, hash and the summary count. */
function hasRecordResult(record: Record<string, unknown>): boolean {
  const ids = record.entity_ids_returned;
  const coalesced = record.coalesced;
  return (
    isAgentCallOutcome(record.outcome) &&
    (record.reason === null || isAgentCallReason(record.reason)) &&
    Array.isArray(ids) &&
    ids.every((id) => typeof id === 'string') &&
    isStringOrNull(record.params_hash) &&
    (coalesced === undefined ||
      (typeof coalesced === 'number' &&
        Number.isInteger(coalesced) &&
        coalesced > 0))
  );
}
