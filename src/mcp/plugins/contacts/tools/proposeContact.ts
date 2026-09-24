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
import { isPublicEmailProvider } from '../../../../config/publicEmailProviders';
import { KgContactEmailResolver } from '../../../../services/kg/workflows/email-metadata/KgEmailMetadataAdapters';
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
 *
 * `KgContactEmailResolver` and `isPublicEmailProvider` above are imported
 * eagerly on purpose — the first has only `import type` dependencies and the
 * second is a plain constant set, so neither reaches the logger.
 */
async function loadDefaultPipeline(): Promise<SuggestionPipelineLike> {
  const mod = await import(
    '../../../../services/kg/integrations/ContactSuggestionPipeline'
  );
  return new mod.ContactSuggestionPipeline();
}

/** `sourceContext` stamped on every agent proposal (shown on the review card). */
export const AGENT_PROPOSAL_SOURCE = 'mcp-agent';

/**
 * Dedup is a set-membership question over the whole pending queue, so it reads
 * the same wide window `ContactSuggestionPipeline.loadExistingPending` uses.
 */
const DEDUP_SCAN_LIMIT = 10000;

/**
 * Echoing the id of the suggestion we *just* created is not a set question —
 * newest-first makes it the first row, so a small window is both cheaper and
 * more reliable than a confidence-ordered scan of the whole queue.
 */
const NEWEST_LOOKUP_LIMIT = 50;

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

/**
 * Domain to attach to a company proposal, or `''` when the address is on a
 * public provider.
 *
 * The in-app scan gets this for free: `CompanyExtractionService
 * .extractCompanyFromEmail` returns null for public providers, so a Gmail
 * correspondent never carries a company domain. Deriving the domain straight
 * from the address here would skip that guard and let approval stamp a Company
 * entity with `domain: 'gmail.com'` (SuggestionWorkflowService builds the
 * Company from `{ name, domain }`), which then looks like a corporate domain
 * to every later lookup. The agent's `company_name` is still honoured — it may
 * have read it off a signature — it just travels without a bogus domain.
 */
export function corporateDomainFor(email: string): string {
  const domain = email.split('@')[1] ?? '';
  return domain && !isPublicEmailProvider(domain) ? domain : '';
}

/** Map tool args onto the scan-agnostic DiscoveredContact the pipeline takes. */
export function toDiscoveredContact(args: ProposeContactArgs): DiscoveredContact {
  const now = new Date().toISOString();
  const received = args.received_count ?? 0;
  const sent = args.sent_count ?? 0;
  const counted = received + sent;
  const email = args.email.trim().toLowerCase();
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
            domain: corporateDomainFor(email),
            confidence: 0.5,
          },
        }
      : {}),
  };
}

/**
 * Resolve the Contact that owns `email`, or null.
 *
 * Goes through the KG's canonical email-ownership path — `findByEmail(addr)` →
 * `Email` entity → reverse `has_email` → Contact — rather than reading an
 * address off the Contact's own properties. Property shape is not uniform: a
 * contact added through `add-contact` carries `properties.emails[{address}]`,
 * while one born from approving a suggestion carries a singular
 * `properties.email` string (ContactSuggestionPipeline payload → createEntity).
 * Reading only the plural shape missed every suggestion-derived contact — i.e.
 * exactly the people this tool puts into the graph — and re-proposed them on
 * every run. The `Email` entity exists in both cases.
 */
async function findExistingContact(
  services: ServiceContainer,
  email: string
): Promise<Record<string, any> | null> {
  const resolver = new KgContactEmailResolver(
    services.searchService as any,
    services.relationshipService as any
  );
  const contactId = await resolver.resolveContactIdByEmail(email);
  if (!contactId) return null;

  const entityResult = await (services.entityService as any).getEntity(
    contactId
  );
  const entity = entityResult?.success ? entityResult.data : null;
  // A contact we cannot hydrate is still a contact: report the id rather than
  // falling through and proposing someone who is already in the graph.
  return entity ? mapEntityToContact(entity) : { id: contactId };
}

