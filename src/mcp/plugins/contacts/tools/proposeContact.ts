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
 *
 * Story 77.3: `propose-batch` (`proposeBatch.ts`) runs each of its items
 * through this file's per-item path, `proposeOne`, so the two tools cannot
 * drift. The pending / dismissed scans and the blocklist read run once per
 * call (`prefetchProposalState`), not once per person.
 *
 * Story 77.4: `add-contact` queues its proposal through this file too
 * (`findPendingContactProposal`, `createContactProposal`), so the
 * suggestion repository stays reached from one tool file.
 */

import type * as z from 'zod/v4';
import { PROPOSE_CONTACT } from '../../../catalog/entries';
import type {
  AgentHandlerServices,
  AgentToolCaller,
  AgentToolHandler,
} from '../../../catalog/handlerTypes';
import {
  proposed,
  refused,
  writeResultResponse,
  type WriteItemResult,
} from '../../../catalog/writeResults';
import { errorResponse, mapEntityToContact } from '../../../utils';
import {
  AGENT_PENDING_CAP,
  AGENT_PROPOSAL_CONFIDENCE,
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
  ContactProposalOutcome,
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

/**
 * Story 77.3: one person, as `propose-contact` takes it and as each
 * `propose-batch` item is validated (`origin` belongs to the whole call).
 */
export const PROPOSE_ITEM_SCHEMA = PROPOSE_CONTACT.input.omit({ origin: true });

export type ProposeItemArgs = z.infer<typeof PROPOSE_ITEM_SCHEMA>;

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

/** The address as every dedup set keys it. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Map tool args onto the scan-agnostic DiscoveredContact the pipeline takes. */
export function toDiscoveredContact(args: ProposeItemArgs): DiscoveredContact {
  const now = new Date().toISOString();
  const received = args.received_count ?? 0;
  const sent = args.sent_count ?? 0;
  const counted = received + sent;
  const email = normalizeEmail(args.email);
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
export async function findExistingContact(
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
 * Contact suggestions with `status`, or none on a repository error (the
 * pipeline's own dedup guard degrades the same way).
 */
async function scanContactSuggestions(
  services: AgentHandlerServices,
  options: {
    status: 'pending' | 'dismissed';
    sourceContext?: string;
    limit: number;
  }
): Promise<Array<{ id: string; payload?: any }>> {
  try {
    return await services.aiSuggestionRepository.findWithOptions({
      status: options.status,
      suggestionType: 'contact',
      sourceContext: options.sourceContext,
      orderBy: 'created_at',
      orderDirection: 'DESC',
      limit: options.limit,
    });
  } catch {
    return [];
  }
}

function payloadEmail(suggestion: { payload?: any }): string {
  return String(suggestion.payload?.email || '').toLowerCase();
}

/**
 * Story 77.3: what one call reads once, however many people it proposes.
 *
 * - `pending`: address → id of its newest pending contact suggestion, from
 *   every source on purpose. The pipeline's own pending dedup is
 *   source-scoped, so a card the in-app Gmail scan (`gmail_scan`) already
 *   queued would not stop an agent proposal — the user would get two cards
 *   for the same person while both paths are live.
 * - `dismissed`: addresses of dismissed contact suggestions (all sources)
 *   and of the `dismissed_email_blocklist` (FR-25), which outlives an
 *   archived dismissed row.
 *
 * - `since`: when the reads started. Right before each write, rows created
 *   since then are re-checked for the address ({@link findPendingSince}), so
 *   a card another call, host or the Gmail scan queued meanwhile still
 *   stops a second one.
 *
 * Each read degrades to empty on error, matching the pipeline's guard.
 */
export interface ProposalPrefetch {
  pending: Map<string, string>;
  dismissed: Set<string>;
  since: string;
}

export async function prefetchProposalState(
  services: AgentHandlerServices,
  emails: string[]
): Promise<ProposalPrefetch> {
  const since = new Date().toISOString();
  const [pendingRows, dismissedRows, blocked] = await Promise.all([
    scanContactSuggestions(services, {
      status: 'pending',
      limit: DEDUP_SCAN_LIMIT,
    }),
    scanContactSuggestions(services, {
      status: 'dismissed',
      limit: DEDUP_SCAN_LIMIT,
    }),
    services.suggestionBlocklist
      .findBlockedEmails(emails)
      .catch(() => new Set<string>()),
  ]);
  const pending = new Map<string, string>();
  // Newest first: the first row per address is the one an answer names.
  for (const row of pendingRows) {
    const email = payloadEmail(row);
    if (email && !pending.has(email)) pending.set(email, row.id);
  }
  const dismissed = new Set<string>(blocked);
  for (const row of dismissedRows) {
    const email = payloadEmail(row);
    if (email) dismissed.add(email);
  }
  return { pending, dismissed, since };
}

/**
 * Id of a pending or deferred contact suggestion for `email` created since
 * the call's reads (any source; no `since`: any age), or null; null on a
 * repository error.
 */
async function findPendingSince(
  services: AgentHandlerServices,
  email: string,
  since?: string
): Promise<string | null> {
  try {
    const rows = await services.aiSuggestionRepository.findWithOptions({
      status: ['pending', 'deferred'],
      suggestionType: 'contact',
      payloadEmail: email,
      ...(since ? { createdSince: since } : {}),
      limit: NEWEST_LOOKUP_LIMIT,
    });
    return (
      rows.find((row: { payload?: any }) => payloadEmail(row) === email)?.id ??
      null
    );
  } catch {
    return null;
  }
}

/**
 * Story 77.4: id of a pending or deferred contact suggestion for `email`
 * (any source, any age), or null; null on a repository error, as the other
 * pending reads degrade.
 */
export async function findPendingContactProposal(
  services: AgentHandlerServices,
  email: string
): Promise<string | null> {
  return findPendingSince(services, normalizeEmail(email));
}

/**
 * Story 77.4: the first of `emails` (normalised) the user dismissed before —
 * a dismissed contact suggestion from any source, or the
 * `dismissed_email_blocklist` (FR-25) — or null. Each read degrades to "not
 * dismissed" on error, as the propose tools' reads do.
 */
export async function findDismissedEmail(
  services: AgentHandlerServices,
  emails: string[]
): Promise<string | null> {
  if (emails.length === 0) return null;
  const blocked = await services.suggestionBlocklist
    .findBlockedEmails(emails)
    .catch(() => new Set<string>());
  for (const email of emails) {
    if (blocked.has(email)) return email;
    try {
      const rows = await services.aiSuggestionRepository.findWithOptions({
        status: 'dismissed',
        suggestionType: 'contact',
        payloadEmail: email,
        limit: 1,
      });
      if (rows.length > 0) return email;
    } catch {
      // Not dismissed, as far as this read can tell.
    }
  }
  return null;
}

/** Story 77.4: what queuing one `add-contact` proposal did. */
export type ContactProposalWrite =
  | { status: 'created'; suggestion_id: string }
  | { status: 'pending_cap' };

/**
 * Story 77.4: queue one contact suggestion with `payload` as given (the
 * caller has run every check). A dispatcher-routed call is stamped with its
 * provenance and created through the per-session pending cap; the headless
 * path keeps the legacy `mcp-agent` source and no cap. Stored with the fixed
 * agent confidence. A repository error throws.
 */
export async function createContactProposal(
  services: AgentHandlerServices,
  payload: Record<string, unknown>,
  source: ProposalSource
): Promise<ContactProposalWrite> {
  const repository = services.aiSuggestionRepository;
  const input = {
    suggestionType: 'contact' as const,
    payload: source.agent
      ? { ...payload, provenance: source.agent.provenance }
      : payload,
    confidence: AGENT_PROPOSAL_CONFIDENCE,
    sourceContext: source.sourceContext,
  };
  if (!source.agent) {
    return { status: 'created', suggestion_id: (await repository.create(input)).id };
  }
  const row = await repository.createWithinPendingCap(input, {
    sourceContext: source.sourceContext,
    sessionId: source.agent.provenance.session_id,
    limit: AGENT_PENDING_CAP,
  });
  return row
    ? { status: 'created', suggestion_id: row.id }
    : { status: 'pending_cap' };
}

/** The old `status` values, kept in `legacy_status` for one release (77.1). */
type LegacyStatus =
  | 'proposed'
  | 'already_contact'
  | 'already_pending_or_dismissed'
  | 'filtered_as_noise';

/** One item's answer, before a tool shapes it (77.1 fields included). */
export type ItemBody = WriteItemResult & {
  email?: string;
  suggestion_id?: string;
  contact?: Record<string, any>;
  possible_duplicate_of?: string;
  legacy_status?: LegacyStatus;
  message?: string;
};

/**
 * One item's outcome: an item result, or a failure with no write-result
 * code: nothing was written, or (`queued`) the row was written but its id
 * could not be read back.
 */
export type ItemOutcome = { body: ItemBody } | { error: string; queued?: true };

/**
 * The pipeline's dismissed answer, word for word. Story 72.5 (D3): also the
 * answer for an address whose owner is private, the same response an address
 * the user dismissed before gets.
 */
function dismissedBody(email: string): ItemBody {
  return refused('dismissed', {
    legacy_status: 'already_pending_or_dismissed' satisfies LegacyStatus,
    email,
    message:
      'A suggestion for this address is already pending, or the user dismissed one before. Not re-proposed.',
  });
}

const WRITE_FAILED =
  'The suggestion could not be created — nothing was written. Report this rather than treating the person as a bulk sender.';

/** The fate of a one-contact run, from its outcomes or (stubs) its counters. */
function singleOutcome(
  data: NonNullable<SuggestionCreationResult['data']>
): ContactProposalOutcome {
  const reported = data.outcomes?.[0];
  if (reported) return reported;
  if (data.suggestions_created > 0) {
    return {
      status: 'created',
      suggestion_id: data.suggestion_ids?.[0] ?? null,
    };
  }
  if ((data.pending_cap_refused ?? 0) > 0) return { status: 'pending_cap' };
  if (data.duplicates_skipped > 0) return { status: 'duplicate' };
  if (data.noise_filtered > 0) return { status: 'noise' };
  return { status: 'failed' };
}

/** Turn one contact's pipeline outcome into the item's answer. */
async function pipelineOutcome(
  outcome: ContactProposalOutcome,
  discovered: DiscoveredContact,
  ctx: ProposeContext
): Promise<ItemOutcome> {
  const { email } = discovered;
  switch (outcome.status) {
    case 'created':
      return createdOutcome(outcome.suggestion_id, discovered, ctx);
    case 'pending_cap':
      return {
        body: refused('pending_cap', {
          email,
          message: `This session already has ${AGENT_PENDING_CAP} proposals waiting for the user. Not proposed; ask the user to review the Suggestions Inbox first.`,
        }),
      };
    // The tool has already ruled out a pending card from any source, so a
    // pipeline duplicate is an address the user dismissed before.
    case 'duplicate':
      return { body: dismissedBody(email) };
    case 'noise':
      return {
        body: refused('invalid', {
          legacy_status: 'filtered_as_noise' satisfies LegacyStatus,
          email,
          message:
            'Classified as an automated or bulk sender (noreply, newsletter, send-only). Not proposed.',
        }),
      };
    // The suggestion write itself failed. Saying "newsletter" here would tell
    // the agent to drop a real person in silence — the triage-inbox prompt
    // has it skip bulk senders without comment.
    default:
      return { error: WRITE_FAILED };
  }
}

/** A created suggestion's answer; never `proposed` without its id. */
async function createdOutcome(
  reportedId: string | null,
  discovered: DiscoveredContact,
  ctx: ProposeContext
): Promise<ItemOutcome> {
  const suggestion_id =
    reportedId ??
    (
      await scanContactSuggestions(ctx.services, {
        status: 'pending',
        sourceContext: ctx.source.sourceContext,
        limit: NEWEST_LOOKUP_LIMIT,
      })
    ).find((s) => payloadEmail(s) === discovered.email)?.id;
  if (!suggestion_id) {
    return {
      queued: true,
      error:
        'The suggestion was queued, but its id could not be read back. Do not re-propose; tell the user to check PersonalFLOW → Suggestions.',
    };
  }
  const duplicateOf = discovered.possible_duplicate_of;
  return {
    body: proposed(suggestion_id, {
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
    }),
  };
}

/** Where a call's proposals are filed, and their provenance stamp. */
export interface ProposalSource {
  sourceContext: string;
  agent?: AgentProposalStamp;
}

/**
 * Story 77.1: where the proposal is filed. A dispatcher-routed call is
 * stamped `agent:<host_id>` with its provenance; the headless path (no
 * caller) keeps the legacy `mcp-agent` source and no stamp.
 */
export function proposalSource(
  tool: string,
  origin: unknown,
  caller: AgentToolCaller | undefined
): ProposalSource {
  if (!caller) return { sourceContext: AGENT_PROPOSAL_SOURCE };
  return {
    sourceContext: agentSourceContext(caller.host_id),
    agent: {
      provenance: {
        host_id: caller.host_id,
        session_id: caller.session_id,
        tool,
        origin: normalizeAgentOrigin(origin),
        at: caller.at,
      },
    },
  };
}

/** Everything one item needs from its call. */
export interface ProposeContext {
  services: AgentHandlerServices;
  scope: AgentReadScope;
  source: ProposalSource;
  prefetch: ProposalPrefetch;
  getPipeline: () => Promise<SuggestionPipelineLike>;
  getCompanyExtractor: () => Promise<CompanyExtractorLike>;
}

/**
 * Story 77.3: the one per-item path `propose-contact` and `propose-batch`
 * share, so the two cannot drift. Checks run in 77.1's order: existing
 * contact (a hidden owner reads `dismissed`), pending from any source,
 * dismissed / blocklisted, then company inference, the 77.2 duplicate flag,
 * and the pipeline (noise filter, pending cap, write).
 */
export async function proposeOne(
  args: ProposeItemArgs,
  ctx: ProposeContext
): Promise<ItemOutcome> {
  const { services, scope, prefetch } = ctx;
  const initial = toDiscoveredContact(args);

  const existing = await findExistingContact(services, scope, initial.email);
  if (existing === 'hidden') return { body: dismissedBody(initial.email) };
  if (existing) {
    return {
      body: refused('already_contact', {
        legacy_status: 'already_contact' satisfies LegacyStatus,
        contact: existing,
        message:
          'This person is already a contact. Use record-interaction to log the exchange instead.',
      }),
    };
  }

  const alreadyPending = prefetch.pending.get(initial.email);
  if (alreadyPending)
    return alreadyPendingOutcome(initial.email, alreadyPending);
  if (prefetch.dismissed.has(initial.email)) {
    return { body: dismissedBody(initial.email) };
  }

  const withCompany = await inferCompanySafely(
    initial,
    ctx.getCompanyExtractor
  );
  const duplicateOf = await possibleDuplicateOf(services, scope, withCompany);
  const discovered: DiscoveredContact = duplicateOf
    ? { ...withCompany, possible_duplicate_of: duplicateOf }
    : withCompany;

  // Queued by someone else since the call's reads (the prefetched set
  // replaced the pipeline's own write-time scan).
  const late = await findPendingSince(services, initial.email, prefetch.since);
  if (late) return alreadyPendingOutcome(initial.email, late);

  const pipeline = await ctx.getPipeline();
  const result = await pipeline.processDiscoveredContacts(
    [discovered],
    services.aiSuggestionRepository,
    ctx.source.sourceContext,
    ctx.source.agent,
    { existing: prefetch.dismissed }
  );
  if (!result.success || !result.data) {
    return {
      error: `Error proposing contact: ${result.error || 'Unknown error'}`,
    };
  }
  return pipelineOutcome(singleOutcome(result.data), discovered, ctx);
}

function alreadyPendingOutcome(
  email: string,
  suggestion_id: string
): ItemOutcome {
  return {
    body: refused('already_pending', {
      legacy_status: 'already_pending_or_dismissed' satisfies LegacyStatus,
      email,
      suggestion_id,
      message:
        'A suggestion for this address is already pending review (it may have come from the in-app Gmail scan). Not re-proposed.',
    }),
  };
}

/** The lazy loaders of one handler, memoized. */
export function handlerLoaders(
  loaders: ProposeContactLoaders | (() => Promise<SuggestionPipelineLike>)
): Pick<ProposeContext, 'getPipeline' | 'getCompanyExtractor'> {
  const seams =
    typeof loaders === 'function' ? { loadPipeline: loaders } : loaders;
  return {
    getPipeline: memoizeLoad(seams.loadPipeline ?? loadDefaultPipeline),
    getCompanyExtractor: memoizeLoad(
      seams.loadCompanyExtractor ?? loadDefaultCompanyExtractor
    ),
  };
}

export function createProposeContactHandler(
  services: AgentHandlerServices,
  loaders: ProposeContactLoaders | (() => Promise<SuggestionPipelineLike>) = {}
): AgentToolHandler<typeof PROPOSE_CONTACT> {
  const lazy = handlerLoaders(loaders);

  return async (args, { scope, caller }) => {
    try {
      const email = normalizeEmail(args.email);
      const outcome = await proposeOne(args, {
        services,
        scope,
        source: proposalSource(PROPOSE_CONTACT.name, args.origin, caller),
        prefetch: await prefetchProposalState(services, [email]),
        ...lazy,
      });
      return 'error' in outcome
        ? errorResponse(outcome.error)
        : writeResultResponse(outcome.body);
    } catch (error: any) {
      return errorResponse(
        `Error: ${error.message || 'Failed to propose contact'}`
      );
    }
  };
}
