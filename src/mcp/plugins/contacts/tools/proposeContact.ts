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
 *
 * Story 77.1: through the ledger dispatcher the proposal carries the calling
 * host's provenance stamp, the fixed agent confidence and the per-session
 * pending cap; every answer is a `writeResults.ts` item result, with the old
 * `status` kept in `legacy_status` for one release.
 *
 * Story 77.2: before queuing, the person is scored against the contacts the
 * call may see; a pair at or above the review band queues the proposal
 * flagged `possible_duplicate_of` that contact's id (never its name). With no
 * `company_name` hint, a non-public email domain infers the company.
 */

import { PROPOSE_CONTACT, type AgentToolArgs } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolCaller,
  AgentToolHandler,
  AgentToolResult,
} from '../../../catalog/handlerTypes';
import {
  proposed,
  refused,
  writeResultResponse,
} from '../../../catalog/writeResults';
import { errorResponse, mapEntityToContact } from '../../../utils';
import {
  AGENT_PENDING_CAP,
  LEGACY_AGENT_SOURCE,
  agentSourceContext,
  normalizeAgentOrigin,
} from '../../../../shared/agentSurface/agentProposal';
import { isPublicEmailProvider } from '../../../../config/publicEmailProviders';
import { sanitizeEmail } from '../../../../utils/piiSanitizer';
import { NameParser } from '../../../../services/kg/integrations/NameParser';
import type { AgentReadScope } from '../../../../types/kg/agentReadScopeToken';
import type {
  AgentProposalStamp,
  ContactSuggestionPipeline,
  SuggestionCreationResult,
} from '../../../../services/kg/integrations/ContactSuggestionPipeline';
import type { DiscoveredContact } from '../../../../services/kg/integrations/scanning/types';
import type { CompanyExtractionService } from '../../../../services/kg/integrations/CompanyExtractionService';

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
 * `isPublicEmailProvider`, `sanitizeEmail` and `NameParser` above are
 * imported eagerly on purpose — none of them imports anything, so they do not
 * reach the logger.
 */
async function loadDefaultPipeline(): Promise<SuggestionPipelineLike> {
  const mod =
    await import('../../../../services/kg/integrations/ContactSuggestionPipeline');
  return new mod.ContactSuggestionPipeline();
}

/** The one extractor method this tool needs (Story 77.2). */
export type CompanyExtractorLike = Pick<
  CompanyExtractionService,
  'extractCompanyFromEmail'
>;

/** Lazy for the same reason as the pipeline: the service imports the logger. */
async function loadDefaultCompanyExtractor(): Promise<CompanyExtractorLike> {
  const mod =
    await import('../../../../services/kg/integrations/CompanyExtractionService');
  return new mod.CompanyExtractionService();
}

/** Seams a test replaces; production loads each lazily, once. */
export interface ProposeContactLoaders {
  loadPipeline?: () => Promise<SuggestionPipelineLike>;
  loadCompanyExtractor?: () => Promise<CompanyExtractorLike>;
}

/**
 * Memoize a lazy load, but NOT a rejection: caching a rejected promise turns
 * one transient failure to evaluate the module graph into a permanently dead
 * tool for the life of the server process.
 */
function memoizeLoad<T>(load: () => Promise<T>): () => Promise<T> {
  let promise: Promise<T> | null = null;
  return () => {
    promise ??= load().catch((error: unknown) => {
      promise = null;
      throw error;
    });
    return promise;
  };
}

/**
 * Story 77.2: with no `company_name` hint, a non-public domain infers the
 * company (`CompanyExtractionService.extractCompanyFromEmail`, which returns
 * null for public providers). A public domain with no hint infers nothing.
 */
export function withInferredCompany(
  discovered: DiscoveredContact,
  extractor: CompanyExtractorLike
): DiscoveredContact {
  if (discovered.company) return discovered;
  const extraction = extractor.extractCompanyFromEmail(discovered.email);
  if (!extraction) return discovered;
  return {
    ...discovered,
    company: {
      company_name: extraction.company_name,
      domain: extraction.domain,
      confidence: extraction.confidence,
    },
  };
}

/**
 * Story 77.2: the company inferred for the proposal, or none when the
 * extractor cannot load or throws (logged without the address).
 */
async function inferCompanySafely(
  discovered: DiscoveredContact,
  getExtractor: () => Promise<CompanyExtractorLike>
): Promise<DiscoveredContact> {
  try {
    return withInferredCompany(discovered, await getExtractor());
  } catch (error) {
    await logStepFailure('company inference', discovered.email, error);
    return discovered;
  }
}

