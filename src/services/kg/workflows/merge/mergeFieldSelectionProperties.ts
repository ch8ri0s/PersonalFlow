// SPDX-License-Identifier: EUPL-1.2
import type { MergeFieldSelections } from '../../../../types/merge';

/**
 * Map N-way UI picks to a properties patch. The N-way form only exposes
 * name/company; emails/phones/meetings are transferred separately.
 */
export function buildFieldUpdateData(
  selections: MergeFieldSelections
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (selections.first_name) data.first_name = selections.first_name;
  if (selections.last_name) data.last_name = selections.last_name;
  if (selections.company_id !== undefined)
    data.company_id = selections.company_id;
  return data;
}

/**
 * Overlay the user's field picks onto already-filled properties so
 * explicit choices (including `company_id: null`) win over survivorship.
 */
export function overlayFieldSelections(
  filledProperties: Record<string, unknown>,
  fieldUpdateData: Record<string, unknown>
): Record<string, unknown> {
  return { ...filledProperties, ...fieldUpdateData };
}
