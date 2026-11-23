// SPDX-License-Identifier: EUPL-1.2
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  AgentHostGrantRow,
  AgentHostGrantWrite,
  MalformedGrantValue,
  NewAgentHostGrant,
} from './AgentHostGrantRepository.types';

interface AgentHostGrantDbRow {
  host_id: string;
  display_name: string | null;
  tool_modes: string;
  merge_mode: string;
  redacted_fields: unknown;
  summaries_only: unknown;
  created_at: string;
  updated_at: string;
}

const COLUMNS = `host_id, display_name, tool_modes, merge_mode, redacted_fields,
  summaries_only, created_at, updated_at`;

function parseJson(raw: string, column: string, hostId: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(
      `agent_host_grants.${column} for ${hostId} is not valid JSON`
    );
  }
}

function decodeToolModes(raw: string, hostId: string): Record<string, string> {
  const parsed = parseJson(raw, 'tool_modes', hostId);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    !Object.values(parsed).every((mode) => typeof mode === 'string')
  ) {
    throw new Error(
      `agent_host_grants.tool_modes for ${hostId} is not an object of modes`
    );
  }
  return parsed as Record<string, string>;
}

/**
 * Story 72.4 (D7): lenient. A value that is not JSON or not a string array
 * comes back as `{ malformed: <raw> }` (the response filter resolves it to
 * the default kinds and logs it once per raw value); it never makes the read
 * throw. Kinds are judged by `parseRedactionSettings`, not here.
 */
function decodeRedactedFields(raw: unknown): string[] | MalformedGrantValue {
  if (typeof raw !== 'string') return { malformed: raw };
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) &&
      parsed.every((field) => typeof field === 'string')
      ? (parsed as string[])
      : { malformed: raw };
  } catch {
    return { malformed: raw };
  }
}

/** Story 72.4 (D7): lenient. Anything but 0/1 is `{ malformed: <raw> }` (filter: ON). */
function decodeSummariesOnly(raw: unknown): boolean | MalformedGrantValue {
  if (raw === 0 || raw === 1) return raw === 1;
  return { malformed: raw };
}

/**
 * Decode one stored row. A corrupt `tool_modes` or `merge_mode` throws (the
 * gate fails closed); the two redaction columns decode leniently (72.4).
 */
function toRow(row: AgentHostGrantDbRow): AgentHostGrantRow {
  if (row.merge_mode !== 'off' && row.merge_mode !== 'propose') {
    throw new Error(
      `agent_host_grants.merge_mode for ${row.host_id} is not a merge mode`
    );
  }
  return {
    host_id: row.host_id,
    display_name: row.display_name,
    tool_modes: decodeToolModes(row.tool_modes, row.host_id),
    merge_mode: row.merge_mode,
    redacted_fields: decodeRedactedFields(row.redacted_fields),
    summaries_only: decodeSummariesOnly(row.summaries_only),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Story 71.3 (AD-25): store + read side for the `agent_host_grants`
 * satellite, one row per Assistant Host.
 *
 * Writers are pinned (`tests/unit/architecture/agent-host-grants-single-writer.test.ts`):
 * only `AgentHostGrantService` may call {@link insertPending} / {@link upsert}.
 *
 * Holds no try/catch: transaction-participating, so errors propagate and
 * the caller's transaction rolls back. A missing table (the headless server
 * runs no migrations) throws from `prepare`, which the gates read as "could
 * not confirm".
 */
export class AgentHostGrantRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  /** The row for `hostId`, or null. Throws when a gate column is corrupt. */
  get(hostId: string): AgentHostGrantRow | null {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM agent_host_grants WHERE host_id = ?`)
      .all(hostId) as AgentHostGrantDbRow[];
    return rows[0] ? toRow(rows[0]) : null;
  }

  /** Every row, ordered by `host_id`. */
  list(): AgentHostGrantRow[] {
    const rows = this.db
      .prepare(`SELECT ${COLUMNS} FROM agent_host_grants ORDER BY host_id`)
      .all() as AgentHostGrantDbRow[];
    return rows.map(toRow);
  }

  /**
   * Insert `grant` unless a row for its host exists. Returns true when a row
   * was inserted; an existing row is never touched.
   */
  insertPending(grant: NewAgentHostGrant): boolean {
    const result = this.db
      .prepare(
        `INSERT INTO agent_host_grants (${COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(host_id) DO NOTHING`
      )
      .run(
        grant.host_id,
        grant.display_name,
        JSON.stringify(grant.tool_modes),
        grant.merge_mode,
        JSON.stringify(grant.redacted_fields),
        grant.summaries_only ? 1 : 0,
        grant.now,
        grant.now
      ) as { changes?: number } | undefined;
    return (result?.changes ?? 0) > 0;
  }

  /**
   * Write `row` whole: insert it, or replace every configurable column of the
   * existing row (keeping its `created_at`).
   */
  upsert(row: AgentHostGrantWrite): void {
    this.db
      .prepare(
        `INSERT INTO agent_host_grants (${COLUMNS})
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(host_id) DO UPDATE SET
           display_name = excluded.display_name,
           tool_modes = excluded.tool_modes,
           merge_mode = excluded.merge_mode,
           redacted_fields = excluded.redacted_fields,
           summaries_only = excluded.summaries_only,
           updated_at = excluded.updated_at`
      )
      .run(
        row.host_id,
        row.display_name,
        JSON.stringify(row.tool_modes),
        row.merge_mode,
        JSON.stringify(row.redacted_fields),
        row.summaries_only ? 1 : 0,
        row.created_at,
        row.updated_at
      );
  }
}
