// SPDX-License-Identifier: EUPL-1.2
/**
 * The per-host rate limits and ceilings of the agent dispatcher (Story 71.8):
 * the one place their numbers live. Pure constants with no imports, so the
 * refusal coalescer in `agentLedger/` can read the audit window without a
 * cycle.
 *
 * - Budget: one sliding-minute budget per host, shared by all its sessions.
 *   Read-class tools draw on `read_per_window`; write and propose-only tools
 *   draw on `write_per_window`. One call is one unit (a future
 *   `propose-batch` is one write).
 * - Ceilings: per host, over a rolling 24-hour window (user decision
 *   2026-11-25): distinct entity ids returned, UTF-8 bytes of the filtered
 *   responses, and traversal calls. The store is in memory, so every count
 *   also clears on app restart. Raised 2026-12-12 (user decision) from 500
 *   entities / 2 MiB, which stopped a graph-wide gap-analysis scan (~925
 *   contacts plus their profiles) a third of the way through.
 */

export interface AgentRateLimits {
  /** Read-class calls per host per budget window. */
  read_per_window: number;
  /** Write and propose-only calls per host per budget window. */
  write_per_window: number;
  /** The sliding budget window. */
  budget_window_ms: number;
  /** Distinct entity ids returned per host per ceiling window. */
  max_distinct_entities: number;
  /** UTF-8 bytes of filtered responses per host per ceiling window. */
  max_response_bytes: number;
  /** Traversal calls per host per ceiling window. */
  max_traversals: number;
  /** The rolling ceiling window. */
  ceiling_window_ms: number;
}

export const AGENT_RATE_LIMITS: Readonly<AgentRateLimits> = Object.freeze({
  read_per_window: 60,
  write_per_window: 20,
  budget_window_ms: 60_000,
  max_distinct_entities: 2000,
  max_response_bytes: 8 * 1024 * 1024,
  max_traversals: 50,
  ceiling_window_ms: 24 * 60 * 60 * 1000,
});

/**
 * Tools whose every call is a relation traversal. Any other call that passes
 * `include_relations: true` is one too.
 */
export const AGENT_TRAVERSAL_TOOLS: ReadonlySet<string> = new Set([
  'get-relations',
  'find-path',
  'common-connections',
  'get-network',
]);

/**
 * A limiter hit (`RATE_LIMITED`, `session_ceiling`) is audited at most once
 * per this window per `(host, reason)`.
 */
export const AGENT_LIMITER_AUDIT_WINDOW_MS = 60_000;

/** The refusal reasons the limiter writes. */
export const AGENT_LIMITER_REASONS = [
  'RATE_LIMITED',
  'session_ceiling',
] as const;

export type AgentLimiterReason = (typeof AGENT_LIMITER_REASONS)[number];
