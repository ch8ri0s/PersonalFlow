// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';

export const ORG_EVENT_PREFIX = 'organization';

export const ORG_EVENTS = {
  create: `${ORG_EVENT_PREFIX}:create`,
  update: `${ORG_EVENT_PREFIX}:update`,
  delete: `${ORG_EVENT_PREFIX}:delete`,
  getById: `${ORG_EVENT_PREFIX}:getById`,
  getAll: `${ORG_EVENT_PREFIX}:getAll`,
  search: `${ORG_EVENT_PREFIX}:search`,
  linkContact: `${ORG_EVENT_PREFIX}:linkContact`,
} as const;

export const OrganizationCreateSchema = z
  .object({
    name: z.string().min(1),
    domain: z.string().optional(),
    industry: z.string().optional(),
    size: z.string().optional(),
    location: z.string().optional(),
    description: z.string().optional(),
  })
  .passthrough();
export type OrganizationCreateInput = z.infer<typeof OrganizationCreateSchema>;

export const OrganizationUpdateSchema = z.object({
  id: z.string().min(1),
  data: z.object({}).passthrough(),
});
export type OrganizationUpdateInput = z.infer<typeof OrganizationUpdateSchema>;

export const OrganizationIdSchema = z.object({ id: z.string().min(1) });
export type OrganizationIdParam = z.infer<typeof OrganizationIdSchema>;

export const OrganizationLinkContactSchema = z.object({
  contactId: z.string().min(1),
  organizationId: z.string().min(1),
  role: z.string().optional(),
  isPrimary: z.boolean().optional(),
  detectionMethod: z.string().optional(),
});
export type OrganizationLinkContactInput = z.infer<
  typeof OrganizationLinkContactSchema
>;
