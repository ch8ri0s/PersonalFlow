// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed records layer — shared types (ADR-0047 / ADR-0048, slice 1a).
 *
 * snake_case throughout: these cross the IPC bridge as-is and the typed
 * renderer client converts to camelCase (AD-5).
 */

/** Every field type the `attribute_definitions.field_type` CHECK allows. */
export type FieldType =
  | 'text'
  | 'long_text'
  | 'number'
  | 'currency'
  | 'checkbox'
  | 'rating'
  | 'date'
  | 'timestamp'
  | 'url'
  | 'email'
  | 'phone'
  | 'select'
  | 'multi_select'
  | 'status'
  | 'record_ref';

/** The types this slice's codec supports; everything else fails closed. */
export const SUPPORTED_FIELD_TYPES = [
  'text',
  'number',
  'select',
  'date',
] as const;
export type SupportedFieldType = (typeof SUPPORTED_FIELD_TYPES)[number];

/** Entity types an attribute may target in this slice. */
export type RecordEntityType = 'Contact';

export interface AttributeOption {
  id: string;
  attribute_id: string;
  title: string;
  color: string;
  position: number;
  is_archived: 0 | 1;
  created_at: number;
}

export interface AttributeDefinition {
  id: string;
  target_kind: 'entity' | 'list';
  entity_type: string | null;
  list_id: string | null;
  api_slug: string;
  title: string;
  description: string | null;
  field_type: FieldType;
  is_required: 0 | 1;
  is_archived: 0 | 1;
  config: Record<string, unknown>;
  position: number;
  created_at: number;
  updated_at: number;
  options: AttributeOption[];
}

/** The slice of a definition the codec needs. */
export interface CodecAttribute {
  id: string;
  field_type: FieldType;
  options: ReadonlyArray<Pick<AttributeOption, 'id' | 'is_archived'>>;
}

/** The typed value columns of `entity_attribute_values`. */
export interface EncodedValue {
  value_text: string | null;
  value_number: number | null;
  value_json: string | null;
}

export interface StoredAttributeValue extends EncodedValue {
  entity_id: string;
  attribute_id: string;
  value_set_at: number;
  set_by: string;
}

/** A decoded value as it crosses IPC. */
export type AttributeScalar = string | number;

/** One `field_update` row as the history reader returns it (ADR-0048). */
export interface FieldChange {
  id: string;
  entity_id: string;
  observed_at: string;
  field: string;
  list_id: string | null;
  old_value: AttributeScalar | null;
  new_value: AttributeScalar | null;
  source: string;
}

/**
 * AD-28 port shape: services emit `{entity_type, operation, entity_ids}`
 * after commit; the Electron adapter turns it into `kg:change`.
 */
export interface GraphChange {
  entity_type: string;
  operation: 'created' | 'updated' | 'deleted';
  entity_ids: string[];
}

export interface GraphChangeSink {
  emit(change: GraphChange): void;
}
