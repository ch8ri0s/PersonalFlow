// SPDX-License-Identifier: EUPL-1.2
/**
 * AgentReadService (Story 72.5, AD-22) — every read an agent tool makes.
 *
 * Each method takes an {@link AgentReadScope} as its first, required
 * argument and pushes it into the SQL or traversal of the service it
 * delegates to, so a hidden entity (non-current, a type outside the D1
 * allowlist, Sensitive, or attached to a Sensitive entity) and every relation
 * touching one never leave the database. Only {@link buildScope}, which
 * produces the scope, takes none.
 *
 * D2 output rule: a visible contact whose company is hidden (current
 * `works_at` to a hidden entity, or D7 legacy text with a hidden Company's
 * key) is returned without its company keys, so every tool shows
 * `company: null` and no client-side company filter can match it.
 *
 * Type-only service imports: the agent pack is built in the composition
 * root, which owns the concrete instances.
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  Entity,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
  EntityService,
} from '../EntityService.types';
import type {
  Relation,
  RelationshipService,
} from '../RelationshipService.types';
import type {
  HybridSearchOptions,
  HybridSearchResult,
  IntroPathQuery,
  IntroPathsResult,
  SearchService,
} from '../SearchService.types';
import type {
  GapAnalysisOptions,
  GapReviewOptions,
  GapReviewPage,
  GapRollup,
  GapRollupCount,
  GapSignal,
  GapType,
} from '../IntelligenceService.types';
import { excludeAllBut, HIDDEN_GAP_TYPES } from '../intelligence/gapPrimitives';
import type { CrmSummaryCounts } from '../intelligence/CrmSummaryService';
import type {
  DuplicateScanOptions,
  DuplicateSuggestion,
} from '../../../types/duplicate';
import {
  AGENT_COMPANY_PROPERTY_KEYS,
  type AgentReadScope,
} from '../../../types/kg/agentReadScope';
import { EntityQueryRepository } from '../../../repositories/entity/EntityQueryRepository';
import { RelationRepository } from '../../../repositories/RelationRepository';
import { IntroPathRepository } from '../../../repositories/relation/IntroPathRepository';
import { IntroPathService } from '../search/IntroPathService';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { AgentScopeRepository } from '../../../repositories/AgentScopeRepository';
import { KgContactEmailResolver } from '../workflows/email-metadata/KgEmailMetadataAdapters';
import { buildAgentReadScope, isHiddenCompanyName } from './companyKey';
import { createPersonDuplicateRule } from '../validation/personRelationRules';
import type { PersonDuplicateRefusal } from '../validation/RelationshipValidator.types';
import type { PersonRelationType } from '../../../shared/relations/personRelationTypes';

/** The services an `AgentReadService` delegates to, narrowed to their reads. */
export interface AgentReadServiceDeps {
  db: IDatabaseAccess;
  /** From `RepositoryManager.getAgentScopeRepository()`. */
  scopeRepository: AgentScopeRepository;
  entityService: Pick<EntityService, 'queryEntities'>;
  relationshipService: Pick<
    RelationshipService,
    'getEntityRelations' | 'findCommonConnections' | 'queryRelations'
  >;
  searchService: Pick<
    SearchService,
    'hybridSearch' | 'findByEmail' | 'searchContacts'
  >;
  duplicateDetectionService: {
    runFullScan(
      options: DuplicateScanOptions,
      agent_scope?: AgentReadScope
    ): Promise<ServiceResult<{ suggestions: DuplicateSuggestion[] }>>;
  };
  crmSummaryService: {
    getCrmSummaryCounts(
      agent_scope?: AgentReadScope
    ): Promise<ServiceResult<CrmSummaryCounts>>;
  };
  noteFileService: { readNote(path: string): Promise<{ content?: string }> };
  /** Absent when the gap engine failed to build; gap reads then say so. */
  insightsService?: {
    gapAnalysis(
      entityId: string,
      options?: GapAnalysisOptions,
      agent_scope?: AgentReadScope
    ): Promise<ServiceResult<GapSignal[]>>;
    gapRollup(agent_scope?: AgentReadScope): Promise<ServiceResult<GapRollup>>;
    gapReview(
      options?: GapReviewOptions,
      agent_scope?: AgentReadScope
    ): Promise<ServiceResult<GapReviewPage>>;
  };
}

