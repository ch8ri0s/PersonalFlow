// SPDX-License-Identifier: EUPL-1.2
/**
 * User operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema, emailSchema } from './commonSchemas';

export const userCreateSchema = z.object({
  email: emailSchema,
  name: z.string().min(1),
  password: z.string().min(8).optional(), // Optional for OAuth users
  auth_provider: z
    .enum(['local', 'google', 'linkedin'])
    .optional()
    .default('local'),
});

export const userAuthenticateSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const userGetCurrentSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userUpdateSchema = z.object({
  data: z
    .object({
      name: z.string().min(1).max(255).optional(),
      email: z.string().email().optional(),
      avatar_url: z.string().url().or(z.literal('')).optional(),
      bio: z.string().max(5000).optional(),
      phone: z.string().max(50).optional(),
      company: z.string().max(255).optional(),
      job_title: z.string().max(255).optional(),
      location: z.string().max(500).optional(),
      linkedin_url: z.string().url().or(z.literal('')).optional(),
      website: z.string().url().or(z.literal('')).optional(),
      timezone: z.string().max(100).optional(),
    })
    .strict(),
});

export const userGetPreferencesSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userSetPreferenceSchema = z.object({
  key: z.string().min(1).max(255),
  value: z.union([z.string().max(10000), z.number(), z.boolean(), z.null()]),
});

export const userUpdatePreferencesSchema = z.object({
  user_id: uuidSchema,
  preferences: z.record(z.string(), z.any()),
});

export const userGetOnboardingSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userUpdateOnboardingSchema = z.object({
  step: z.number().int().min(0),
  completed: z.boolean(),
});

// ===== User Email Management =====
// Emails on the User entity mirror the Contact pattern: each address is
// a separate Email entity linked via `has_email`. Used for identifying
// "me" across calendar connections so colleague relationships can be
// inferred when the user and a contact share meeting attendance.

export const userAddEmailSchema = z.object({
  address: emailSchema,
  type: z.enum(['work', 'personal', 'other']).optional().default('work'),
  is_primary: z.boolean().optional().default(false),
});

export const userRemoveEmailSchema = z.object({
  email_id: uuidSchema,
});

export const userUpdateEmailSchema = z.object({
  email_id: uuidSchema,
  address: emailSchema.optional(),
  type: z.enum(['work', 'personal', 'other']).optional(),
  is_primary: z.boolean().optional(),
});

export const userGetEmailsSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userSchemas = {
  create: userCreateSchema,
  authenticate: userAuthenticateSchema,
  getCurrent: userGetCurrentSchema,
  update: userUpdateSchema,
  getPreferences: userGetPreferencesSchema,
  setPreference: userSetPreferenceSchema,
  updatePreferences: userUpdatePreferencesSchema,
  getOnboarding: userGetOnboardingSchema,
  updateOnboarding: userUpdateOnboardingSchema,
  getEmails: userGetEmailsSchema,
  addEmail: userAddEmailSchema,
  removeEmail: userRemoveEmailSchema,
  updateEmail: userUpdateEmailSchema,
};
