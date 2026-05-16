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
