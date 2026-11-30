// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared scan discovery types used across multiple data source adapters.
 *
 * These types are source-agnostic and used by Gmail, CSV, and future adapters.
 * Gmail-specific types (ScanStatus, ScanProgress, GmailMessageMetadata, etc.)
 * live in the Gmail plugin at src/plugins/gmail/services/GmailScanService.types.ts.
 */

/** A contact discovered from a data source (email headers, CSV, etc.) */
export interface DiscoveredContact {
  email: string;
  name?: string;
  first_seen_at: string;
  last_seen_at: string;
  occurrence_count: number;
  /** Company extracted from email domain (Story 5.3) */
  company?: DiscoveredCompany;
  /** Story 38.3: Number of emails where user received FROM this address */
  from_count: number;
  /** Story 38.3: Number of emails where user sent TO this address (To/Cc) */
  to_count: number;
  /**
   * Story 77.2: id of an existing contact this person may already be (an
   * agent proposal scored at or above the review band). Copied into the
   * suggestion payload as an id only, never the contact's name.
   */
  possible_duplicate_of?: string;
}

/** A company extracted from email domain (Story 5.3) */
export interface DiscoveredCompany {
  domain: string;
  company_name: string;
  confidence: number;
  /** ID of existing company entity in KG, if matched */
  matched_company_id?: string;
}
