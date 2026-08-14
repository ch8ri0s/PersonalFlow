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

export const LinkedInExperienceSchema = z.object({
  company: z.string().min(1),
  title: z.string().optional(),
  /** Free-form as shown on LinkedIn (e.g. "Jan 2021", "2019"). Not normalised. */
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  is_current: z.boolean().optional(),
  location: z.string().optional(),
});
export type LinkedInExperience = z.infer<typeof LinkedInExperienceSchema>;

export const LinkedInEducationSchema = z.object({
  school: z.string().min(1),
  degree: z.string().optional(),
  field: z.string().optional(),
  start_year: z.string().optional(),
  end_year: z.string().optional(),
});
export type LinkedInEducation = z.infer<typeof LinkedInEducationSchema>;

export const LinkedInRichProfileSchema = z.object({
  first_name: z.string().optional(),
  last_name: z.string().optional(),
  headline: z.string().optional(),
  about: z.string().optional(),
  location: z.string().optional(),
  /** Convenience: the current role, also present as is_current in experiences. */
  current_company: z.string().optional(),
  current_title: z.string().optional(),
  experiences: z.array(LinkedInExperienceSchema).default([]),
  education: z.array(LinkedInEducationSchema).default([]),
  skills: z.array(z.string()).default([]),
  emails: z.array(z.string()).default([]),
  phones: z.array(z.string()).default([]),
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
