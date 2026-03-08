// SPDX-License-Identifier: EUPL-1.2
/**
 * Frontend types for Mac Contacts change detection (Story 9-2)
 * camelCase versions of backend snake_case types
 */

export interface FieldDiff {
  fieldName: string;
  oldValue: string | string[] | null;
  newValue: string | string[] | null;
  isCompanyChange: boolean;
}

export interface DetectedChange {
  id: string;
  syncStateId: string;
  contactId: string;
  contactName: string;
  changeType: 'field_update' | 'company_change' | 'new_fields' | 'deleted';
  fieldDiffs: FieldDiff[];
  status: 'pending' | 'accepted' | 'ignored' | 'applied';
  detectedAt: string;
  resolvedAt?: string;
}

export interface ChangeStats {
  pending: number;
  accepted: number;
  ignored: number;
  applied: number;
}
