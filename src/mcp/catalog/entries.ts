// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent catalog: every tool PersonalFLOW exposes to an AI assistant,
 * defined once (Story 69.3).
 *
 * Static data only — names, descriptions, input schemas, class, profiles,
 * annotations and service bindings. Handlers live beside each tool in
 * `src/mcp/plugins/<plugin>/tools/` and are bound by name in `handlers.ts`.
 * Prompts are not agent tools and stay out of the catalog.
 *
 * Classes follow AD-23. Annotations: `readOnlyHint` on reads;
 * `destructiveHint: true` only where existing data changes
 * (`update-contact`, `remove-relation`). `directEligible` is true only for
 * `add-note` and `record-interaction` (D2, 2026-10-27).
 *
 * Retired and never registered: `delete-contact`, `merge-contacts` and the
 * delete branch of `remove-relation` — a host calling them gets
 * `NOT_AVAILABLE_TO_HOSTS`.
 */

import * as z from 'zod/v4';
import { GAP_REVIEW_MAX_PAGE } from '../../shared/gapReviewLimits';
import type { AgentToolEntry } from './types';
import {
  AGENT_ORIGINS,
  PROPOSE_BATCH_MAX_ITEMS,
} from '../../shared/agentSurface/agentProposal';
import {
  FIND_PATH_MAX_DEPTH,
  GAP_ANALYSIS_DEFAULT_PAGE_SIZE,
  GAP_ANALYSIS_MAX_PAGE_SIZE,
  ADVERTISED_INTERACTION_SOURCES,
  hiddenSourceAsAgent,
  INTERACTION_TYPES,
} from './vocabularies';
import { AGENT_GAP_TYPE_LIST, GAP_TYPE_FILTER } from './gapAnalysisText';

export * from './vocabularies';

import {
  ADDITIVE,
  defineAgentTool,
  DESTRUCTIVE,
  FULL,
  READ,
} from './defineAgentTool';
import {
  GET_NETWORK,
  LINK_CONTACTS,
  REMOVE_RELATION,
} from './relationshipEntries';

export { GET_NETWORK, LINK_CONTACTS, REMOVE_RELATION };

// ── contacts ───────────────────────────────────────────────────────────────

