// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4, D8: the free-text detectors live in
 * `src/shared/agentSurface/textDetectors.ts` (Story 90.6) so the response
 * filter and contact-search blinding share one detector and can never
 * disagree on what carries an email address or a phone number.
 */
export {
  containsEmailAddress,
  containsPhoneNumber,
  normalizeForDetection,
  textCarries,
} from '../../../shared/agentSurface/textDetectors';