/** Who owns an email address, as an agent may learn it (D3). */
export type AgentEmailOwner =
  { status: 'none' } | { status: 'visible'; id: string } | { status: 'hidden' };

/**
 * The rollup an assistant sees (Story 89.4): a gap type tied to a hidden
 * source has no key, so `counts` is partial, unlike the in-app `GapRollup`.
 */
export interface AgentGapRollup extends Omit<GapRollup, 'counts'> {
  counts: Partial<Record<GapType, GapRollupCount>>;
}

/** True for a gap type an assistant may see (AD-31, Story 89.4). */
function isAgentVisibleGap(gapType: GapType): boolean {
  return !HIDDEN_GAP_TYPES.includes(gapType);
}

/** A gap read when the gap engine is not available. */
const GAP_ENGINE_UNAVAILABLE = 'Gap analysis is unavailable on this server';

/** True for a duplicate match reason that rests on the company. */
function isCompanyReason(reason: { type?: string; field?: string }): boolean {
  return reason.field === 'company' || reason.type === 'company_match';
}

export class AgentReadService {
  private readonly entityQueryRepo: EntityQueryRepository;
  private readonly relationRepo: RelationRepository;
  private readonly scopeRepo: AgentScopeRepository;
  /** Story 95.6: the app's intro-path finder, read through the scope. */
  private readonly introPaths: IntroPathService;

  constructor(private readonly deps: AgentReadServiceDeps) {
    this.entityQueryRepo = new EntityQueryRepository(deps.db);
    this.relationRepo = new RelationRepository(deps.db);
    this.introPaths = new IntroPathService(new IntroPathRepository(deps.db));
    this.scopeRepo = deps.scopeRepository;
  }

  /**
   * The scope of one agent call. Throws when privacy settings cannot be read
   * (no `entity_sensitivity`): callers refuse the call, never read unscoped.
   */
  buildScope(): AgentReadScope {
    return buildAgentReadScope(this.scopeRepo);
  }

