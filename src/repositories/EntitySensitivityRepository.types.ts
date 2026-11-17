// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: one `entity_sensitivity` row. Row presence means Sensitive;
 * snake_case mirrors the columns.
 */
export interface EntitySensitivityRow {
  entity_id: string;
  /** ISO timestamp of the first mark. */
  marked_at: string;
}

/** The two entity types that can carry the Sensitive flag (AD-22). */
export const SENSITIVITY_ENTITY_TYPES = ['Contact', 'Company'] as const;
export type SensitivityEntityType = (typeof SENSITIVITY_ENTITY_TYPES)[number];