/**
 * Id of the pending contact suggestion for `email`, or null.
 *
 * Omitting `sourceContext` searches every source on purpose. The pipeline's
 * own pending dedup is source-scoped, so a card the in-app Gmail scan
 * (`gmail_scan`) already queued does not stop an agent proposal
 * (`mcp-agent`) — the user would get two cards for the same person while both
 * paths are live. Degrades to "not found" on a repository error, matching the
 * pipeline's own non-fatal dedup guard.
 */
async function findPendingSuggestionId(
  services: ServiceContainer,
  email: string,
  options: { sourceContext?: string; limit: number }
): Promise<string | null> {
  try {
    const pending = await services.aiSuggestionRepository.findWithOptions({
      status: 'pending',
      suggestionType: 'contact',
      ...(options.sourceContext
        ? { sourceContext: options.sourceContext }
        : {}),
      orderBy: 'created_at',
      orderDirection: 'DESC',
      limit: options.limit,
    });
    const match = pending.find(
      (s: any) => String(s.payload?.email || '').toLowerCase() === email
    );
    return match ? match.id : null;
  } catch {
    return null;
  }
}

/** Turn the pipeline's counters into the tool's status + message. */
function pipelineOutcome(
  data: {
    suggestions_created: number;
    duplicates_skipped: number;
    noise_filtered: number;
  },
  email: string
): { status: string; email: string; message: string } {
  if (data.duplicates_skipped > 0) {
    return {
      status: 'already_pending_or_dismissed',
      email,
      message:
        'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
    };
  }
  if (data.noise_filtered > 0) {
    return {
      status: 'filtered_as_noise',
      email,
      message:
        'Classified as an automated or bulk sender (noreply, newsletter, send-only). Not proposed.',
    };
  }
  // Every counter at zero means the suggestion write itself failed (the
  // pipeline settles its writes and tallies rejections separately). Saying
  // "newsletter" here would tell the agent to drop a real person in silence —
  // the triage-inbox prompt has it skip bulk senders without comment.
  return {
    status: 'not_proposed',
    email,
    message:
      'The suggestion could not be created — nothing was written. Report this rather than treating the person as a bulk sender.',
  };
}

export function registerProposeContact(
  server: McpServer,
  services: ServiceContainer,
  gate: ToolGate,
  loadPipeline: () => Promise<SuggestionPipelineLike> = loadDefaultPipeline
): void {
  let pipelinePromise: Promise<SuggestionPipelineLike> | null = null;
  const getPipeline = (): Promise<SuggestionPipelineLike> => {
    // Memoize the resolved pipeline, but NOT a rejection: caching a rejected
    // promise turns one transient failure to evaluate the module graph into a
    // permanently dead tool for the life of the server process.
    pipelinePromise ??= loadPipeline().catch((error: unknown) => {
      pipelinePromise = null;
      throw error;
    });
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

        const alreadyPending = await findPendingSuggestionId(
          services,
          discovered.email,
          { limit: DEDUP_SCAN_LIMIT }
        );
        if (alreadyPending) {
          return textResponse({
            status: 'already_pending_or_dismissed',
            email: discovered.email,
            suggestion_id: alreadyPending,
            message:
              'A suggestion for this address is already pending review (it may have come from the in-app Gmail scan). Not re-proposed.',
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

        if (result.data.suggestions_created > 0) {
          return textResponse({
            status: 'proposed',
            suggestion_id: await findPendingSuggestionId(
              services,
              discovered.email,
              {
                sourceContext: AGENT_PROPOSAL_SOURCE,
                limit: NEWEST_LOOKUP_LIMIT,
              }
            ),
            email: discovered.email,
            message:
              'Queued for review in PersonalFLOW → Suggestions. The user decides whether it becomes a contact.',
          });
        }

        return textResponse(pipelineOutcome(result.data, discovered.email));
      } catch (error: any) {
        return errorResponse(
          `Error: ${error.message || 'Failed to propose contact'}`
        );
      }
    }
  );
}
