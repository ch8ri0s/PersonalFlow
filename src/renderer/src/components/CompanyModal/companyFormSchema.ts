// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Form Schema
 * Story 1.5: Create Company Entity
 * Task 1.3: Add Zod validation schema for company fields
 */

import { z } from 'zod';

/**
 * Common industry options for the industry dropdown
 */
export const INDUSTRY_OPTIONS = [
  'Technology',
  'Healthcare',
  'Finance',
  'Education',
  'Manufacturing',
  'Retail',
  'Media & Entertainment',
  'Professional Services',
  'Non-profit',
  'Government',
  'Real Estate',
  'Transportation',
  'Energy',
  'Hospitality',
  'Other',
] as const;

/**
 * Zod validation schema for company form
 */
export const companyFormSchema = z.object({
  name: z
    .string()
    .min(1, 'Company name is required')
    .max(255, 'Company name too long')
    .transform((val) => val.trim()),
  domain: z.string().url('Invalid URL').optional().or(z.literal('')),
  industry: z.string().optional(),
  location: z.string().max(255).optional(),
  description: z.string().max(1000).optional(),
  notes: z.string().max(5000).optional(),
});

/**
 * Type derived from the Zod schema
 */
export type CompanyFormData = z.infer<typeof companyFormSchema>;

/**
 * Default values for the company form
 */
export const defaultCompanyFormValues: CompanyFormData = {
  name: '',
  domain: '',
  industry: '',
  location: '',
  description: '',
  notes: '',
};
