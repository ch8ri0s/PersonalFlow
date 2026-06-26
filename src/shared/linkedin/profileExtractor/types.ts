// SPDX-License-Identifier: EUPL-1.2
/**
 * Public types for the shared LinkedIn profile extractor.
 *
 * Extracted from the original single-file module so the entry
 * (`../profileExtractor.ts`) stays small while preserving the exact
 * public type surface consumers import.
 *
 * @module shared/linkedin/profileExtractor/types
 */

/**
 * All profile field keys this module knows how to extract. Both
 * surfaces (extension + embedded tab) draw from this set; each caller
 * picks the subset it wants per `extractProfileFields(fields)`.
 */
export type ProfileFieldKey =
  | 'company'
  | 'job_title'
  | 'headline'
  | 'location'
  | 'first_name'
  | 'last_name'
  | 'profile_photo_url'
  | 'company_logo_url'
  | 'email'
  | 'phone';

/**
 * Full profile data shape — every field this module can extract.
 * Consumers receive `Partial<ProfileData>` from `extractProfileFields`
 * because fields the caller didn't request are absent (not null).
 *
 * Snake_case field names match the wire contract the Chrome extension
 * has been using since Story 35.
 */
export interface ProfileData {
  company: string;
  job_title: string;
  headline: string;
  location: string;
  first_name: string;
  last_name: string;
  profile_photo_url: string;
  company_logo_url: string;
  email: string;
  phone: string;
}

/**
 * Ordered candidate selectors per field. Each runtime helper tries
 * candidates in order and stops at the first hit. Prefer
 * `[data-test-id]` attributes when LinkedIn exposes them — they
 * survive class-name churn.
 *
 * The lists target the contact's CURRENT position (the top-card area
 * on a public profile), NOT the experience history. The diff is
 * against `works_at` rows with `is_current = 1`.
 */
export interface LinkedInProfileSelectors {
  readonly company: readonly string[];
  readonly job_title: readonly string[];
  readonly headline: readonly string[];
  readonly location: readonly string[];
  readonly first_name: readonly string[];
  readonly last_name: readonly string[];
  readonly profile_photo_url: readonly string[];
  readonly company_logo_url: readonly string[];
  readonly email: readonly string[];
  readonly phone: readonly string[];
}
