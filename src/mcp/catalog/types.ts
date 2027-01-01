// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog types (Story 69.3).
 *
 * One {@link AgentToolEntry} is the whole static definition of a tool an AI
 * assistant can call. Registration, audit and the Skill all read it; nothing
 * else may describe a tool a second time.
 *
 * Type-only imports: the catalog must stay importable without evaluating a
 * service, a repository or the database layer (the proxy snapshot, 70.5).
 */

import type * as z from 'zod/v4';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import type { ContactRelationService } from '../../services/kg/workflows/ContactRelationService';
import type { TagNormalizationService } from '../../services/kg/workflows/TagNormalizationService';
import type { AgentReadService } from '../../services/kg/agentSurface/AgentReadService';
import type { ProposalDuplicateMatcher } from '../../services/kg/agentSurface/ProposalDuplicateMatcher';
import type { SuggestionBlocklistService } from '../../services/kg/workflows/suggestionApproval/SuggestionBlocklistService';
import type { RelationProposalService } from '../../services/kg/agentSurface/RelationProposalService';
import type { AuditLogSink } from '../auditSink';

/**
 * What a tool does to the user's graph (AD-23).
 *
 * - `read` — never modifies anything.
 * - `write` — changes the graph once the gate admits it.
 * - `propose-only` — queues a suggestion the user reviews in the app; never
 *   writes the graph itself.
 */
export type AgentToolClass = 'read' | 'write' | 'propose-only';

/** Tool profiles an install artefact can declare with `--profile`. */
export const AGENT_PROFILES = ['full', 'slim'] as const;

/** Tool profile an install artefact declares with `--profile`. */
export type AgentProfile = (typeof AGENT_PROFILES)[number];

export function isAgentProfile(value: unknown): value is AgentProfile {
  return (
    typeof value === 'string' &&
    (AGENT_PROFILES as readonly string[]).includes(value)
  );
}

/** MCP tool annotations, as hosts receive them in `tools/list`. */
export interface AgentToolAnnotations {
  readOnlyHint: boolean;
  /** Present on non-read tools only; `true` only when existing data changes. */
  destructiveHint?: boolean;
}

/**
 * The services an agent tool may be bound to. Service members only: no `db`,
 * no repository, no `IDatabaseAccess`. `entityMergeService` is deliberately
 * absent — no tool reachable from a host merges.
 *
 * Story 72.5: every read goes through `agentReadService`, whose methods all
 * take the call's `AgentReadScope` first. The write members are narrowed to
 * their write methods, so no raw read is reachable from a tool.
 *
 * Built in Electron main by `buildAgentSurfaceServices` (Story 70.2). The
 * headless `ServiceContainer` must also structurally satisfy this interface
 * (asserted in `src/mcp/types.ts`) until 70.8 retires it.
 */
export interface AgentSurfaceServices {
  /** Every read a tool makes, scoped (Story 72.5). */
  agentReadService: AgentReadService;
  /**
   * Story 77.2: scores a proposed person against the contacts the call may
   * see, so `propose-contact` flags a possible duplicate instead of queuing
   * a second contact unmarked.
   */
  proposalDuplicateMatcher: Pick<
    ProposalDuplicateMatcher,
    'findPossibleDuplicate'
  >;
  /**
   * Story 77.3: the `dismissed_email_blocklist` (FR-25), read once per call
   * so `propose-contact` / `propose-batch` refuse an address the user
   * dismissed even after its dismissed suggestion was archived.
   */
  suggestionBlocklist: Pick<SuggestionBlocklistService, 'findBlockedEmails'>;
  /**
   * Story 95.7: `link-contacts`' `new_relation` proposals — the same-fact
   * read (waiting or dismissed) and the capped write.
   */
  relationProposalService: Pick<
    RelationProposalService,
    'findQueuedProposal' | 'propose'
  >;
  /**
   * `remove-relation` writes. Story 95.7: `link-contacts` only proposes, so
   * no tool creates a relation.
   */
  relationshipService: Pick<RelationshipService, 'endRelation'>;
  /**
   * Contact writes behind `update-contact` and `add-note`. Story 77.4: no
   * tool creates a contact; `add-contact` queues a proposal instead.
   */
  contactWorkflowService: Pick<
    ContactWorkflowService,
    'updateContact' | 'addNote'
  >;
  /** Company / works_at writers behind `update-contact`. */
  contactRelationService: Pick<
    ContactRelationService,
    'findOrCreateCompany' | 'createWorksAtRelation'
  >;
  /** `tagged_with` sync behind `update-contact` (Story 70.2). */
  tagNormalizationService: Pick<TagNormalizationService, 'normalizeEntityTags'>;
  /** Records every agent call, including refused ones. */
  auditLogService: AuditLogSink;
}

export type AgentSurfaceServiceKey = keyof AgentSurfaceServices;

/** The full static definition of one agent tool. */
export interface AgentToolEntry<
  TName extends string = string,
  TShape extends z.ZodRawShape = z.ZodRawShape,
> {
  /** Kebab-case verb, stable across releases (host catalogs cache it). */
  readonly name: TName;
  readonly title: string;
  readonly description: string;
  readonly input: z.ZodObject<TShape>;
  readonly class: AgentToolClass;
  readonly profiles: readonly AgentProfile[];
  readonly annotations: AgentToolAnnotations;
  /**
   * Whether a grant may set this tool to `direct` mode (D2, 2026-10-27). The
   * gate that enforces it is not built yet (Epics 71/77).
   */
  readonly directEligible: boolean;
  /** Services the handler is bound to. */
  readonly requires: readonly AgentSurfaceServiceKey[];
  /**
   * Story 72.5: arguments holding an entity id. Each is checked against the
   * call's agent scope before the tool runs (`scopeCheck.ts`); an
   * out-of-scope id answers exactly like an unknown one.
   */
  readonly entity_id_args?: readonly string[];
  /** Story 72.5: arguments holding a relation id (current, both ends in scope). */
  readonly relation_id_args?: readonly string[];
}
