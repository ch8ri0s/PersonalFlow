// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact tools — descriptors only. Handlers live in
 * `src/mcp/plugins/contacts/tools/*` and are bound in `src/mcp/toolHandlers.ts`.
 */

import * as z from 'zod/v4';
import { defineEntry } from '../types';

export const INTERACTION_TYPES = [
  'email',
  'meeting',
  'call',
  'message',
] as const;
export const INTERACTION_SOURCES = ['agent', 'gmail', 'calendar'] as const;

export const findContactsEntry = defineEntry({
  name: 'find-contacts',
  title: 'Find Contacts',
  description:
    'Search PersonalFLOW contacts by name, email, company, tag, or free text.',
  inputSchema: {
    query: z
      .string()
      .describe(
        'Free text search — searches name, email, company, tags, notes'
      ),
    tag: z.string().optional().describe('Filter by tag'),
    company: z.string().optional().describe('Filter by company name'),
    limit: z.number().optional().describe('Max results (default: 20)'),
  },
  class: 'read',
  profiles: ['full', 'slim'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const getContactEntry = defineEntry({
  name: 'get-contact',
  title: 'Get Contact',
  description:
    'Get a full contact profile from PersonalFLOW — all fields, relationships, and markdown notes.',
  inputSchema: {
    id: z.string().describe('Contact entity ID'),
  },
  class: 'read',
  profiles: ['full', 'slim'],
  annotations: { readOnlyHint: true, openWorldHint: false },
});

export const addContactEntry = defineEntry({
  name: 'add-contact',
  title: 'Add Contact',
  description:
    'Create a new contact in PersonalFLOW with optional company, tags, and notes. Handles duplicate checking and company creation in one call.',
  inputSchema: {
    first_name: z.string().describe('First name of the contact'),
    last_name: z.string().optional().describe('Last name of the contact'),
    emails: z.array(z.string()).optional().describe('Email addresses'),
    phones: z.array(z.string()).optional().describe('Phone numbers'),
    company: z
      .string()
      .optional()
      .describe(
        'Company name — auto-creates company entity and works_at relation if needed'
      ),
    job_title: z.string().optional().describe('Job title'),
    tags: z.array(z.string()).optional().describe('Tags to apply'),
    note: z
      .string()
      .optional()
      .describe('Initial note content (written to markdown file)'),
    how_we_met: z
      .string()
      .optional()
      .describe('Context of how you met — appended to the note file'),
    linkedin_url: z.string().optional().describe('LinkedIn profile URL'),
    duplicate_handling: z
      .enum(['check', 'create_anyway'])
      .optional()
      .describe(
        'How to handle duplicates. "check" (default) returns matches without creating, "create_anyway" creates regardless'
      ),
  },
  class: 'write',
  profiles: ['full'],
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
});

export const updateContactEntry = defineEntry({
  name: 'update-contact',
  title: 'Update Contact',
  description: 'Update one or more fields on an existing PersonalFLOW contact.',
  inputSchema: {
    id: z.string().describe('Contact entity ID to update'),
    first_name: z.string().optional().describe('Updated first name'),
    last_name: z.string().optional().describe('Updated last name'),
    emails: z.array(z.string()).optional().describe('Replace all emails'),
    phones: z.array(z.string()).optional().describe('Replace all phones'),
    company: z
      .string()
      .optional()
      .describe(
        'Change company — finds or creates the Company and rotates works_at (same path as the app)'
      ),
    job_title: z.string().optional().describe('Updated job title'),
    tags: z
      .array(z.string())
      .optional()
      .describe(
        'Replace all tags — dual-writes properties.tags and tagged_with relations'
      ),
    linkedin_url: z.string().optional().describe('Updated LinkedIn URL'),
  },
  class: 'write',
  profiles: ['full'],
  // Replaces emails, phones and tags wholesale: values can be lost.
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    openWorldHint: false,
  },
});

export const addNoteEntry = defineEntry({
  name: 'add-note',
  title: 'Add Note',
  description:
    'Add a markdown note to a PersonalFLOW contact. Creates a Note entity with a .md file on disk.',
  inputSchema: {
    contact_id: z.string().describe('Contact entity ID'),
    content: z.string().describe('Markdown note content to add'),
    heading: z
      .string()
      .optional()
      .describe('Note title/heading (defaults to ISO date)'),
  },
  class: 'write',
  profiles: ['full', 'slim'],
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
});

export const recordInteractionEntry = defineEntry({
  name: 'record-interaction',
  title: 'Record Interaction',
  description:
    "Record an email, meeting, call or message with a contact so PersonalFLOW's 'last contacted' stays current. Idempotent per source_ref; stores no message content.",
  inputSchema: {
    contact_id: z.string().describe('Contact entity ID (from find-contacts)'),
    occurred_at: z
      .string()
      .describe('ISO-8601 instant the interaction happened (message date)'),
    source_ref: z
      .string()
      .min(1)
      .describe(
        'Stable id of the underlying message or event (e.g. the Gmail message id). Recording the same ref twice is a no-op.'
      ),
    interaction_type: z
      .enum(INTERACTION_TYPES)
      .optional()
      .describe('Kind of interaction (default: email)'),
    source: z
      .enum(INTERACTION_SOURCES)
      .optional()
      .describe(
        "Provenance channel (default: agent). Use 'gmail' with the Gmail message id so the in-app Gmail scan and you never double-count the same email."
      ),
  },
  class: 'write',
  profiles: ['full'],
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
});

export const proposeContactEntry = defineEntry({
  name: 'propose-contact',
  title: 'Propose Contact',
  description:
    "Queue a person you discovered (e.g. an email correspondent) as a suggestion the user reviews in PersonalFLOW's Suggestions view. Applies the app's noise filter and dedup; never creates the contact directly.",
  inputSchema: {
    email: z.string().email().describe("The person's email address"),
    name: z
      .string()
      .optional()
      .describe('Display name as it appeared (e.g. the From header)'),
    company_name: z
      .string()
      .optional()
      .describe('Company, only if you actually know it (never guess)'),
    first_seen_at: z
      .string()
      .optional()
      .describe('ISO-8601 date of the earliest message seen (default: now)'),
    last_seen_at: z
      .string()
      .optional()
      .describe('ISO-8601 date of the latest message seen (default: now)'),
    received_count: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Emails received FROM this address in the window you looked at'
      ),
    sent_count: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe('Emails the user sent TO this address in the same window'),
  },
  class: 'propose-only',
  profiles: ['full', 'slim'],
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    openWorldHint: false,
  },
});

/** Contact tools, in catalog order. */
export const CONTACT_ENTRIES = [
  findContactsEntry,
  getContactEntry,
  addContactEntry,
  updateContactEntry,
  addNoteEntry,
  recordInteractionEntry,
  proposeContactEntry,
] as const;
