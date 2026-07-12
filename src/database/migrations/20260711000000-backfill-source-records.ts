// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3-multiple-ciphers';
import type { SourceConnector } from '../../types/merge-source';

/**
 * Story 52.7 (Phase A): one-time, reversible, idempotent backfill of
 * `contact_source_records` (Story 52.1) for every contact that predates the
 * raw source-record layer.
 *
 * Data-safety-critical: this is INFERENCE, not invention. Each contact is
 * assigned a connector from the best available signal, in priority order:
 *
 *   1. `apple_sync_state` row for the entity exists -> 'apple'
 *   2. `properties.source` (fallback: `entities.source` column) maps to a
 *      known connector ('linkedin' | 'gmail' | 'apple_contacts' -> 'apple' |
 *      'manual') -> that connector
 *   3. A `linkedin_diff_checked`/`linkedin_diff_applied` observation exists
 *      for the entity -> 'linkedin'
 *   4. Otherwise -> 'unknown' (never guessed)
 *
 * `contact_source_records` is additive infrastructure (Story 52.1 Phase A)
 * and this backfill never overwrites an existing row for an entity — the
 * `NOT EXISTS` guard in the selection query makes `up()` safe to re-run
 * (idempotent), and `down()` only removes rows this migration created
 * (tagged via `provenance.method = 'backfill'`), never a live connector's
 * write.
 *
 * This migration does NOT wire any connector to write forward (that is
 * Story 52.7 Phase B, the sweep) — it only backstops history for contacts
 * that already existed before Phase A/B landed.
 */

interface ContactRow {
  id: string;
  source: string | null;
  properties: string | null;
  created_at: string | null;
  updated_at: string | null;
}

interface AppleSyncRow {
  apple_identifier: string;
  last_synced: string | null;
}

interface LinkedInObservationRow {
  observed_at: string | null;
}

function tableExists(db: Database.Database, name: string): boolean {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name);
  return !!row;
}

/**
 * Map a `properties.source`/`entities.source` value to a known connector.
 * Only the four live connectors are recognized here — everything else
 * (`csv`, `import`, `api`, `sync`, unset) falls through to the caller's
 * next inference step, ultimately `'unknown'`.
 */
function mapPropertySourceToConnector(
  source: string | undefined
): SourceConnector | null {
  if (source === 'linkedin') return 'linkedin';
  if (source === 'gmail') return 'gmail';
  if (source === 'apple_contacts' || source === 'apple') return 'apple';
  if (source === 'manual') return 'manual';
  return null;
}

