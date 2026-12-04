// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity (Story 71.6): what the panel reads, shared by the audit
 * reader in main and the renderer.
 *
 * - The tool-class mirror: the renderer must not import `src/mcp`, so the
 *   class of each catalog tool is copied here; a test pins it to
 *   `AGENT_CATALOG`.
 * - The list entry and weekly counter shapes (snake_case: they cross the
 *   bridge, which camelCases them for the renderer).
 * - The weekly counter maths, from audit rows and grant state only (no
 *   telemetry).
 *
 * Pure, with no import beyond the shared agent vocabulary. Raw params,
 * `params_hash` and the audit row's `description` are not part of an entry:
 * they never reach the UI.
 */
import type { AgentCallOutcomeValue, AgentCallReason } from './agentCallAudit';
import {
  isCloudAssistantHost,
  type AssistantHostId,
} from './agentSurfaceTypes';

/** The class of a catalog tool (mirrors `AgentToolClass` in `src/mcp`). */
export type AgentActivityToolClass = 'read' | 'write' | 'propose-only';

/** Every catalog tool's class. Pinned to `AGENT_CATALOG` by a parity test. */
export const AGENT_TOOL_CLASSES = {
  'find-contacts': 'read',
  'get-contact': 'read',
  'search-graph': 'read',
  'query-entities': 'read',
  'get-relations': 'read',
  'find-path': 'read',
  'common-connections': 'read',
  'find-duplicates': 'read',
  'crm-summary': 'read',
  'gap-analysis': 'read',
  'get-network': 'read',
  'add-contact': 'write',
  'update-contact': 'write',
  'add-note': 'write',
  'record-interaction': 'write',
  'link-contacts': 'write',
  'remove-relation': 'write',
  'propose-contact': 'propose-only',
  'propose-batch': 'propose-only',
} as const satisfies Record<string, AgentActivityToolClass>;

export type AgentActivityToolName = keyof typeof AGENT_TOOL_CLASSES;

export const AGENT_ACTIVITY_TOOL_NAMES = Object.keys(
  AGENT_TOOL_CLASSES
) as AgentActivityToolName[];

export function isAgentActivityToolName(
  value: unknown
): value is AgentActivityToolName {
  return typeof value === 'string' && Object.hasOwn(AGENT_TOOL_CLASSES, value);
}

/** The class of a tool, or null for a name the catalog does not serve. */
const TOOL_CLASS_BY_NAME: ReadonlyMap<string, AgentActivityToolClass> = new Map(
  Object.entries(AGENT_TOOL_CLASSES)
);

export function agentToolClass(
  tool: string | null
): AgentActivityToolClass | null {
  return tool === null ? null : (TOOL_CLASS_BY_NAME.get(tool) ?? null);
}

/** Default page size of the list (as the raw audit log). */
export const AGENT_ACTIVITY_PAGE_SIZE = 50;

/** The counter's window: the last 7 days. */
export const AGENT_ACTIVITY_COUNTER_DAYS = 7;

/** One agent call in the list. The audit entry id keys the row. */
export interface AgentActivityEntry {
  id: string;
  at: string;
  host_id: AssistantHostId;
  /** Null on a coalesced summary row. Room for 79.1 "Undo this session". */
  session_id: string | null;
  tool: string | null;
  outcome: AgentCallOutcomeValue;
  reason: AgentCallReason | null;
  entity_ids_returned: string[];
  /** Summary rows only: how many refused calls the row stands for. */
  coalesced: number | null;
}

/** Server-side filters (the chips). */
export interface AgentActivityFilters {
  host_id?: AssistantHostId;
  outcome?: AgentCallOutcomeValue;
}

export interface AgentActivityPagination {
  limit?: number;
  offset?: number;
}

export interface AgentActivityPage {
  entries: AgentActivityEntry[];
  /** Matching agent calls, with the filters applied. */
  total: number;
  limit: number;
  offset: number;
}

/** Succeeded calls per tool in the counter's window. */
export interface AgentActivityToolCount {
  tool: string | null;
  count: number;
}

/** The weekly local counter in the panel header. */
export interface AgentActivityWeeklyCounter {
  /** Succeeded read-class calls. */
  questions_answered: number;
  /**
   * Succeeded write-class plus propose-only calls. Every write is a
   * proposal until Direct exists (79.2), which must split this count.
   */
  proposals_made: number;
  /** Whether any cloud host is enabled now. */
  cloud_host_enabled: boolean;
  /** Start of the window (ISO). */
  since: string;
}

/** Start of the counter's window for `now`. */
export function agentActivityCounterSince(now: Date): string {
  return new Date(
    now.getTime() - AGENT_ACTIVITY_COUNTER_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
}

/** The counter, from succeeded-call counts and the hosts' grant states. */
export function buildAgentActivityWeeklyCounter(input: {
  succeeded: readonly AgentActivityToolCount[];
  grants: readonly { host_id: string; state: string }[];
  since: string;
}): AgentActivityWeeklyCounter {
  let questions = 0;
  let proposals = 0;
  for (const { tool, count } of input.succeeded) {
    const toolClass = agentToolClass(tool);
    if (toolClass === 'read') questions += count;
    else if (toolClass === 'write' || toolClass === 'propose-only') {
      proposals += count;
    }
  }
  return {
    questions_answered: questions,
    proposals_made: proposals,
    cloud_host_enabled: input.grants.some(
      (grant) =>
        grant.state === 'enabled' && isCloudAssistantHost(grant.host_id)
    ),
    since: input.since,
  };
}