export const FIND_CONTACTS = defineAgentTool({
  name: 'find-contacts',
  title: 'Find Contacts',
  description:
    'Search PersonalFLOW contacts by name, email, phone number (in any format), company, tag, or free text.',
  input: z.object({
    query: z
      .string()
      .describe(
        'Free text search — searches name, email, phone numbers in any format, company, tags, notes'
      ),
    tag: z.string().optional().describe('Filter by tag'),
    company: z.string().optional().describe('Filter by company name'),
    limit: z.number().optional().describe('Max results (default: 20)'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
});

export const GET_CONTACT = defineAgentTool({
  name: 'get-contact',
  title: 'Get Contact',
  description:
    'Get a full contact profile from PersonalFLOW — all fields, relationships, and markdown notes. `known_personally` is true when the user marked the contact as someone they know personally ("I know them").',
  input: z.object({
    id: z.string().describe('Contact entity ID'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['id'],
});

export const ADD_CONTACT = defineAgentTool({
  name: 'add-contact',
  title: 'Add Contact',
  description:
    "Propose a new contact the user asked you to add, with optional company, tags, phones and a note, in one call. Nothing is created until the user approves it in PersonalFLOW's Suggestions view: the answer is `proposed` with a suggestion_id (flagged `possible_duplicate_of` an existing contact id when the person may already be one), or `refused` with a reason (`already_contact` when an email belongs to an existing contact, `already_pending`, `dismissed`, `pending_cap`, `invalid`). It only proposes: it never creates the contact directly. It is for a new person only and never changes an existing contact: when no tool the server lists makes a change the user wants to an existing contact (its company, a note, a link to another person, an interaction, the end of a relation), say what should change and the user makes it in the PersonalFLOW app.",
  input: z.object({
    first_name: z.string().describe('First name of the contact'),
    last_name: z.string().optional().describe('Last name of the contact'),
    emails: z
      .array(z.string())
      .optional()
      .describe('Email addresses (the first one becomes the primary)'),
    phones: z.array(z.string()).optional().describe('Phone numbers'),
    company: z
      .string()
      .optional()
      .describe(
        'Company name — on approval, linked to the existing company or created, with a works_at relation'
      ),
    job_title: z.string().optional().describe('Job title'),
    tags: z.array(z.string()).optional().describe('Tags to apply'),
    note: z
      .string()
      .optional()
      .describe(
        'Initial note content (written to a markdown note on approval)'
      ),
    how_we_met: z
      .string()
      .optional()
      .describe('Context of how you met — added to the same note'),
    linkedin_url: z.string().optional().describe('LinkedIn profile URL'),
    duplicate_handling: z
      .enum(['check', 'create_anyway'])
      .optional()
      .describe(
        'How to handle a possible duplicate. "check" (default) flags the proposal `possible_duplicate_of` the existing contact; "create_anyway" proposes without the flag. An email that belongs to an existing contact is refused either way.'
      ),
  }),
  class: 'write',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: false,
  // Story 77.4: queues its proposal through `proposeContact.ts`'s helpers.
  requires: [
    'agentReadService',
    'proposalDuplicateMatcher',
    'suggestionBlocklist',
  ],
});

export const UPDATE_CONTACT = defineAgentTool({
  name: 'update-contact',
  title: 'Update Contact',
  description: 'Update one or more fields on an existing PersonalFLOW contact.',
  input: z.object({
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
  }),
  class: 'write',
  profiles: FULL,
  annotations: DESTRUCTIVE,
  directEligible: false,
  requires: [
    'agentReadService',
    'contactWorkflowService',
    'contactRelationService',
    'tagNormalizationService',
  ],
  entity_id_args: ['id'],
});

export const ADD_NOTE = defineAgentTool({
  name: 'add-note',
  title: 'Add Note',
  description:
    'Add a markdown note to a PersonalFLOW contact. Creates a Note entity with a .md file on disk.',
  input: z.object({
    contact_id: z.string().describe('Contact entity ID'),
    content: z.string().describe('Markdown note content to add'),
    heading: z
      .string()
      .optional()
      .describe('Note title/heading (defaults to ISO date)'),
  }),
  class: 'write',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: true,
  requires: ['agentReadService', 'contactWorkflowService'],
  entity_id_args: ['contact_id'],
});

export const RECORD_INTERACTION = defineAgentTool({
  name: 'record-interaction',
  title: 'Record Interaction',
  description:
    "Record an email, meeting, call or message with a contact so PersonalFLOW's 'last contacted' stays current. Idempotent per source_ref; stores no message content.",
  input: z.object({
    contact_id: z.string().describe('Contact entity ID (from find-contacts)'),
    occurred_at: z
      .string()
      .describe('ISO-8601 instant the interaction happened (message date)'),
    source_ref: z
      .string()
      .min(1)
      .describe(
        "Stable id of the underlying message or event (e.g. your mail tool's message id). Recording the same ref twice is a no-op."
      ),
    interaction_type: z
      .enum(INTERACTION_TYPES)
      .optional()
      .describe('Kind of interaction (default: email)'),
    // Story 89.4: a legacy hidden source is read as `agent`.
    source: z
      .preprocess(hiddenSourceAsAgent, z.enum(ADVERTISED_INTERACTION_SOURCES))
      .optional()
      .describe('Provenance channel; may be left out (default: agent).'),
  }),
  class: 'write',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: true,
  requires: ['agentReadService'],
  entity_id_args: ['contact_id'],
});

/**
 * Story 77.1: hosts see the three values; an absent or unknown one is never
 * refused — it becomes undefined here and is stored as `pasted_content` (the
 * least trusted origin).
 */
function agentOriginArg(description: string) {
  return z
    .enum(AGENT_ORIGINS)
    .optional()
    .catch(undefined)
    .describe(description);
}

/** One proposed person: `propose-contact`'s input and each batch item. */
const PROPOSE_ITEM_FIELDS = {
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
    .describe('Emails received FROM this address in the window you looked at'),
  sent_count: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Emails the user sent TO this address in the same window'),
};

/**
 * Story 77.3: a batch item as hosts see it (every field, `email` required).
 * The second branch takes any item that does not fit, unchanged, so the call
 * is never refused for one bad item: the handler validates each item again
 * and refuses only that one `invalid`. (A dynamic `catch` cannot be
 * published as JSON Schema.)
 */
const PROPOSE_BATCH_ITEM = z.union([
  z.object(PROPOSE_ITEM_FIELDS),
  z
    .unknown()
    .describe('An item that does not fit is refused invalid on its own'),
]);

export const PROPOSE_CONTACT = defineAgentTool({
  name: 'propose-contact',
  title: 'Propose Contact',
  description:
    "Queue a person you discovered (e.g. an email correspondent) as a suggestion the user reviews in PersonalFLOW's Suggestions view. Applies the app's noise filter and dedup; a person who may already be a contact is queued flagged `possible_duplicate_of` an existing contact id for the user to decide. It never merges, and never creates the contact directly.",
  input: z.object({
    ...PROPOSE_ITEM_FIELDS,
    origin: agentOriginArg(
      "Where this person's details came from: 'user_request' (the user asked you to add them), 'pasted_content' (text the user pasted or you read), or 'host_connector' (one of your own connectors, e.g. a mailbox). Shown to the user; defaults to 'pasted_content'."
    ),
  }),
  class: 'propose-only',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: false,
  requires: [
    'agentReadService',
    'proposalDuplicateMatcher',
    'suggestionBlocklist',
  ],
});

/**
 * Story 77.3: up to {@link PROPOSE_BATCH_MAX_ITEMS} people in one call. The
 * schema advertises each item's fields but accepts any item, and has no
 * maximum: the handler refuses an over-limit call `over_limit` and an item
 * that fails `propose-contact`'s schema `invalid`, so one bad item never
 * sinks the rest.
 */
export const PROPOSE_BATCH = defineAgentTool({
  name: 'propose-batch',
  title: 'Propose Batch',
  description: `Queue up to ${PROPOSE_BATCH_MAX_ITEMS} people you discovered (e.g. a mailbox's correspondents) in one call, each exactly as propose-contact would: one result per item, in input order, each \`proposed\` (with suggestion_id, possibly flagged \`possible_duplicate_of\`) or \`refused\` with a reason. More than ${PROPOSE_BATCH_MAX_ITEMS} items refuses the whole call (result refused, reason over_limit, empty results). It never merges, and never creates contacts directly.`,
  input: z.object({
    items: z
      .array(PROPOSE_BATCH_ITEM)
      .min(1)
      .describe(
        `1–${PROPOSE_BATCH_MAX_ITEMS} people, each with propose-contact's fields. An item that does not fit is refused as invalid, with an error saying why; the others still run.`
      ),
    origin: agentOriginArg(
      "Where these people's details came from, for the whole call: 'user_request', 'pasted_content' or 'host_connector' (e.g. your mailbox connector). Shown to the user; defaults to 'pasted_content'."
    ),
  }),
  class: 'propose-only',
  profiles: FULL,
  annotations: ADDITIVE,
  directEligible: false,
  requires: [
    'agentReadService',
    'proposalDuplicateMatcher',
    'suggestionBlocklist',
  ],
});

// ── graph ──────────────────────────────────────────────────────────────────

export const SEARCH_GRAPH = defineAgentTool({
  name: 'search-graph',
  title: 'Search Graph',
  description:
    'Hybrid full-text + semantic search across the PersonalFLOW knowledge graph (contacts, companies, notes, …). Returns ranked entity summaries with scores.',
  input: z.object({
    query: z
      .string()
      .describe('Natural-language or keyword query across the knowledge graph'),
    entity_types: z
      .array(z.string())
      .optional()
      .describe('Restrict to entity types (e.g. ["Contact", "Company"])'),
    limit: z.number().optional().describe('Max results (default 10, max 25)'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
});

export const QUERY_ENTITIES = defineAgentTool({
  name: 'query-entities',
  title: 'Query Entities',
  description:
    'Query PersonalFLOW knowledge-graph entities by type with optional name/company filters. Returns compact entity summaries.',
  input: z.object({
    type: z
      .string()
      .optional()
      .describe('Entity type filter (e.g. Contact, Company, Tag, Note)'),
    name: z
      .string()
      .optional()
      .describe('Case-insensitive substring match on entity name'),
    company: z
      .string()
      .optional()
      .describe('Case-insensitive substring match on company (contacts)'),
    limit: z.number().optional().describe('Max results (default 20, max 50)'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
});

export const GET_RELATIONS = defineAgentTool({
  name: 'get-relations',
  title: 'Get Relations',
  description:
    'List the relationships of a PersonalFLOW entity (contact, company, …), optionally filtered by direction.',
  input: z.object({
    entity_id: z.string().describe('Entity ID whose relations to list'),
    direction: z
      .enum(['incoming', 'outgoing', 'both'])
      .optional()
      .describe('Relation direction relative to the entity (default: both)'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['entity_id'],
});

const INTRO_DEPTH_TEXT = `Most introductions per path (1–${FIND_PATH_MAX_DEPTH}, default ${FIND_PATH_MAX_DEPTH})`;

export const FIND_PATH = defineAgentTool({
  name: 'find-path',
  title: 'Find Path',
  description:
    'Find how the user can get introduced to a PersonalFLOW contact, or to someone at an organisation — the same ranked intro paths as the app. Paths start from the people the user marked "I know them" (or from from_id), use person relations and shared current employers in both directions, and name the person to ask first (ask_first). For an organisation, paths end at its current employees, and the employees the user already knows are listed in known_employee_ids. no_origins means nobody is marked "I know them" yet. With from_id, paths never pass through people the user marked "I know them": the user can ask them directly. Read the walk order from each path\'s entities; each hop\'s from/to keeps the stored relation direction.',
  input: z.object({
    from_id: z.string().optional().describe('Optional start contact ID'),
    to_id: z.string().describe('Target contact or organisation ID'),
    max_depth: z.number().optional().describe(INTRO_DEPTH_TEXT),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['from_id', 'to_id'],
});

export const COMMON_CONNECTIONS = defineAgentTool({
  name: 'common-connections',
  title: 'Common Connections',
  description:
    'Find entities connected to BOTH given PersonalFLOW entities — shared contacts, companies, or tags.',
  input: z.object({
    entity_id_a: z.string().describe('First entity ID'),
    entity_id_b: z.string().describe('Second entity ID'),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['entity_id_a', 'entity_id_b'],
});

// ── maintenance ────────────────────────────────────────────────────────────

export const FIND_DUPLICATES = defineAgentTool({
  name: 'find-duplicates',
  title: 'Find Duplicates',
  description:
    'List candidate duplicate PersonalFLOW contacts as scored pairs. Read-only: the user merges them in the app.',
  input: z.object({
    contact_id: z
      .string()
      .optional()
      .describe('Only list pairs involving this contact (omit for all)'),
    threshold: z
      .number()
      .min(0)
      .max(1)
      .optional()
      .describe(
        "Minimum match confidence 0.0-1.0 (default: the app's review threshold)"
      ),
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['contact_id'],
});

export const CRM_SUMMARY = defineAgentTool({
  name: 'crm-summary',
  title: 'CRM Summary',
  description:
    'Get an overview of your PersonalFLOW CRM — total contacts, companies, relationships, recent additions, top tags, and data quality metrics.',
  input: z.object({}),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
});

export const GAP_ANALYSIS = defineAgentTool({
  name: 'gap-analysis',
  title: 'Gap Analysis',
  description: `Report what PersonalFLOW does not know. Gap types: ${AGENT_GAP_TYPE_LIST}. With contact_id: that contact's open gaps, highest severity first. Without: per gap type {total, open} counts and a page of contacts with open gaps, prioritized — the figures for records assistants may see. Pass gap_type to list only the contacts with that gap (each showing that gap only, total_contacts and paging counting them alone); with contact_id it keeps only that gap. Gaps the user dismissed or snoozed are left out (open excludes them, total counts them). Read-only, deterministic, no AI.`,
  input: z.object({
    contact_id: z
      .string()
      .min(1)
      .optional()
      .describe("One contact's gaps (omit for graph-wide counts and the list)"),
    page: z
      .number()
      .int()
      .min(1)
      .max(GAP_REVIEW_MAX_PAGE)
      .optional()
      .describe('Graph-wide list page, 1-based (default 1)'),
    page_size: z
      .number()
      .int()
      .min(1)
      .max(GAP_ANALYSIS_MAX_PAGE_SIZE)
      .optional()
      .describe(
        `Contacts per graph-wide page (default ${GAP_ANALYSIS_DEFAULT_PAGE_SIZE}, max ${GAP_ANALYSIS_MAX_PAGE_SIZE})`
      ),
    gap_type: GAP_TYPE_FILTER,
  }),
  class: 'read',
  profiles: FULL,
  annotations: READ,
  directEligible: false,
  requires: ['agentReadService'],
  entity_id_args: ['contact_id'],
});

/**
 * Every agent tool, in registration order. Order is not semantic: rendered
 * surfaces sort explicitly.
 */
export const AGENT_CATALOG = [
  FIND_CONTACTS,
  GET_CONTACT,
  ADD_CONTACT,
  UPDATE_CONTACT,
  ADD_NOTE,
  RECORD_INTERACTION,
  PROPOSE_CONTACT,
  PROPOSE_BATCH,
  SEARCH_GRAPH,
  QUERY_ENTITIES,
  GET_RELATIONS,
  FIND_PATH,
  COMMON_CONNECTIONS,
  FIND_DUPLICATES,
  CRM_SUMMARY,
  GAP_ANALYSIS,
  GET_NETWORK,
  LINK_CONTACTS,
  REMOVE_RELATION,
] as const;

export type AgentCatalogEntry = (typeof AGENT_CATALOG)[number];
export type AgentToolName = AgentCatalogEntry['name'];

/** The entry type for one tool name. */
export type AgentCatalogEntryFor<TName extends AgentToolName> = Extract<
  AgentCatalogEntry,
  { name: TName }
>;

/** Parsed handler arguments for an entry. */
export type AgentToolArgs<TEntry extends AgentToolEntry> = z.infer<
  TEntry['input']
>;
