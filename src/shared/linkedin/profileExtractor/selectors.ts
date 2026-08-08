// SPDX-License-Identifier: EUPL-1.2
/**
 * Ordered candidate selector lists for the shared LinkedIn profile
 * extractor.
 *
 * LinkedIn DOM contract verification date: 2026-07-24. The authoritative
 * note lives in `../profileExtractor.ts`; keep this date in sync with it.
 * Update both and append a change note when LinkedIn next changes the DOM
 * and we adjust selectors.
 *
 * @module shared/linkedin/profileExtractor/selectors
 */

import type { LinkedInProfileSelectors } from './types';

/** Shared root selectors used for both first_name and last_name. */
const NAME_SELECTORS = [
  'main h1.top-card-layout__title',
  'main section[data-view-name="profile-top-card"] h1',
] as const;

export const LINKEDIN_PROFILE_SELECTORS: LinkedInProfileSelectors = {
  // Top-card current position
  company: [
    '[data-test-id="profile-current-company"]',
    'main h2.top-card__subline-item-text',
    'main [aria-label*="Current position"] h2',
    'main .pv-text-details__right-panel-item-text',
    'main section[data-section="experience"] .experience-item--current h3',
  ],
  job_title: [
    '[data-test-id="profile-current-job-title"]',
    'main h1.top-card-layout__title',
    'main .pv-text-details__left-panel h1',
    // `top-card__headline` deliberately omitted — that's the tagline,
    // not the job title (Story 44.3 P-review patch).
    'main section[data-section="experience"] .experience-item--current h4',
  ],
  headline: [
    'main .top-card__headline',
    'main section[data-view-name="profile-top-card"] .top-card-layout__headline',
  ],
  location: [
    'main .top-card__subline-item-text--location',
    'main section[data-view-name="profile-top-card"] .top-card__subline-item-text',
  ],
  // first_name + last_name share the same root selectors — both
  // extract from the H1; `splitName` splits the resulting string.
  first_name: NAME_SELECTORS,
  last_name: NAME_SELECTORS,
  profile_photo_url: [
    '.pv-top-card-profile-picture__image--show',
    '.pv-top-card__photo',
    'img.profile-photo-edit__preview',
    'img[data-anonymize="headshot-photo"]',
  ],
  company_logo_url: [
    'img.ivm-view-attr__img--centered',
    'img.EntityPhoto-square-3',
    'img.pv-entity__logo-img',
  ],
  email: [
    '.pv-contact-info a[href^="mailto:"]',
    '[data-view-name="profile-card-contact-info"] a[href^="mailto:"]',
  ],
  phone: [
    '.pv-contact-info .ci-phone .t-14',
    '[data-view-name="profile-card-contact-info"] .ci-phone .t-14',
    '.pv-contact-info__ci-container .t-14',
  ],
} as const;
