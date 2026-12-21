// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 71.3 (Epic 71, AD-25): `agent_host_grants` satellite.
 *
 * One row per Assistant Host (`host_id`, a member of the closed
 * `AssistantHostId` union). The host's lifecycle (enabled / revoked) is the
 * `Consent` entity of `IntegrationType` `agent_host` that `ConsentService`
 * owns; this row carries the per-host configuration beside it:
 *
 * - `tool_modes`: JSON object `{ <tool name>: <mode> }`. A tool missing from
 *   it takes its class default (read `on`, write / propose-only `propose`).
 * - `merge_mode`: the merge line, `off` or `propose`.
 * - `redacted_fields`: JSON string array (enforced by Story 72.4).
 * - `summaries_only`: 0 / 1 (enforced by Story 72.4).
 *
 * A row without a granted `Consent` is a pending host. Creates the table
 * only: there is no upgrade step (green field, 2026-11-20). The
 * `legacy-unnamed` grant is created when agent access is turned on.
 */

export function up(db: Database.Database): void {
  console.log('Creating agent_host_grants table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS agent_host_grants (
      host_id TEXT PRIMARY KEY,
      display_name TEXT,
      tool_modes TEXT NOT NULL DEFAULT '{}',
      merge_mode TEXT NOT NULL DEFAULT 'off'
        CHECK (merge_mode IN ('off', 'propose')),
      redacted_fields TEXT NOT NULL,
      summaries_only INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  console.log('agent_host_grants table created');
}

export function down(db: Database.Database): void {
  console.log('Dropping agent_host_grants table...');
  db.exec(`DROP TABLE IF EXISTS agent_host_grants;`);
  console.log('agent_host_grants table dropped');
}
