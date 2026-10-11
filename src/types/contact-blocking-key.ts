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
  emailNorm: string | null;
  phoneE164: string | null;
  nameDm: string | null;
  companyDomain: string | null;
  linkedinUrlNorm: string | null;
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
