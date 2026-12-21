// SPDX-License-Identifier: EUPL-1.2
/**
 * `field_update` observation payload (Epic 40 Story 40.2, ADR-0048).
 *
 * One history log for built-in and custom fields: `observations` rows with
 * `observation_type = 'field_update'`. The table has no `source` column, so
 * `source` lives in `data`.
 */

/** Who caused the write (ADR-0048 `data.source`). */
export type FieldUpdateSource =
  | 'user'
  | 'system'
  | `import:${string}`
  | `sync:${string}`
  | `merge:${string}`
  | `undo:${string}`
  | `agent:${string}`;

/** `observations.data` for a `field_update` row. */
export interface FieldUpdateData {
  /** Built-in property key, or `attr:<attribute_id>` for custom attributes. */
  field: string;
  /** List entity id for list-scoped attributes; null for built-in fields. */
  list_id: string | null;
  /** null = the field was absent. */
  old_value: unknown;
  /** null = the field was cleared. */
  new_value: unknown;
  source: FieldUpdateSource;
}
