// SPDX-License-Identifier: EUPL-1.2

export type MergeSource =
  | 'apple_contacts'
  | 'gmail'
  | 'linkedin'
  | 'csv'
  | 'manual'
  | 'import'
  | 'api'
  | 'sync';

const VALID_MERGE_SOURCES = new Set<string>([
  'apple_contacts',
  'gmail',
  'linkedin',
  'csv',
  'manual',
  'import',
  'api',
  'sync',
]);

export function toMergeSource(source: string | undefined): MergeSource {
  if (source && VALID_MERGE_SOURCES.has(source)) {
    return source as MergeSource;
  }
  return 'manual';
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
 */
export type SourceConnector = 'linkedin' | 'gmail' | 'apple' | 'manual';

const VALID_SOURCE_CONNECTORS = new Set<string>([
  'linkedin',
  'gmail',
  'apple',
  'manual',
]);

export function isSourceConnector(v: string): v is SourceConnector {
  return VALID_SOURCE_CONNECTORS.has(v);
}

export interface ContactSourceRecordRow {
  id: string;
  entity_id: string;
  connector: SourceConnector;
  remote_id: string | null;
  payload: string;
  provenance: string;
  observed_at: number;
  created_at: number;
  updated_at: number;
}
