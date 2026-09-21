// SPDX-License-Identifier: EUPL-1.2
/**
 * propose-contact tool — Queue a person an agent discovered (typically a
 * correspondent from the user's mailbox) as a *suggestion* the user reviews in
 * PersonalFLOW, instead of creating the contact outright.
 *
 * AD-10: AI-derived graph writes need explicit user confirmation. This tool
 * runs the same ContactSuggestionPipeline the in-app Gmail scan uses, so the
 * proposal gets the product's noise filter (noreply@, newsletters), pending /
 * dismissed dedup, name parsing and scoring, and lands in the same review
 * queue. Use add-contact only when the user has already asked for the person
 * to be added.
 */

import * as z from 'zod/v4';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServiceContainer } from '../../../types';
import { checkGate } from '../../../consent';
import type { ToolGate } from '../../../consent';
import { textResponse, errorResponse, mapEntityToContact } from '../../../utils';
import type { ContactSuggestionPipeline } from '../../../../services/kg/integrations/ContactSuggestionPipeline';
import type { DiscoveredContact } from '../../../../services/kg/integrations/scanning/types';

/** The one pipeline method this tool needs; lets tests inject a stub. */
export type SuggestionPipelineLike = Pick<
  ContactSuggestionPipeline,
  'processDiscoveredContacts'
>;

/**
 * Loaded on first call rather than at registration: the pipeline's module
 * graph reaches the electron-log based logger, which must not be evaluated
 * when the tool catalog is collected outside Electron (`mcp:skill:gen`).
 */
async function loadDefaultPipeline(): Promise<SuggestionPipelineLike> {
  const mod = await import(
    '../../../../services/kg/integrations/ContactSuggestionPipeline'
  );
  return new mod.ContactSuggestionPipeline();
}

/** `sourceContext` stamped on every agent proposal (shown on the review card). */
export const AGENT_PROPOSAL_SOURCE = 'mcp-agent';

const inputSchema = {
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

type ProposeContactArgs = z.infer<z.ZodObject<typeof inputSchema>>;

/** Map tool args onto the scan-agnostic DiscoveredContact the pipeline takes. */
export function toDiscoveredContact(args: ProposeContactArgs): DiscoveredContact {
  const now = new Date().toISOString();
  const received = args.received_count ?? 0;
  const sent = args.sent_count ?? 0;
  const counted = received + sent;
  const email = args.email.trim().toLowerCase();
  const domain = email.split('@')[1] ?? '';
  return {
    email,
    name: args.name?.trim() || undefined,
    first_seen_at: args.first_seen_at || now,
    last_seen_at: args.last_seen_at || now,
    occurrence_count: counted > 0 ? counted : 1,
    from_count: received,
    to_count: sent,
    ...(args.company_name
      ? {
          company: {
            company_name: args.company_name,
            domain,
            confidence: 0.5,
          },
        }
      : {}),
  };
}

/** Exact-email match against the graph, via the same search find-contacts uses. */
async function findExistingContact(
  services: ServiceContainer,
  email: string
): Promise<Record<string, any> | null> {
  const searchResult = await (services.searchService as any).search({
    query: email,
    entity_types: ['Contact'],
    limit: 10,
  });
  if (!searchResult?.success || !Array.isArray(searchResult.data)) return null;
  for (const result of searchResult.data) {
    const contact = mapEntityToContact(result.entity || result);
    const emails: string[] = (contact.emails || []).map((e: string) =>
      String(e).toLowerCase()
    );
    if (emails.includes(email)) return contact;
  }
  return null;
}

/** Find the id of the pending agent proposal for `email`, if any. */
async function findProposalId(
  services: ServiceContainer,
  email: string
): Promise<string | null> {
  try {
    const pending = await services.aiSuggestionRepository.findWithOptions({
      status: 'pending',
      suggestionType: 'contact',
      sourceContext: AGENT_PROPOSAL_SOURCE,
      limit: 10000,
    });
    const match = pending.find(
      (s: any) => String(s.payload?.email || '').toLowerCase() === email
    );
    return match ? match.id : null;
  } catch {
    return null;
  }
}

export function registerProposeContact(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate,
  loadPipeline: () => Promise<SuggestionPipelineLike> = loadDefaultPipeline
): void {
  let pipelinePromise: Promise<SuggestionPipelineLike> | null = null;
  const getPipeline = (): Promise<SuggestionPipelineLike> => {
    pipelinePromise ??= loadPipeline();
    return pipelinePromise;
  };

  server.registerTool(
    'propose-contact',
    {
      title: 'Propose Contact',
      description:
        "Queue a person you discovered (e.g. an email correspondent) as a suggestion the user reviews in PersonalFLOW's Suggestions view. Applies the app's noise filter and dedup; never creates the contact directly.",
      inputSchema: z.object(inputSchema),
    },
    async (args) => {
      try {
        const denied = await checkGate(gate, 'write');
        if (denied) return denied;

        const discovered = toDiscoveredContact(args);

        const existing = await findExistingContact(services, discovered.email);
        if (existing) {
          return textResponse({
            status: 'already_contact',
            contact: existing,
            message:
              'This person is already a contact. Use record-interaction to log the exchange instead.',
          });
        }

        const pipeline = await getPipeline();
        const result = await pipeline.processDiscoveredContacts(
          [discovered],
          services.aiSuggestionRepository,
          AGENT_PROPOSAL_SOURCE
        );
        if (!result.success || !result.data) {
          return errorResponse(
            `Error proposing contact: ${result.error || 'Unknown error'}`
          );
        }

        const { suggestions_created, duplicates_skipped, noise_filtered } =
          result.data;
        if (suggestions_created > 0) {
          return textResponse({
            status: 'proposed',
            suggestion_id: await findProposalId(services, discovered.email),
            email: discovered.email,
            message:
              'Queued for review in PersonalFLOW → Suggestions. The user decides whether it becomes a contact.',
          });
        }
        if (duplicates_skipped > 0) {
          return textResponse({
            status: 'already_pending_or_dismissed',
            email: discovered.email,
            message:
              'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
          });
        }
        return textResponse({
          status: noise_filtered > 0 ? 'filtered_as_noise' : 'not_proposed',
          email: discovered.email,
          message:
            'Classified as an automated or bulk sender (noreply, newsletter, send-only). Not proposed.',
        });
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to propose contact'}`
        );
      }
    }
  );
}
