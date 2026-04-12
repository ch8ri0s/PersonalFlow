// SPDX-License-Identifier: EUPL-1.2
/**
 * Interaction operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

export const interactionTypeSchema = z.enum([
  'email',
  'call',
  'meeting',
  'note',
  'activity',
]);

export const interactionGetContactHistorySchema = z.object({
  contact_id: uuidSchema,
  limit: z.number().int().positive().max(100).optional(),
});

export const interactionGetCompanyHistorySchema = z.object({
  company_id: uuidSchema,
  limit: z.number().int().positive().max(100).optional(),
});

export const interactionGetRecentSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(20),
});

export const interactionFindByContactSchema = z.object({
  contact_id: uuidSchema,
  options: z
    .object({
      type: interactionTypeSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindByCompanySchema = z.object({
  company_id: uuidSchema,
  options: z
    .object({
      type: interactionTypeSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindByTypeSchema = z.object({
  type: interactionTypeSchema,
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindUpcomingSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(10),
  contact_id: uuidSchema.optional(),
  company_id: uuidSchema.optional(),
});

export const interactionFindByDateRangeSchema = z.object({
  date_from: z.string(),
  date_to: z.string(),
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      type: interactionTypeSchema.optional(),
    })
    .optional(),
});

export const interactionSearchByContentSchema = z.object({
  query: z.string().min(1),
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      type: interactionTypeSchema.optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionCreateSchema = z.object({
  type: interactionTypeSchema,
  contact_id: uuidSchema.optional(),
  company_id: uuidSchema.optional(),
  title: z.string().min(1).max(500),
  content: z.string().max(10000).optional(),
  date: z.string(), // ISO datetime
  duration_minutes: z.number().int().positive().optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
  outcome: z.string().max(1000).optional(),
  participants: z.array(uuidSchema).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  user_id: z.string().optional(),
});

export const interactionUpdateSchema = z.object({
  id: uuidSchema,
  data: z.object({
    title: z.string().min(1).max(500).optional(),
    content: z.string().max(10000).optional(),
    date: z.string().optional(),
    duration_minutes: z.number().int().positive().optional(),
    direction: z.enum(['inbound', 'outbound']).optional(),
    outcome: z.string().max(1000).optional(),
    metadata: z.record(z.string(), z.any()).optional(),
  }),
  user_id: z.string().optional(),
});

export const interactionDeleteSchema = z.object({
  id: uuidSchema,
});

export const interactionAddParticipantSchema = z.object({
  interaction_id: uuidSchema,
  participant_id: uuidSchema,
});

export const interactionRemoveParticipantSchema = z.object({
  interaction_id: uuidSchema,
  participant_id: uuidSchema,
});

export const interactionGetContactStatsSchema = z.object({
  contact_id: uuidSchema,
});

export const interactionGetCompanyStatsSchema = z.object({
  company_id: uuidSchema,
});

export const interactionSchemas = {
  getContactHistory: interactionGetContactHistorySchema,
  getCompanyHistory: interactionGetCompanyHistorySchema,
  getRecent: interactionGetRecentSchema,
  findByContact: interactionFindByContactSchema,
  findByCompany: interactionFindByCompanySchema,
  findByType: interactionFindByTypeSchema,
  findUpcoming: interactionFindUpcomingSchema,
  findByDateRange: interactionFindByDateRangeSchema,
  searchByContent: interactionSearchByContentSchema,
  create: interactionCreateSchema,
  update: interactionUpdateSchema,
  delete: interactionDeleteSchema,
  addParticipant: interactionAddParticipantSchema,
  removeParticipant: interactionRemoveParticipantSchema,
  getContactStats: interactionGetContactStatsSchema,
  getCompanyStats: interactionGetCompanyStatsSchema,
};