/** Log a non-fatal step failure without the address (lazy logger). */
async function logStepFailure(
  step: string,
  email: string,
  error: unknown
): Promise<void> {
  try {
    const { logger } = await import('../../../../utils/logger');
    logger.warn(`propose-contact: ${step} failed; proposal still queued`, {
      email: sanitizeEmail(email),
      error: error instanceof Error ? error.message : String(error),
    });
  } catch {
    // Logging is best-effort; the proposal is queued either way.
  }
}

/**
 * Story 77.2: id of the in-scope contact this person may already be, or
 * undefined. A scoring failure never blocks the proposal: it is queued
 * unflagged and the failure is logged without the address.
 */
async function possibleDuplicateOf(
  services: AgentHandlerServices,
  scope: AgentReadScope,
  discovered: DiscoveredContact
): Promise<string | undefined> {
  try {
    const parsed = new NameParser().parse(discovered.name, discovered.email);
    const id = await services.proposalDuplicateMatcher.findPossibleDuplicate(
      scope,
      {
        email: discovered.email,
        first_name: parsed.first_name ?? undefined,
        last_name: parsed.last_name ?? undefined,
        company: discovered.company?.company_name,
        // '' for a hint on a public domain: no company recall then.
        company_domain: discovered.company?.domain || undefined,
      }
    );
    return id ?? undefined;
  } catch (error) {
    await logStepFailure('duplicate scoring', discovered.email, error);
    return undefined;
  }
}

/**
 * `sourceContext` of a headless-MCP proposal (no ledger caller). Story 77.1:
 * dispatcher-routed proposals are filed under `agent:<host_id>` instead; these
 * legacy rows read as "an assistant (before upgrade)".
 */
export const AGENT_PROPOSAL_SOURCE = LEGACY_AGENT_SOURCE;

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

