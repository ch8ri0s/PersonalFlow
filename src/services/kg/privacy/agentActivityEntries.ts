// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent Activity entries (Story 71.6): one audit row → one list entry.
 *
 * Only tuple fields cross: `params_hash`, `profile` and the row's
 * `description` text are dropped, so they never reach the UI. A row whose
 * `metadata_json` is not a valid `agent_call` record is dropped.
 */
import { parseAgentCallRecord } from '../../../shared/agentSurface/agentCallAudit';
import type { AgentActivityEntry } from '../../../shared/agentSurface/agentActivity';

/** What the reader needs from the repository (a structural seam for tests). */
export interface AgentActivityReader {
  listAgentCalls(query: {
    host_id?: string;
    outcome?: string;
    limit: number;
    offset: number;
  }): {
    rows: { id: string; timestamp: string; metadata_json: string }[];
    total: number;
  };
  countSucceededCallsByTool(
    sinceIso: string
  ): { tool: string | null; count: number }[];
}

export function toAgentActivityEntry(row: {
  id: string;
  timestamp: string;
  metadata_json: string;
}): AgentActivityEntry | null {
  const record = parseAgentCallRecord(row.metadata_json);
  if (!record) return null;
  return {
    id: row.id,
    at: record.at || row.timestamp,
    host_id: record.host_id,
    session_id: record.session_id,
    tool: record.tool,
    outcome: record.outcome,
    reason: record.reason,
    entity_ids_returned: [...record.entity_ids_returned],
    coalesced: record.coalesced ?? null,
  };
}
