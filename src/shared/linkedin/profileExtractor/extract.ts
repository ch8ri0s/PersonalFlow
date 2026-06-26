// SPDX-License-Identifier: EUPL-1.2
/**
 * Public entry points for the shared LinkedIn profile extractor:
 * `extractProfileFields` (per-field subsetting read) and
 * `extractProfileContentBlob` (whole-profile text for LLM-assisted
 * extraction). Routes each requested field to its pre-read section.
 *
 * Requires a `document` in scope (browser / happy-dom).
 *
 * @module shared/linkedin/profileExtractor/extract
 */

import { splitName } from './parsing';
import { extractTopCardData, type TopCardData } from './topCard';
import {
  extractCurrentExperience,
  mergeExperienceWithHeadline,
  type CurrentExperience,
} from './experience';
import { extractContactInfo, extractProfilePhoto } from './contact';
import type { ProfileFieldKey } from './types';

interface FieldNeeds {
  topCard: boolean;
  experience: boolean;
  contact: boolean;
  photo: boolean;
}

function computeNeeds(wanted: Set<ProfileFieldKey>): FieldNeeds {
  const experience =
    wanted.has('company') ||
    wanted.has('job_title') ||
    wanted.has('company_logo_url');
  return {
    // Force top-card read when experience is requested — its headline
    // is the headline-parse fallback when the Experience section can't
    // yield company/job_title (career break, self-employed, modern DOM
    // missing both class anchors AND a /company/ link).
    topCard:
      wanted.has('headline') ||
      wanted.has('location') ||
      wanted.has('first_name') ||
      wanted.has('last_name') ||
      experience,
    experience,
    contact: wanted.has('email') || wanted.has('phone'),
    photo: wanted.has('profile_photo_url'),
  };
}

interface ExtractedSections {
  topCard: TopCardData;
  experience: CurrentExperience;
  contact: { email: string; phone: string };
  photo: string;
}

function readSections(needs: FieldNeeds): ExtractedSections {
  const topCard = needs.topCard
    ? extractTopCardData()
    : { name: '', headline: '', location: '' };
  const experienceRaw = needs.experience
    ? extractCurrentExperience()
    : { jobTitle: '', company: '', companyLogoUrl: '' };
  const experience =
    needs.experience && topCard.headline
      ? mergeExperienceWithHeadline(experienceRaw, topCard.headline)
      : experienceRaw;
  return {
    topCard,
    experience,
    contact: needs.contact ? extractContactInfo() : { email: '', phone: '' },
    photo: needs.photo ? extractProfilePhoto() : '',
  };
}

type FieldReader = (s: ExtractedSections) => string;

/**
 * Map each public field key to a function that pulls its value from
 * the pre-read sections. Centralising the routing here keeps
 * `extractProfileFields` flat — adding a field is one entry, not a
 * new `if` branch. A `Map` (not a plain object) sidesteps the lint
 * rule against dynamic object property access; keys remain
 * TS-checked through the `Map<ProfileFieldKey, …>` signature.
 */
const FIELD_READERS: Map<ProfileFieldKey, FieldReader> = new Map([
  ['first_name', (s: ExtractedSections) => splitName(s.topCard.name).first],
  ['last_name', (s: ExtractedSections) => splitName(s.topCard.name).last],
  ['headline', (s: ExtractedSections) => s.topCard.headline],
  ['location', (s: ExtractedSections) => s.topCard.location],
  ['company', (s: ExtractedSections) => s.experience.company],
  ['job_title', (s: ExtractedSections) => s.experience.jobTitle],
  ['company_logo_url', (s: ExtractedSections) => s.experience.companyLogoUrl],
  ['email', (s: ExtractedSections) => s.contact.email],
  ['phone', (s: ExtractedSections) => s.contact.phone],
  ['profile_photo_url', (s: ExtractedSections) => s.photo],
]);

/**
 * Read the requested fields from the LinkedIn profile DOM.
 *
 * Returns ONLY the requested fields. Fields the caller didn't ask for
 * are absent from the result (not `null`, not the empty string) so
 * consumers can distinguish "not requested" from "requested but
 * unreadable" (the latter is `null`).
 *
 * The function is async to leave room for future evolution; the
 * current implementation is synchronous internally.
 */
export async function extractProfileFields(
  fields: readonly ProfileFieldKey[]
): Promise<Partial<Record<ProfileFieldKey, string | null>>> {
  const wanted = new Set<ProfileFieldKey>(fields);
  const sections = readSections(computeNeeds(wanted));
  const out = new Map<ProfileFieldKey, string | null>();
  for (const field of wanted) {
    const reader = FIELD_READERS.get(field);
    if (!reader) continue;
    const value = reader(sections);
    out.set(field, value === '' ? null : value);
  }
  return Object.fromEntries(out) as Partial<
    Record<ProfileFieldKey, string | null>
  >;
}

/** The main profile container (the same root the field readers scope to). */
function getProfileRoot(): HTMLElement | null {
  return (
    document.querySelector<HTMLElement>('.scaffold-layout__main') ??
    document.querySelector<HTMLElement>('main')
  );
}

/**
 * Capture the profile's visible text as a single blob for LLM-assisted
 * extraction (P2). Unlike `extractProfileFields` — which reads brittle
 * per-field selectors and only the current role — this returns the whole
 * main-column text (top card + about + full experience + education + skills)
 * so a model can parse the rich structure that selectors miss, resiliently
 * to LinkedIn's deploy-time class-name churn.
 *
 * Returns visible text only (no network, no Voyager interception here — the
 * caller may attach intercepted Voyager JSON separately). Capped so a huge
 * DOM can't blow the model's context window.
 */
export function extractProfileContentBlob(maxChars = 12_000): {
  visibleText: string;
} {
  const root = getProfileRoot() ?? document.body;
  // innerText (real Chromium) collapses hidden/script text; textContent is the
  // happy-dom / fallback path. Normalise runs of blank lines.
  const raw = root?.innerText || root?.textContent || '';
  const text = raw
    // Strip trailing whitespace per line without a regex (trimEnd is linear and
    // sidesteps the S5852 backtracking heuristic), then collapse blank runs.
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return {
    visibleText: text.length > maxChars ? text.slice(0, maxChars) : text,
  };
}