type ProposeContactArgs = AgentToolArgs<typeof PROPOSE_CONTACT>;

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
export function toDiscoveredContact(
  args: ProposeContactArgs
): DiscoveredContact {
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
  services: AgentHandlerServices,
  scope: AgentReadScope,
  email: string
): Promise<Record<string, any> | 'hidden' | null> {
  const reads = services.agentReadService;
  const owner = await reads.resolveContactIdByEmail(scope, email);
  if (owner.status === 'none') return null;
  // Story 72.5 (D3): an owner the agent may not see is never revealed.
  if (owner.status === 'hidden') return 'hidden';

  const entity = await reads.getEntity(scope, owner.id);
  // A contact we cannot hydrate is still a contact: report the id rather than
  // falling through and proposing someone who is already in the graph.
  return entity ? mapEntityToContact(entity) : { id: owner.id };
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
  services: AgentHandlerServices,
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

/** The old `status` values, kept in `legacy_status` for one release (77.1). */
type LegacyStatus =
  | 'proposed'
  | 'already_contact'
  | 'already_pending_or_dismissed'
  | 'filtered_as_noise';

/**
 * The pipeline's dismissed answer, word for word. Story 72.5 (D3): also the
 * answer for an address whose owner is private, the same response an address
 * the user dismissed before gets.
 */
function dismissedResult(email: string): AgentToolResult {
  return writeResultResponse(
    refused('dismissed', {
      legacy_status: 'already_pending_or_dismissed' satisfies LegacyStatus,
      email,
      message:
        'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
    })
  );
}

/** Turn the pipeline's counters into the tool's write result. */
function pipelineOutcome(
  data: NonNullable<SuggestionCreationResult['data']>,
  email: string
): AgentToolResult {
  if ((data.pending_cap_refused ?? 0) > 0) {
    return writeResultResponse(
      refused('pending_cap', {
        email,
        message: `This session already has ${AGENT_PENDING_CAP} proposals waiting for the user. Not proposed; ask the user to review the Suggestions Inbox first.`,
      })
    );
  }
  // The tool has already ruled out a pending card from any source, so a
  // pipeline duplicate is an address the user dismissed before.
  if (data.duplicates_skipped > 0) return dismissedResult(email);
  if (data.noise_filtered > 0) {
    return writeResultResponse(
      refused('invalid', {
        legacy_status: 'filtered_as_noise' satisfies LegacyStatus,
        email,
        message:
          'Classified as an automated or bulk sender (noreply, newsletter, send-only). Not proposed.',
      })
    );
  }
  // Every counter at zero means the suggestion write itself failed (the
  // pipeline settles its writes and tallies rejections separately). Saying
  // "newsletter" here would tell the agent to drop a real person in silence —
  // the triage-inbox prompt has it skip bulk senders without comment.
  return errorResponse(
    'The suggestion could not be created — nothing was written. Report this rather than treating the person as a bulk sender.'
  );
}

/**
 * Story 77.1: where the proposal is filed. A dispatcher-routed call is
 * stamped `agent:<host_id>` with its provenance; the headless path (no
 * caller) keeps the legacy `mcp-agent` source and no stamp.
 */
function proposalSource(
  args: ProposeContactArgs,
  caller: AgentToolCaller | undefined
): { sourceContext: string; agent?: AgentProposalStamp } {
  if (!caller) return { sourceContext: AGENT_PROPOSAL_SOURCE };
  return {
    sourceContext: agentSourceContext(caller.host_id),
    agent: {
      provenance: {
        host_id: caller.host_id,
        session_id: caller.session_id,
        tool: PROPOSE_CONTACT.name,
        origin: normalizeAgentOrigin(args.origin),
        at: caller.at,
      },
    },
  };
}

export function createProposeContactHandler(
  services: AgentHandlerServices,
  loaders: ProposeContactLoaders | (() => Promise<SuggestionPipelineLike>) = {}
): AgentToolHandler<typeof PROPOSE_CONTACT> {
  const seams =
    typeof loaders === 'function' ? { loadPipeline: loaders } : loaders;
  const getPipeline = memoizeLoad(seams.loadPipeline ?? loadDefaultPipeline);
  const getCompanyExtractor = memoizeLoad(
    seams.loadCompanyExtractor ?? loadDefaultCompanyExtractor
  );

  return async (args, { scope, caller }) => {
    try {
      const initial = toDiscoveredContact(args);

      const existing = await findExistingContact(
        services,
        scope,
        initial.email
      );
      if (existing === 'hidden') return dismissedResult(initial.email);
      if (existing) {
        return writeResultResponse(
          refused('already_contact', {
            legacy_status: 'already_contact' satisfies LegacyStatus,
            contact: existing,
            message:
              'This person is already a contact. Use record-interaction to log the exchange instead.',
          })
        );
      }

      const alreadyPending = await findPendingSuggestionId(
        services,
        initial.email,
        { limit: DEDUP_SCAN_LIMIT }
      );
      if (alreadyPending) {
        return writeResultResponse(
          refused('already_pending', {
            legacy_status:
              'already_pending_or_dismissed' satisfies LegacyStatus,
            email: initial.email,
            suggestion_id: alreadyPending,
            message:
              'A suggestion for this address is already pending review (it may have come from the in-app Gmail scan). Not re-proposed.',
          })
        );
      }

      const withCompany = await inferCompanySafely(
        initial,
        getCompanyExtractor
      );
      const duplicateOf = await possibleDuplicateOf(
        services,
        scope,
        withCompany
      );
      const discovered: DiscoveredContact = duplicateOf
        ? { ...withCompany, possible_duplicate_of: duplicateOf }
        : withCompany;

      const { sourceContext, agent } = proposalSource(args, caller);
      const pipeline = await getPipeline();
      const result = await pipeline.processDiscoveredContacts(
        [discovered],
        services.aiSuggestionRepository,
        sourceContext,
        agent
      );
      if (!result.success || !result.data) {
        return errorResponse(
          `Error proposing contact: ${result.error || 'Unknown error'}`
        );
      }

      if (result.data.suggestions_created > 0) {
        const suggestion_id =
          result.data.suggestion_ids?.[0] ??
          (await findPendingSuggestionId(services, discovered.email, {
            sourceContext,
            limit: NEWEST_LOOKUP_LIMIT,
          }));
        if (!suggestion_id) {
          return errorResponse(
            'The suggestion was queued, but its id could not be read back. Do not re-propose; tell the user to check PersonalFLOW → Suggestions.'
          );
        }
        return writeResultResponse(
          proposed(suggestion_id, {
            legacy_status: 'proposed' satisfies LegacyStatus,
            email: discovered.email,
            ...(duplicateOf
              ? {
                  possible_duplicate_of: duplicateOf,
                  message:
                    'Queued for review in PersonalFLOW → Suggestions, flagged as a possible duplicate of an existing contact (possible_duplicate_of). The user decides whether it is a new contact or the same person; do not merge or re-propose.',
                }
              : {
                  message:
                    'Queued for review in PersonalFLOW → Suggestions. The user decides whether it becomes a contact.',
                }),
          })
        );
      }

      return pipelineOutcome(result.data, discovered.email);
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to propose contact'}`
      );
    }
  };
}
