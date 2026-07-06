// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared Employment types.
 *
 * Extracted from EmploymentHistoryCard.tsx so the card, the edit modal, the
 * edit-form hook, and the overlap-detection util can share EmploymentData
 * without forming an import cycle. Re-exported from EmploymentHistoryCard.tsx
 * (and the Employment barrel) for backward compatibility.
 */

/**
 * Employment data structure from contact:getDetail endpoint
 * Story 1.8: Added relationId for edit capability
 */
export interface EmploymentData {
  relationId: string;
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
}
