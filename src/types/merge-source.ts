// SPDX-License-Identifier: EUPL-1.2

export type MergeSource =
  | 'apple_contacts'
  // Story 54.2: Microsoft 365 contacts. Ranked after Apple Contacts in every
  // survivorship priority (both are user-curated address books).
  | 'outlook'
  | 'gmail'
  | 'linkedin'
  | 'csv'
  | 'manual'
  | 'import'
  | 'api'
  | 'sync'
  | 'unknown';

const VALID_MERGE_SOURCES = new Set<string>([
  'apple_contacts',
  'outlook',
  'gmail',
  'linkedin',
  'csv',
  'manual',
  'import',
  'api',
  'sync',
  'unknown',
]);

export function toMergeSource(source: string | undefined): MergeSource {
  if (source && VALID_MERGE_SOURCES.has(source)) {
    return source as MergeSource;
  }
  return 'manual';
}

/** True when `source` is a valid `MergeSource` (not e.g. the connector-shaped
 * `'apple'`, which is `'apple_contacts'` as a MergeSource). */
export function isMergeSource(source: string): source is MergeSource {
  return VALID_MERGE_SOURCES.has(source);
}

export interface FieldProvenanceRow {
  entity_id: string;
  field: string;
  source: MergeSource;
  confidence: number;
  set_at: number;
}

/**
 * Connectors permitted to write a `contact_source_records` row (Story 52.1).
 * A narrower set than `MergeSource`: only connectors that can produce a raw
 * per-contact source record, not every merge provenance origin.
 *
 * `'unknown'` (Story 52.7 Phase A) is the explicit "no real connector could
 * be inferred" value written by the one-time backfill migration — it is
 * never guessed at from ambiguous data, only used when every other signal
 * (`apple_sync_state`, `properties.source`/`source`, LinkedIn diff
 * observations) came up empty. It intentionally sits last in every
 * `sourcePriority`/`DEFAULT_SOURCE_PRIORITY` default: unknown must never
 * outrank a real connector, and two `unknown` candidates compare as
 * same-source (no priority difference), so a pair of backfilled records
 * never auto-merges purely on priority — recency/completeness tie-breaks
 * still apply, same as any other same-source pair.
 */
export type SourceConnector =
  | 'linkedin'
  | 'gmail'
  | 'apple'
  | 'manual'
  // Story 59.1/59.2: the official LinkedIn Member Data Portability (DMA)
  // API — a distinct connector from the browser-extension 'linkedin'
  // above, since it's a separate OAuth identity producing its own raw
  // records.
  | 'linkedin_api'
  // Story 54.2: Microsoft Graph contacts. Provenance only — the sync scope is
  // the per-account `source` (`outlook:<Graph user id>`), never this value.
  | 'outlook'
  | 'unknown';

const VALID_SOURCE_CONNECTORS = new Set<string>([
  'linkedin',
  'gmail',
  'apple',
  'manual',
  'linkedin_api',
  'outlook',
  'unknown',
]);

export function isSourceConnector(v: string): v is SourceConnector {
  return VALID_SOURCE_CONNECTORS.has(v);
}

export interface ContactSourceRecordRow {
  id: string;
  entity_id: string;
  connector: SourceConnector;
  source: string;
  remote_id: string | null;
  payload: string;
  provenance: string;
  observed_at: number;
  created_at: number;
  updated_at: number;
}
