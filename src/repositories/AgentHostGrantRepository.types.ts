// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3: one `agent_host_grants` row, decoded. snake_case mirrors the
 * columns; the JSON columns are parsed and `summaries_only` is a boolean.
 */
export interface AgentHostGrantRow {
  host_id: string;
  display_name: string | null;
  /** Stored modes per tool; a missing tool takes its class default. */
  tool_modes: Record<string, string>;
  merge_mode: 'off' | 'propose';
  redacted_fields: string[];
  summaries_only: boolean;
  created_at: string;
  updated_at: string;
}

/** What {@link AgentHostGrantRow} a new row starts from. */
export interface NewAgentHostGrant {
  host_id: string;
  display_name: string | null;
  tool_modes: Record<string, string>;
  merge_mode: 'off' | 'propose';
  redacted_fields: readonly string[];
  summaries_only: boolean;
  now: string;
}