function safeParseProperties(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Infers the source connector for a contact, in priority order:
 * apple_sync_state → properties.source → a LinkedIn diff observation →
 * `unknown`. Extracted from `up()` to keep its cognitive complexity in bounds.
 */
function inferBackfillConnector(
  appleRow: AppleSyncRow | undefined,
  propertySource: string | undefined,
  linkedinObsRow: LinkedInObservationRow | undefined
): { connector: SourceConnector; inferredFrom: string } {
  if (appleRow) {
    return { connector: 'apple', inferredFrom: 'apple_sync_state' };
  }
  const mapped = mapPropertySourceToConnector(propertySource);
  if (mapped) {
    return { connector: mapped, inferredFrom: 'properties.source' };
  }
  if (linkedinObsRow) {
    return { connector: 'linkedin', inferredFrom: 'linkedin_diff_observation' };
  }
  return { connector: 'unknown', inferredFrom: 'none' };
}

/** The `remote_id` to key the backfilled record on — the connector's external
 * id when available, else the entity id (never null). */
function resolveBackfillRemoteId(
  connector: SourceConnector,
  appleRow: AppleSyncRow | undefined,
  linkedinUrl: string | null,
  contactId: string
): string {
  if (connector === 'apple' && appleRow) return appleRow.apple_identifier;
  if (connector === 'linkedin' && linkedinUrl) return linkedinUrl;
  return contactId;
}

export async function up(db: Database.Database): Promise<void> {
  console.log(
    'Backfilling contact_source_records for pre-existing contacts...'
  );

  if (!tableExists(db, 'contact_source_records')) {
    console.log(
      'contact_source_records table not found — skipping backfill (migration ordering issue?).'
    );
    return;
  }

  const hasAppleSyncState = tableExists(db, 'apple_sync_state');
  const hasObservations = tableExists(db, 'observations');

  const contacts = db
    .prepare(
      `
      SELECT id, source, properties, created_at, updated_at
      FROM entities e
      WHERE type = 'Contact'
        AND is_current = 1
        AND NOT EXISTS (
          SELECT 1 FROM contact_source_records csr WHERE csr.entity_id = e.id
        )
    `
    )
    .all() as ContactRow[];

  if (contacts.length === 0) {
    console.log('No contacts need backfilling — nothing to do.');
    return;
  }

  const appleStmt = hasAppleSyncState
    ? db.prepare(
        `SELECT apple_identifier, last_synced FROM apple_sync_state
         WHERE contact_id = ? ORDER BY last_synced DESC LIMIT 1`
      )
    : null;

  const linkedinObsStmt = hasObservations
    ? db.prepare(
        `SELECT observed_at FROM observations
         WHERE entity_id = ? AND observation_type IN ('linkedin_diff_checked', 'linkedin_diff_applied')
         ORDER BY observed_at DESC LIMIT 1`
      )
    : null;

  const toEpochMsStmt = db.prepare(
    `SELECT CAST(strftime('%s', ?) AS INTEGER) AS s`
  );
  const toEpochMs = (value: string | null | undefined): number | null => {
    if (!value) return null;
    const row = toEpochMsStmt.get(value) as { s: number | null };
    return row.s === null ? null : row.s * 1000;
  };

  // ON CONFLICT DO NOTHING: two distinct contacts can legitimately share a
  // linkedin_url / apple_identifier (that's exactly the historical-duplicate
  // case this migration precedes a sweep to clean up). Without this, the
  // second row violates UNIQUE(connector, remote_id) and — because Umzug wraps
  // up() in one transaction — rolls back the ENTIRE backfill on every launch.
  // remote_id is always non-null here (falls back to contact.id), so the
  // conflict target never mis-fires on NULL. The skipped contact keeps its
  // entity; the sweep merges the pair and the survivor keeps the record.
  // (Story 52.7 review)
  const insertStmt = db.prepare(`
    INSERT INTO contact_source_records
      (id, entity_id, connector, remote_id, payload, provenance, observed_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(connector, remote_id) DO NOTHING
  `);

  const nowMs = Date.now();
  let backfilled = 0;

  for (const contact of contacts) {
    const properties = safeParseProperties(contact.properties);
    const propertySource =
      typeof properties.source === 'string'
        ? properties.source
        : (contact.source ?? undefined);
    const linkedinUrl =
      typeof properties.linkedin_url === 'string'
        ? properties.linkedin_url
        : null;

    const appleRow = appleStmt?.get(contact.id) as AppleSyncRow | undefined;
    const linkedinObsRow = linkedinObsStmt?.get(contact.id) as
      | LinkedInObservationRow
      | undefined;

    const { connector, inferredFrom } = inferBackfillConnector(
      appleRow,
      propertySource,
      linkedinObsRow
    );

    const remoteId = resolveBackfillRemoteId(
      connector,
      appleRow,
      linkedinUrl,
      contact.id
    );

    const observedAt =
      toEpochMs(appleRow?.last_synced) ??
      toEpochMs(linkedinObsRow?.observed_at) ??
      toEpochMs(contact.updated_at) ??
      toEpochMs(contact.created_at) ??
      nowMs;

    const provenance = JSON.stringify({
      method: 'backfill',
      inferred_from: inferredFrom,
      observed_at: observedAt,
    });

    const info = insertStmt.run(
      randomUUID(),
      contact.id,
      connector,
      remoteId,
      contact.properties ?? '{}',
      provenance,
      observedAt,
      nowMs,
      nowMs
    );
    // Count only rows that actually inserted — a shared (connector, remote_id)
    // is skipped by ON CONFLICT DO NOTHING (changes === 0).
    backfilled += info.changes;
  }

  console.log(
    `Backfilled ${backfilled} contact_source_records row(s) for ${contacts.length} eligible contact(s).`
  );
}

export async function down(db: Database.Database): Promise<void> {
  console.log(
    'Removing backfilled contact_source_records rows (provenance.method = backfill)...'
  );

  if (!tableExists(db, 'contact_source_records')) {
    console.log('contact_source_records table not found — nothing to undo.');
    return;
  }

  const result = db
    .prepare(
      `DELETE FROM contact_source_records WHERE json_extract(provenance, '$.method') = 'backfill'`
    )
    .run();

  console.log(`Removed ${result.changes} backfilled row(s).`);
}
