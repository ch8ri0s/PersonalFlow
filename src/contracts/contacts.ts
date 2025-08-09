import { z } from 'zod';

// Event prefix and names for contacts IPC
export const CONTACT_EVENT_PREFIX = 'contact';

export const CONTACT_EVENTS = {
  create: `${CONTACT_EVENT_PREFIX}:create`,
  update: `${CONTACT_EVENT_PREFIX}:update`,
  delete: `${CONTACT_EVENT_PREFIX}:delete`,
  getById: `${CONTACT_EVENT_PREFIX}:getById`,
  getAll: `${CONTACT_EVENT_PREFIX}:getAll`,
  search: `${CONTACT_EVENT_PREFIX}:search`,
  mergeDuplicate: `${CONTACT_EVENT_PREFIX}:mergeDuplicate`,
  addTag: `${CONTACT_EVENT_PREFIX}:addTag`,
  removeTag: `${CONTACT_EVENT_PREFIX}:removeTag`,
  getTags: `${CONTACT_EVENT_PREFIX}:getTags`,
  updateTags: `${CONTACT_EVENT_PREFIX}:updateTags`,
} as const;

// Basic, provider-agnostic contact payloads for renderer → main
export const EmailEntrySchema = z.object({
  id: z.string().min(1),
  value: z.string().email().or(z.string().min(1)),
  isPrimary: z.boolean().optional(),
});

export const PhoneEntrySchema = z.object({
  id: z.string().min(1),
  value: z.string().min(1),
  isPrimary: z.boolean().optional(),
});

export const AddressEntrySchema = z.object({
  id: z.string().min(1),
  value: z.string().min(1),
  isPrimary: z.boolean().optional().default(false),
});

export const MeetingIdEntrySchema = z.object({
  id: z.string().min(1),
  platform: z.enum(['zoom', 'google-meet', 'teams', 'webex', 'other']),
  meetingId: z.string().min(1),
  isPrimary: z.boolean().optional(),
});

export const ContactCreateInputSchema = z
  .object({
    firstName: z.string().min(1),
    lastName: z.string().min(1),
    displayName: z.string().optional(),
    emails: z.array(EmailEntrySchema).optional().default([]),
    phones: z.array(PhoneEntrySchema).optional().default([]),
    addresses: z.array(AddressEntrySchema).optional().default([]),
    meetingIds: z.array(MeetingIdEntrySchema).optional().default([]),
    company: z.string().optional(),
    jobTitle: z.string().optional(),
    linkedinUrl: z.string().url().optional(),
    notes: z.string().optional(),
    tags: z.array(z.string()).optional().default([]),
  })
  .passthrough();

export const ContactUpdateInputSchema = z.object({
  id: z.string().uuid(),
  data: ContactCreateInputSchema.partial(),
});

export const ContactIdParamSchema = z.object({ id: z.string().uuid() });

export const ContactSearchInputSchema = z.object({
  query: z.string().min(1),
  filters: z.record(z.any()).optional(),
});

// Merge duplicate contract used by renderer after backend dedup block
export const MergeDuplicateInputSchema = z.object({
  duplicateId: z.string().uuid(),
  customMerge: ContactCreateInputSchema.partial().optional(),
});

// Types
export type EmailEntry = z.infer<typeof EmailEntrySchema>;
export type PhoneEntry = z.infer<typeof PhoneEntrySchema>;
export type AddressEntry = z.infer<typeof AddressEntrySchema>;
export type MeetingIdEntry = z.infer<typeof MeetingIdEntrySchema>;

export type ContactCreateInput = z.infer<typeof ContactCreateInputSchema>;
export type ContactUpdateInput = z.infer<typeof ContactUpdateInputSchema>;
export type ContactIdParam = z.infer<typeof ContactIdParamSchema>;
export type ContactSearchInput = z.infer<typeof ContactSearchInputSchema>;
export type MergeDuplicateInput = z.infer<typeof MergeDuplicateInputSchema>;

// Helper to guard event names in consumers (no stringly-typed events)
export const ContactEvents = CONTACT_EVENTS;
