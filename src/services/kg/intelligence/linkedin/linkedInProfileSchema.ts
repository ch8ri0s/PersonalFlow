// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';

/**
 * Rich LinkedIn profile schema (LLM-assisted extraction).
 *
 * The deterministic extractor (`src/shared/linkedin/profileExtractor.ts`)
 * captures ~4-10 flat, current-only fields via brittle CSS selectors. This
 * schema is the target shape for an LLM that reads the profile's structured
 * Voyager JSON + visible text and returns the *rich* signal a CRM wants —
 * full experience history, education, skills, about — resiliently (the model
 * reads text/JSON, not deploy-rotated class names).
 *
 * Field names are snake_case to map cleanly onto the existing LinkedIn import
 * `contactDataSchema` (first_name, job_title, company, …) without a transform.
 */

/**
 * An optional free-text field that tolerates the wrong JSON scalar type.
 * Gemma-3-1B often answers `null` for "not present", a bare number for a year
 * (`"start_year": 2015`), or a boolean where it reads `current_company` as a
 * flag (`"current_company": true`). A strict `z.string()` rejected the whole
 * profile for one such value, so every other field was lost too (DW-212).
 * Here `null` and booleans drop the field and finite numbers become strings;
 * any other wrong type still fails validation.
 */
const optionalText = z
  .preprocess((value) => {
    if (value === null || typeof value === 'boolean') return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) {
      return String(value);
    }
    return value;
  }, z.string().optional())
  .optional();

export const LinkedInExperienceSchema = z.object({
  company: z.string().min(1),
  title: optionalText,
  /** Free-form as shown on LinkedIn (e.g. "Jan 2021", "2019"). Not normalised. */
  start_date: optionalText,
  end_date: optionalText,
  is_current: z.boolean().optional(),
  location: optionalText,
});
export type LinkedInExperience = z.infer<typeof LinkedInExperienceSchema>;

export const LinkedInEducationSchema = z.object({
  school: z.string().min(1),
  degree: optionalText,
  field: optionalText,
  start_year: optionalText,
  end_year: optionalText,
});
export type LinkedInEducation = z.infer<typeof LinkedInEducationSchema>;

export const LinkedInRichProfileSchema = z
  .object({
    first_name: optionalText,
    last_name: optionalText,
    headline: optionalText,
    about: optionalText,
    location: optionalText,
    /** Convenience: the current role, also present as is_current in experiences. */
    current_company: optionalText,
    current_title: optionalText,
    experiences: z.array(LinkedInExperienceSchema).default([]),
    education: z.array(LinkedInEducationSchema).default([]),
    skills: z.array(z.string()).default([]),
    emails: z.array(z.string()).default([]),
    phones: z.array(z.string()).default([]),
  })
  .transform((profile) => {
    // The prompt defines current_company as a mirror of the is_current
    // experience; when the reply leaves it out (or sent a non-string that
    // was dropped above), take it from that experience.
    if (profile.current_company !== undefined) return profile;
    const current = profile.experiences.find((role) => role.is_current);
    return current ? { ...profile, current_company: current.company } : profile;
  });
export type LinkedInRichProfile = z.infer<typeof LinkedInRichProfileSchema>;

/**
 * The snake_case key list the LLM must emit. Kept as a const so the prompt and
 * the schema can never drift (the prompt is generated from this).
 */
export const LINKEDIN_RICH_PROFILE_KEYS = [
  'first_name',
  'last_name',
  'headline',
  'about',
  'location',
  'current_company',
  'current_title',
  'experiences',
  'education',
  'skills',
  'emails',
  'phones',
] as const;
