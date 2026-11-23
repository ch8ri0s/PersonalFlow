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
  /**
   * Null when the stored value is malformed (Story 72.4, D7): the response
   * filter then applies the default kinds. May hold an unknown kind, which
   * `parseRedactionSettings` also treats as malformed.
   */
  redacted_fields: string[] | null;
  /** Null when the stored value is not 0/1 (72.4, D7): the filter applies ON. */
  summaries_only: boolean | null;
  created_at: string;
  updated_at: string;
}

/** A whole row as {@link AgentHostGrantRepository.upsert} writes it. */
export interface AgentHostGrantWrite extends Omit<
  AgentHostGrantRow,
  'redacted_fields' | 'summaries_only'
> {
  redacted_fields: readonly string[];
  summaries_only: boolean;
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
