// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.1 (AD-24): what every agent proposal carries.
 *
 * A proposal an assistant host sends through the ledger dispatcher is stored
 * with `source_context = 'agent:<host_id>'` and a provenance stamp in
 * `payload.provenance`, never in entity properties (the 77.6 applier strips
 * it). Its stored confidence is one fixed value; the scorer's or the agent's
 * own value stays in the payload as `agent_confidence` and never approves
 * anything.
 *
 * Pure, with no runtime import, so the services, the dispatcher and the
 * renderer share one vocabulary.
 */

/** Prefix of every agent proposal's `source_context`. */
export const AGENT_SOURCE_PREFIX = 'agent:';

/** Legacy headless-MCP source; rows read as "an assistant (before upgrade)". */
export const LEGACY_AGENT_SOURCE = 'mcp-agent';

/**
 * The confidence every agent proposal is stored with (Olivier, 2026-11-26):
 * mid-list, inside the "medium" band. Nothing approves on confidence.
 */
export const AGENT_PROPOSAL_CONFIDENCE = 0.5;

/**
 * Story 77.3: the most people one `propose-batch` call may carry. Over it
 * the whole call is refused `over_limit`, before any item is processed.
 */
export const PROPOSE_BATCH_MAX_ITEMS = 500;

/**
 * Pending proposals one `(host_id, session_id)` may have waiting, counting
 * `pending` and `deferred` (Olivier, 2026-11-26). Over it, an item is refused
 * `pending_cap`. Story 77.3 (decided 2026-11-27): raised from 50 to 500 for
 * every agent proposal, so one full batch fits. Its own policy: changing the
 * batch size does not change it.
 */
export const AGENT_PENDING_CAP = 500;

/** Where the agent says the data came from. Displayed only. */
export const AGENT_ORIGINS = [
  'user_request',
  'pasted_content',
  'host_connector',
] as const;

export type AgentOrigin = (typeof AGENT_ORIGINS)[number];

/** The least trusted origin: absent and unknown values are stored as it. */
export const DEFAULT_AGENT_ORIGIN: AgentOrigin = 'pasted_content';

export function isAgentOrigin(value: unknown): value is AgentOrigin {
  return (
    typeof value === 'string' &&
    (AGENT_ORIGINS as readonly string[]).includes(value)
  );
}

/** Absent or unknown → `pasted_content`. Never raises trust. */
export function normalizeAgentOrigin(value: unknown): AgentOrigin {
  return isAgentOrigin(value) ? value : DEFAULT_AGENT_ORIGIN;
}

/** `payload.provenance` of an agent proposal. */
export interface AgentProvenance {
  host_id: string;
  session_id: string;
  tool: string;
  origin: AgentOrigin;
  /** ISO time the call was received. */
  at: string;
}

/** `agent:<host_id>`. */
export function agentSourceContext(host_id: string): string {
  return `${AGENT_SOURCE_PREFIX}${host_id}`;
}

/** The host id of an `agent:<host_id>` source, or null. */
export function agentHostOf(source: string | null | undefined): string | null {
  if (!source?.startsWith(AGENT_SOURCE_PREFIX)) return null;
  const host = source.slice(AGENT_SOURCE_PREFIX.length);
  return host.length > 0 ? host : null;
}
