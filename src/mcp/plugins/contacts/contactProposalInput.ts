// SPDX-License-Identifier: EUPL-1.2
/**
 * The pure pieces of a contact proposal an agent sends, shared by
 * `propose-contact`, `propose-batch` (Stories 77.1–77.3) and `add-contact`
 * (Story 77.4): the address and company normalisation, the
 * `DiscoveredContact` mapping, and where a call's proposals are filed with
 * which provenance stamp. Split out of `tools/proposeContact.ts` (Story 77.4)
 * to keep that file within its size budget; it reaches no service, and
 * `proposeContact.ts` re-exports every name.
 */

import type * as z from 'zod/v4';
import { PROPOSE_CONTACT } from '../../catalog/entries';
import type { AgentToolCaller } from '../../catalog/handlerTypes';
import {
  LEGACY_AGENT_SOURCE,
  agentSourceContext,
  normalizeAgentOrigin,
} from '../../../shared/agentSurface/agentProposal';
import { isPublicEmailProvider } from '../../../config/publicEmailProviders';
import type { AgentProposalStamp } from '../../../services/kg/integrations/ContactSuggestionPipeline';
import type { DiscoveredContact } from '../../../services/kg/integrations/scanning/types';
import type { CompanyExtractionService } from '../../../services/kg/integrations/CompanyExtractionService';

/** The one extractor method this tool needs (Story 77.2). */
export type CompanyExtractorLike = Pick<
  CompanyExtractionService,
  'extractCompanyFromEmail'
>;

/**
 * Memoize a lazy load, but NOT a rejection: caching a rejected promise turns
 * one transient failure to evaluate the module graph into a permanently dead
 * tool for the life of the server process.
 */
export function memoizeLoad<T>(load: () => Promise<T>): () => Promise<T> {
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
 * `sourceContext` of a headless-MCP proposal (no ledger caller). Story 77.1:
 * dispatcher-routed proposals are filed under `agent:<host_id>` instead; these
 * legacy rows read as "an assistant (before upgrade)".
 */
export const AGENT_PROPOSAL_SOURCE = LEGACY_AGENT_SOURCE;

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
