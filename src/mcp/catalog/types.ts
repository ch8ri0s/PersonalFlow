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
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { NoteFileService } from '../../services/kg/NoteFileService';
import type { DuplicateDetectionService } from '../../services/kg/workflows/DuplicateDetectionService';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import type { ContactRelationService } from '../../services/kg/workflows/ContactRelationService';
import type { InsightsService } from '../../services/kg/intelligence/InsightsService';
import type { CrmSummaryService } from '../../services/kg/intelligence/CrmSummaryService';
import type { TagNormalizationService } from '../../services/kg/workflows/TagNormalizationService';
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
 * Built in Electron main by `buildAgentSurfaceServices` (Story 70.2). The
 * headless `ServiceContainer` must also structurally satisfy this interface
 * (asserted in `src/mcp/types.ts`) until 70.8 retires it.
 */
export interface AgentSurfaceServices {
  entityService: EntityService;
  relationshipService: RelationshipService;
  searchService: SearchService;
  noteFileService: NoteFileService;
  duplicateDetectionService: DuplicateDetectionService;
  contactWorkflowService: ContactWorkflowService;
  contactRelationService: ContactRelationService;
  /** Whole-graph metrics behind `crm-summary` (Story 70.2: no SQL in tools). */
  crmSummaryService: Pick<CrmSummaryService, 'getCrmSummaryCounts'>;
  /** `tagged_with` sync behind `update-contact` (Story 70.2). */
  tagNormalizationService: Pick<TagNormalizationService, 'normalizeEntityTags'>;
  /** Records every agent call, including refused ones. */
  auditLogService: AuditLogSink;
  /** Optional: when the gap engine fails to build, `gap-analysis` says so. */
  insightsService?: InsightsService;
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
}
