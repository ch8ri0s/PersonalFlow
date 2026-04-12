// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact detail and employment operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

// ===== CONTACT DETAIL OPERATION SCHEMAS (Feature: 006) =====
export const contactDetailGetSchema = z.object({
  id: uuidSchema,
  include_employment: z.boolean().optional().default(true),
  include_notes: z.boolean().optional().default(false),
  include_last_interaction: z.boolean().optional().default(true), // Story 3-4
});

// Story 3-4, Task 4: Batch fetch last interactions for contact list
export const contactBatchLastInteractionsSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(200),
});

export const contactTagsUpdateSchema = z.object({
  contact_id: uuidSchema,
  tags: z.array(z.string().min(1).max(50)),
  operation: z.enum(['set', 'add', 'remove']).default('set'),
});

export const contactTagsGetAvailableSchema = z.object({
  search: z.string().optional(),
  limit: z.number().min(1).max(100).optional().default(50),
});

// Story 1.8: Update employment relationship dates and job title
export const contactUpdateEmploymentSchema = z.object({
  contact_id: uuidSchema,
  relation_id: uuidSchema,
  job_title: z.string().max(200).optional(),
  start_date: z.string().optional(), // ISO 8601 date string
  end_date: z.string().optional(), // ISO 8601 date string
  is_current: z.boolean().optional(),
});

// Change company for a contact (closes previous employment)
export const contactChangeCompanySchema = z
  .object({
    contact_id: uuidSchema,
    company_id: z.string().min(1).optional(),
    company_name: z.string().max(200).optional(),
    job_title: z.string().max(200).optional(),
  })
  .refine((data) => data.company_id || data.company_name, {
    message: 'Either company_id or company_name is required',
  });

// ===== EMPLOYMENT OPERATION SCHEMAS =====
export const employmentGetHistorySchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetCurrentSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetPastSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetCompanyEmployeesSchema = z.object({
  company_id: uuidSchema,
  current_only: z.boolean().optional().default(false),
});

export const employmentCreateSchema = z.object({
  contact_id: uuidSchema,
  company_id: uuidSchema,
  job_title: z.string().min(1).max(255),
  start_date: z.string(), // ISO date
  end_date: z.string().optional(),
  is_current: z.boolean().default(true),
  department: z.string().max(255).optional(),
  employment_type: z
    .enum(['full-time', 'part-time', 'contract', 'internship', 'freelance'])
    .optional(),
  responsibilities: z.string().max(5000).optional(),
  achievements: z.string().max(5000).optional(),
  created_by: z.string().optional(),
  updated_by: z.string().optional(),
});

export const employmentUpdateSchema = z.object({
  id: uuidSchema,
  data: z.object({
    job_title: z.string().min(1).max(255).optional(),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    is_current: z.boolean().optional(),
    department: z.string().max(255).optional(),
    employment_type: z
      .enum(['full-time', 'part-time', 'contract', 'internship', 'freelance'])
      .optional(),
    responsibilities: z.string().max(5000).optional(),
    achievements: z.string().max(5000).optional(),
    updated_by: z.string().optional(),
  }),
  user_id: z.string().optional(),
});

export const employmentEndSchema = z.object({
  id: uuidSchema,
  end_date: z.string(), // ISO date
});

export const employmentSetAsCurrentSchema = z.object({
  id: uuidSchema,
});

export const employmentDeleteSchema = z.object({
  id: uuidSchema,
});

export const employmentGetStatsSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentSearchByJobTitleSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().max(100).optional().default(50),
});

export const contactDetailSchemas = {
  get: contactDetailGetSchema,
  updateTags: contactTagsUpdateSchema,
  getAvailableTags: contactTagsGetAvailableSchema,
  updateEmployment: contactUpdateEmploymentSchema,
  batchLastInteractions: contactBatchLastInteractionsSchema, // Story 3-4, Task 4
  changeCompany: contactChangeCompanySchema,
};

export const employmentSchemas = {
  getHistory: employmentGetHistorySchema,
  getCurrent: employmentGetCurrentSchema,
  getPast: employmentGetPastSchema,
  getCompanyEmployees: employmentGetCompanyEmployeesSchema,
  create: employmentCreateSchema,
  update: employmentUpdateSchema,
  end: employmentEndSchema,
  setAsCurrent: employmentSetAsCurrentSchema,
  delete: employmentDeleteSchema,
  getStats: employmentGetStatsSchema,
  searchByJobTitle: employmentSearchByJobTitleSchema,
};
