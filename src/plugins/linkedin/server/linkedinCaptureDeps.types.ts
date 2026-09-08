// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Shared LinkedIn capture dependency types — broken out so
 * linkedinApiHandlers ↔ linkedinImportRouting do not form a cycle (ARCH-03).
 */

export type DuplicateHandling =
  | 'check'
  | 'skip'
  | 'create_anyway'
  | 'update_existing';

export type CreateContactFn = (options: any) => Promise<any>;
export type SearchByLinkedinUrlFn = (url: string) => Promise<any>;
export type SearchByNameFn = (
  firstName: string,
  lastName: string
) => Promise<any>;
export type UpdateContactFn = (contactId: string, options: any) => Promise<any>;
