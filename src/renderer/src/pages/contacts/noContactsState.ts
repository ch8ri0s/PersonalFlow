// SPDX-License-Identifier: EUPL-1.2
export interface NoContactsStateInput {
  loading: boolean;
  hasError: boolean;
  searchQuery: string;
  companyFilter: string | null;
  verificationStale: boolean;
  /** Story 95.3: the "People I know" filter is on. */
  knownPersonally: boolean;
  recordsFilterActive: boolean;
  contactCount: number;
  totalContacts: number;
}

/**
 * Story 90.8: the page offers the ways in (`empty-choices`) only when no
 * contact exists at all — loaded, no error, and no search or filter narrowing
 * the list. A search or filter with no match keeps the table's own message.
 */
export function isNoContactsState(input: NoContactsStateInput): boolean {
  if (input.loading || input.hasError) return false;
  if (input.searchQuery.length > 0) return false;
  if (input.companyFilter || input.verificationStale) return false;
  if (input.knownPersonally) return false;
  if (input.recordsFilterActive) return false;
  return input.contactCount === 0 && input.totalContacts === 0;
}
