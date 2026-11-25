// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 52.3 (Phase B): indexed blocking keys for dedup candidate generation.
 *
 * `ContactBlockingKeys` is the camelCase in-memory shape computed by
 * `BlockingKeyService`; `ContactBlockingKeyRow` is the raw snake_case SQLite
 * row shape stored/read by `BlockingKeyRepository`. Keep both in sync with
 * the `contact_blocking_keys` table defined in migration
 * `20260709000000-add-contact-blocking-keys`.
 */

export interface ContactBlockingKeys {
  /** The single precedence email (`email_norm`). */
  emailNorm: string | null;
  /** The single precedence phone (`phone_e164`). */
  phoneE164: string | null;
  nameDm: string | null;
  companyDomain: string | null;
  linkedinUrlNorm: string | null;
  /**
   * DW-340: every normalised email of the contact, stored as child rows in
   * `contact_blocking_key_values` (migration
   * `20261125120000-add-contact-blocking-key-values`). `emailNorm` is always
   * a child key too, so omitting the list keys only that one.
   */
  emailNorms?: readonly string[];
  /** DW-340: every normalised phone of the contact (see `emailNorms`). */
  phoneE164s?: readonly string[];
}

/** DW-340: one `contact_blocking_key_values` row. */
export interface ContactBlockingKeyValueRow {
  entity_id: string;
  kind: 'email' | 'phone';
  value: string;
}

export interface ContactBlockingKeyRow {
  entity_id: string;
  email_norm: string | null;
  phone_e164: string | null;
  name_dm: string | null;
  company_domain: string | null;
  linkedin_url_norm: string | null;
  updated_at: number;
}
