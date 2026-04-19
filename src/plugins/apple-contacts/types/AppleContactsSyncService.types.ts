// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Sync Service - Type Definitions
 *
 * Extracted from AppleContactsSyncService.ts for module decomposition.
 */

/** Apple Contact record format (camelCase, matching Apple API conventions) */
export interface AppleContact {
  identifier: string;
  givenName?: string;
  familyName?: string;
  middleName?: string;
  organizationName?: string;
  jobTitle?: string;
  departmentName?: string;
  emailAddresses?: Array<{
    label: string;
    value: string;
  }>;
  phoneNumbers?: Array<{
    label: string;
    value: string;
  }>;
  postalAddresses?: Array<{
    label: string;
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  }>;
  urlAddresses?: Array<{
    label: string;
    value: string;
  }>;
  birthday?: Date;
  note?: string;
  imageData?: Buffer;
  creationDate?: Date;
  modificationDate?: Date;
}

export interface ConflictResolution {
  sync_state_id: string;
  resolution: 'keep_local' | 'keep_apple' | 'merge';
  merged_data?: Record<string, unknown>;
}

/** Callback type for executing SQL queries via BaseServiceDB */
export type QueryExecutor = <T>(sql: string, params: unknown[]) => T[];

/** Callback type for executing single-row SQL queries via BaseServiceDB */
export type QuerySingleExecutor = <T>(
  sql: string,
  params: unknown[]
) => T | null;