  /** The subset of `ids` an agent may see. */
  async filterInScope(
    scope: AgentReadScope,
    ids: readonly string[]
  ): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    return new Set(this.entityQueryRepo.getTypesByIds(ids, scope).keys());
  }

  async isInScope(scope: AgentReadScope, id: string): Promise<boolean> {
    return (await this.filterInScope(scope, [id])).has(id);
  }

  /** True when the relation is current and both endpoints are in scope. */
  async relationInScope(
    scope: AgentReadScope,
    relationId: string
  ): Promise<boolean> {
    return this.scopeRepo.isRelationInScope(relationId, scope);
  }

  /** In-scope entities of `ids`, in `ids` order, with the D2 rule applied. */
  async getEntities(
    scope: AgentReadScope,
    ids: readonly string[]
  ): Promise<Entity[]> {
    if (ids.length === 0) return [];
    const byId = new Map(
      this.entityQueryRepo.batchGetByIds([...ids], scope).map((e) => [e.id, e])
    );
    const ordered = [...new Set(ids)]
      .map((id) => byId.get(id))
      .filter((e): e is Entity => e !== undefined);
    return this.applyCompanyRule(scope, ordered);
  }

  async getEntity(scope: AgentReadScope, id: string): Promise<Entity | null> {
    return (await this.getEntities(scope, [id]))[0] ?? null;
  }

  /**
   * `find-contacts` (Story 90.6): the in-app deterministic matcher
   * (`SearchService.searchContacts` → `ContactLookupService`: FTS names,
   * Email entities and `properties.email`, phones in any format), each leg
   * scoped in SQL, then the D2 rule. A blank query is not a lookup: it keeps
   * the scored listing, so `{query: '', tag}` still lists tagged contacts.
   * A kind the assistant may not see (`match_phones` / `match_emails`
   * false, from its redaction settings) is never matched, so a hit cannot
   * reveal a number or an address it would not receive (FR-L23).
   * Throws when the matcher fails.
   */
  async searchContacts(
    scope: AgentReadScope,
    options: {
      query: string;
      limit: number;
      match_phones: boolean;
      match_emails: boolean;
    }
  ): Promise<Entity[]> {
    const query = options.query.trim();
    if (query === '') {
      const rows = this.entityQueryRepo.searchScored(
        {
          query,
          entity_types: ['Contact'],
          limit: options.limit,
        },
        scope
      );
      return this.applyCompanyRule(
        scope,
        rows.map((row) => row.entity)
      );
    }
    const result = await this.deps.searchService.searchContacts(options.query, {
      entity_types: ['Contact'],
      limit: options.limit,
      agent_scope: scope,
      match_phones: options.match_phones,
      match_emails: options.match_emails,
    });
    if (!result.success) {
      throw new Error(result.error ?? 'Contact search failed');
    }
    return this.applyCompanyRule(
      scope,
      (result.data ?? []).map((hit) => hit.entity)
    );
  }

  /** `search-graph`: hybrid search, both retrievers scoped in SQL (D2). */
  async hybridSearch(
    scope: AgentReadScope,
    options: HybridSearchOptions
  ): Promise<ServiceResult<HybridSearchResult[]>> {
    const result = await this.deps.searchService.hybridSearch(
      options,
      undefined,
      scope
    );
    if (!result.success || !result.data) return result;
    const entities = this.applyCompanyRule(
      scope,
      result.data.map((hit) => hit.entity)
    );
    return {
      ...result,
      data: result.data.map((hit, i) => ({
        ...hit,
        entity: entities[i] ?? hit.entity,
      })),
    };
  }

  /** `query-entities` / `crm-summary`: typed query, counted in scope (D2). */
  async queryEntities(
    scope: AgentReadScope,
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<EntityQueryResult>> {
    const result = await this.deps.entityService.queryEntities(
      filters,
      options,
      scope
    );
    if (!result.success || !result.data) return result;
    return {
      ...result,
      data: {
        ...result.data,
        entities: this.applyCompanyRule(scope, result.data.entities),
      },
    };
  }

  /** Current relations of `id` whose both endpoints are in scope. */
  getEntityRelations(
    scope: AgentReadScope,
    id: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<Relation[]>> {
    return this.deps.relationshipService.getEntityRelations(
      id,
      direction,
      scope
    );
  }

  /**
   * Story 95.3 — `get-contact`'s `known_personally`: whether the user marked
   * this contact "I know them" (a current `knows` row from the User). Only
   * the boolean leaves: the User entity stays hidden to agents, and a contact
   * outside the scope reads as false.
   */
  async isKnownPersonally(
    scope: AgentReadScope,
    contactId: string
  ): Promise<boolean> {
    if (!(await this.getEntity(scope, contactId))) return false;
    return (
      this.relationRepo.findKnownPersonallyMarker(contactId)?.is_current ===
      true
    );
  }

  /**
   * Story 95.7 — `link-contacts`' duplicate check, before it proposes: the
   * stored relation that already holds the fact `from -[type]-> to` (same
   * direction, or the reverse / inverse; current or ended), as the one 95.1
   * rule (`createPersonDuplicateRule`) finds it, or null when none does.
   * Read-only. An endpoint that is not (or no longer) in scope answers
   * `{ missing: id }`, never null: a fact must not read as "not recorded"
   * because an endpoint vanished between the caller's load and this read.
   */
  async findRecordedPersonFact(
    scope: AgentReadScope,
    request: { from_id: string; to_id: string; type: PersonRelationType }
  ): Promise<
    { existing: PersonDuplicateRefusal } | { missing: string } | null
  > {
    const [from, to] = await Promise.all([
      this.getEntity(scope, request.from_id),
      this.getEntity(scope, request.to_id),
    ]);
    if (!from) return { missing: request.from_id };
    if (!to) return { missing: request.to_id };
    const verdict = await createPersonDuplicateRule(
      this.deps.db,
      request.type
    ).validate({
      from_entity_id: request.from_id,
      to_entity_id: request.to_id,
      relation_type: request.type,
      from_entity: from,
      to_entity: to,
    });
    return verdict.duplicate ? { existing: verdict.duplicate } : null;
  }

  /**
   * `find-path` (Story 95.6): the app's intro paths (`IntroPathService`, the
   * one behind `kg:search:findAllPaths`) over the in-scope graph — an entity
   * outside the scope is never walked, an origin, a target or returned.
   */
  findPath(
    scope: AgentReadScope,
    query: IntroPathQuery
  ): Promise<ServiceResult<IntroPathsResult>> {
    return safeExecute(() => this.introPaths.findPaths(query, scope), {
      service: 'AgentReadService',
      operation: 'findPath',
    });
  }

  /** `common-connections`: shared entities in scope. */
  findCommonConnections(
    scope: AgentReadScope,
    a: string,
    b: string
  ): Promise<ServiceResult<unknown[]>> {
    return this.deps.relationshipService.findCommonConnections(
      a,
      b,
      undefined,
      scope
    );
  }

  /**
   * `find-duplicates`: a read-only scan over in-scope candidates. D2: a pair
   * matched on `company` where either contact's company is hidden is
   * dropped, because its confidence (and maybe its presence) rests on it.
   */
  async runDuplicateScan(
    scope: AgentReadScope,
    options: { similarity_threshold?: number }
  ): Promise<ServiceResult<DuplicateSuggestion[]>> {
    const scan = await this.deps.duplicateDetectionService.runFullScan(
      { similarity_threshold: options.similarity_threshold, persist: false },
      scope
    );
    if (!scan.success || !scan.data) {
      return { success: false, error: scan.error };
    }
    const companyMatched = scan.data.suggestions.filter((p) =>
      p.match_reasons.some(isCompanyReason)
    );
    const hidden = this.entityQueryRepo.getAgentHiddenEmployerIds(
      companyMatched.flatMap((p) => [p.contact1_id, p.contact2_id]),
      scope
    );
    return {
      success: true,
      data: scan.data.suggestions.filter(
        (p) =>
          !(
            p.match_reasons.some(isCompanyReason) &&
            (hidden.has(p.contact1_id) || hidden.has(p.contact2_id))
          )
      ),
    };
  }

  getCrmSummaryCounts(
    scope: AgentReadScope
  ): Promise<ServiceResult<CrmSummaryCounts>> {
    return this.deps.crmSummaryService.getCrmSummaryCounts(scope);
  }

  /** False when the gap engine failed to build. */
  hasGapEngine(_scope: AgentReadScope): boolean {
    return this.deps.insightsService !== undefined;
  }

  async gapAnalysis(
    scope: AgentReadScope,
    contactId: string
  ): Promise<ServiceResult<GapSignal[]>> {
    const insights = this.deps.insightsService;
    if (!insights) return { success: false, error: GAP_ENGINE_UNAVAILABLE };
    // D2 / D7 / D8: a hidden company's text must not change which gap fires.
    const hidden = this.entityQueryRepo
      .getAgentHiddenEmployerIds([contactId], scope)
      .has(contactId);
    const result = await insights.gapAnalysis(
      contactId,
      hidden
        ? { ignore_property_keys: AGENT_COMPANY_PROPERTY_KEYS }
        : undefined,
      scope
    );
    // Story 89.4: a gap tied to a hidden source is never reported.
    if (!result.success || !result.data) return result;
    return {
      ...result,
      data: result.data.filter((gap) => isAgentVisibleGap(gap.gap_type)),
    };
  }

  async gapRollup(
    scope: AgentReadScope
  ): Promise<ServiceResult<AgentGapRollup>> {
    const insights = this.deps.insightsService;
    if (!insights) return { success: false, error: GAP_ENGINE_UNAVAILABLE };
    const result = await insights.gapRollup(scope);
    if (!result.success || !result.data) return result;
    // Story 89.4: no key for a gap type tied to a hidden source.
    const counts = Object.fromEntries(
      Object.entries(result.data.counts).filter(([gapType]) =>
        isAgentVisibleGap(gapType as GapType)
      )
    ) as AgentGapRollup['counts'];
    return { ...result, data: { ...result.data, counts } };
  }

  /**
   * One page of the prioritized gap list. With `gap_type`, only contacts with
   * that gap are listed, each with that gap only: every other type is
   * excluded inside the same pass, so `total_contacts` and paging count that
   * type alone.
   */
  async gapReview(
    scope: AgentReadScope,
    options: { page: number; page_size: number; gap_type?: GapType }
  ): Promise<ServiceResult<GapReviewPage>> {
    const insights = this.deps.insightsService;
    if (!insights) return { success: false, error: GAP_ENGINE_UNAVAILABLE };
    const { gap_type, ...paging } = options;
    // Story 89.4: excluded inside the pass, so total_contacts stays exact.
    return insights.gapReview(
      {
        ...paging,
        exclude_gap_types: gap_type
          ? excludeAllBut(gap_type)
          : HIDDEN_GAP_TYPES,
      },
      scope
    );
  }

  /** A note's text: its file when it has one, else `properties.content`. */
  async readNoteContent(
    scope: AgentReadScope,
    note: Entity
  ): Promise<string | null> {
    if (!(await this.isInScope(scope, note.id))) return null;
    const filePath = note.properties?.file_path;
    if (filePath) {
      try {
        const file = await this.deps.noteFileService.readNote(filePath);
        return file?.content || null;
      } catch {
        return null;
      }
    }
    return note.properties?.content || null;
  }

  /**
   * The owner of `email` (D3): `hidden` when it is out of scope, so the
   * caller can answer as for an address the user dismissed before.
   */
  async resolveContactIdByEmail(
    scope: AgentReadScope,
    email: string
  ): Promise<AgentEmailOwner> {
    const resolver = new KgContactEmailResolver(
      this.deps.searchService,
      this.deps.relationshipService
    );
    const id = await resolver.resolveContactIdByEmail(email);
    if (!id) return { status: 'none' };
    return (await this.isInScope(scope, id))
      ? { status: 'visible', id }
      : { status: 'hidden' };
  }

  /** D3: true when `companyName` has the key of a hidden Company. */
  findCompanyCollision(scope: AgentReadScope, companyName: string): boolean {
    return isHiddenCompanyName(scope, companyName);
  }

  /**
   * D3: true when the contact's own company is hidden (current `works_at`
   * to a hidden entity, or D7 legacy text): changing its company would end
   * or overwrite a private record.
   */
  async hasHiddenCompany(
    scope: AgentReadScope,
    contactId: string
  ): Promise<boolean> {
    return this.entityQueryRepo
      .getAgentHiddenEmployerIds([contactId], scope)
      .has(contactId);
  }

  /** D2: strip the company keys of contacts whose company is hidden. */
  private applyCompanyRule(
    scope: AgentReadScope,
    entities: Entity[]
  ): Entity[] {
    const contactIds = entities
      .filter((e) => e.type === 'Contact')
      .map((e) => e.id);
    if (contactIds.length === 0) return entities;
    const hidden = this.entityQueryRepo.getAgentHiddenEmployerIds(
      contactIds,
      scope
    );
    if (hidden.size === 0) return entities;
    return entities.map((entity) => {
      if (!hidden.has(entity.id)) return entity;
      const properties = { ...entity.properties };
      for (const key of AGENT_COMPANY_PROPERTY_KEYS) {
        delete properties[key];
      }
      return { ...entity, properties };
    });
  }
}
