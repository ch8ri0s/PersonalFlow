// SPDX-License-Identifier: EUPL-1.2

/**
 * Toggle a company id within a selection list: remove it if present,
 * otherwise append it. Pure helper used by the table's selection state.
 */
export function toggleSelectionId(
  selectedIds: string[],
  companyId: string
): string[] {
  return selectedIds.includes(companyId)
    ? selectedIds.filter((id) => id !== companyId)
    : [...selectedIds, companyId];
}
