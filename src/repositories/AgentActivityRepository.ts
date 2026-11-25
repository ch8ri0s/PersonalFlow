// SPDX-License-Identifier: EUPL-1.2
/**
 * AgentActivityRepository (Story 71.6) — the read-only queries behind Agent
 * Activity. Audit rows are `AuditLog` entities; their `metadata_json` is a
 * JSON string inside `properties`, so the reads `json_extract` it twice.
 *
 * Only `agent_call` rows (`metadata_json.action`, never `consent_change`
 * rows) are selected, and the host and outcome filters run in SQL, so a page
 * is never thinned by hello or consent rows and `total` matches the filter.
 * Every `json_extract` is guarded by `json_valid` (a malformed row yields
 * NULL, never an error).
 */
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import { AGENT_CALL_ACTION } from '../shared/agentSurface/agentCallAudit';

/** One `agent_call` audit row, undecoded. */
export interface AgentCallAuditRow {
  id: string;
  timestamp: string;
  metadata_json: string;
}

export interface AgentCallQuery {
  host_id?: string;
  outcome?: string;
  limit: number;
  offset: number;
}

export interface AgentCallToolCount {
  tool: string | null;
  count: number;
}

/** `properties.<key>`, NULL on invalid JSON. */
const PROPERTY = (key: string): string =>
  `CASE WHEN json_valid(e.properties)
    THEN json_extract(e.properties, '$.${key}') END`;

const METADATA = PROPERTY('metadata_json');

/** `metadata_json.<key>`, NULL on invalid JSON. */
const META = (key: string): string =>
  `CASE WHEN json_valid(${METADATA})
    THEN json_extract(${METADATA}, '$.${key}') END`;

const TIMESTAMP = `COALESCE(${PROPERTY('timestamp')}, e.created_at)`;

/** Current `agent_call` rows (the classifier's rule, in SQL). */
const AGENT_CALL_WHERE = `e.type = 'AuditLog'
  AND e.is_current = 1 AND e.deleted_at IS NULL
  AND COALESCE(${PROPERTY('event_type')}, '') <> 'consent_change'
  AND ${META('action')} = ?`;

export class AgentActivityRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /** A page of agent calls, newest first, and the filtered total. */
  listAgentCalls(query: AgentCallQuery): {
    rows: AgentCallAuditRow[];
    total: number;
  } {
    const clauses = [AGENT_CALL_WHERE];
    const params: unknown[] = [AGENT_CALL_ACTION];
    if (query.host_id) {
      clauses.push(`${META('host_id')} = ?`);
      params.push(query.host_id);
    }
    if (query.outcome) {
      clauses.push(`${META('outcome')} = ?`);
      params.push(query.outcome);
    }
    const where = clauses.join(' AND ');
    const rows = this.db
      .prepare(
        `SELECT e.id AS id, ${TIMESTAMP} AS timestamp,
                ${METADATA} AS metadata_json
         FROM entities e
         WHERE ${where}
         ORDER BY timestamp DESC, e.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, query.limit, query.offset) as AgentCallAuditRow[];
    const counted = this.db
      .prepare(`SELECT COUNT(*) AS total FROM entities e WHERE ${where}`)
      .all(...params) as { total: number }[];
    return { rows, total: counted[0]?.total ?? 0 };
  }

  /** Succeeded agent calls since `sinceIso`, counted per tool. */
  countSucceededCallsByTool(sinceIso: string): AgentCallToolCount[] {
    return this.db
      .prepare(
        `SELECT ${META('tool')} AS tool, COUNT(*) AS count
         FROM entities e
         WHERE ${AGENT_CALL_WHERE}
           AND ${META('outcome')} = 'succeeded'
           AND ${TIMESTAMP} >= ?
         GROUP BY tool`
      )
      .all(AGENT_CALL_ACTION, sinceIso) as AgentCallToolCount[];
  }
}
