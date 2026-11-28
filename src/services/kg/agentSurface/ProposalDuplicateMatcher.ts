// SPDX-License-Identifier: EUPL-1.2
/**
 * ProposalDuplicateMatcher (Story 77.2) — is a person an agent proposes
 * possibly someone the user already has?
 *
 * Candidates come from three recalls, merged, de-duplicated and capped:
 * - the existing duplicate search (`DuplicateSearchService.findDuplicates`,
 *   through the search facade: email, phone, `name LIKE '%First Last%'`);
 * - contacts sharing the proposed last name (decided 2026-11-27: the name
 *   recall never returns "John Smith" for "Jon Smith");
 * - contacts with a current `works_at` to the company inferred for the
 *   proposal, matched by domain (`findCompanyByDomain`), or — Story 77.4,
 *   only for a proposal with no email at all (`add-contact`) — by the
 *   company's exact name, through the scoped entity query. A proposal with
 *   an email but no corporate domain (a public provider) gets no company
 *   recall, as before.
 *
 * Every recall's candidates are cut down to the ones the calling agent may see
 * (`AgentReadService.filterInScope`, so a Sensitive or system entity is never
 * matched or named), and each survivor is scored by the one-engine
 * Fellegi-Sunter matcher (`UnifiedDedupMatcher.scorePair`). A pair at or
 * above the review band — the matcher's band is not `no_match` — flags the
 * proposal with the best such candidate's id. The two widening recalls read
 * through the agent's scoped reads too.
 *
 * The review threshold is read from `DeduplicationConfig.ts`, never copied;
 * the scoring model is the matcher's own.
 *
 * Type-only service imports: the agent pack is built in the composition root.
 */

import type { Entity, EntityQueryFilter } from '../EntityService.types';
import type { SearchService } from '../SearchService.types';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type { AgentReadService } from './AgentReadService';
import type { UnifiedDedupMatcher } from '../workflows/deduplication/scoring/UnifiedDedupMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../workflows/deduplication/config/DeduplicationConfig';
import { buildFsPair } from '../workflows/deduplication/scoring/buildFsPair';
import {
  extractScoringFields,
  type BlockingKeyComputeInput,
} from '../workflows/deduplication/blocking/contactKeyFields';

/** How many raw candidates the duplicate search returns. */
const MAX_DUPLICATE_HITS = 10;
/** How many contacts one widening recall (last name, one company) adds. */
const MAX_PER_RECALL = 10;
/** Companies a domain may resolve to that are followed. */
const MAX_COMPANIES = 3;
/** Total candidates scored, after de-duplication. */
const MAX_CANDIDATES = 25;

/** The person an agent proposes, as the matcher compares it. */
export interface ProposedPerson {
  /** Story 77.4: optional — `add-contact` may name a person without one. */
  email?: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  /** Domain of the company inferred for the proposal (non-public only). */
  company_domain?: string;
}

export interface ProposalDuplicateMatcherDeps {
  /**
   * The search facade: duplicate recall (`DuplicateSearchService`) and the
   * company-by-domain lookup.
   */
  duplicateSearch: Pick<
    SearchService,
    'findDuplicates' | 'findCompanyByDomain'
  >;
  matcher: Pick<UnifiedDedupMatcher, 'scorePair'>;
  /** Scoped reads: the scope filter and the two widening recalls. */
  reads: Pick<
    AgentReadService,
    'filterInScope' | 'queryEntities' | 'getEntityRelations' | 'getEntities'
  >;
}

/** A candidate, with the employer it was recalled through (if any). */
interface Candidate {
  entity: Entity;
  company?: string;
}

/**
 * The fields a candidate is scored on, through the shared pair builder's
 * reader (DW-358): every email/phone it lists, so an address kept in
 * `emails[]` or on the contact's own list still compares. The employer the
 * company recall found wins over legacy text: the live CRM stores it on
 * `works_at`, not in the contact's properties.
 */
function candidateFields(candidate: Candidate): BlockingKeyComputeInput {
  const fields = extractScoringFields(
    (candidate.entity.properties ?? {}) as Record<string, unknown>
  );
  return candidate.company ? { ...fields, company: candidate.company } : fields;
}

function isContactEntity(e: Entity | undefined | null): e is Entity {
  return !!e && typeof e.id === 'string' && e.type === 'Contact';
}

/** A `works_at` whose employment is current (`properties.is_current`). */
function isCurrentWorksAt(relation: {
  relation_type: string;
  properties?: Record<string, unknown>;
}): boolean {
  if (relation.relation_type !== 'works_at') return false;
  const current = relation.properties?.is_current;
  return current !== false && current !== 0 && current !== 'false';
}

function companyName(company: Entity): string | undefined {
  const name = (company.properties as Record<string, unknown> | undefined)
    ?.name;
  if (typeof name === 'string' && name !== '') return name;
  return company.name || undefined;
}

export class ProposalDuplicateMatcher {
  constructor(private readonly deps: ProposalDuplicateMatcherDeps) {}

  /**
   * Id of the in-scope contact the proposed person may already be, or null.
   * Throws when a recall fails; the caller queues the proposal unflagged.
   */
  async findPossibleDuplicate(
    scope: AgentReadScope,
    person: ProposedPerson
  ): Promise<string | null> {
    // Each recall is scope-filtered before it joins the pool, so hidden
    // (Sensitive / system) hits can never fill the cap and push out an
    // in-scope candidate.
    const pool = new Map<string, Candidate>();
    const add = async (candidates: Candidate[]): Promise<void> => {
      if (candidates.length === 0) return;
      const visible = await this.deps.reads.filterInScope(
        scope,
        candidates.map((c) => c.entity.id)
      );
      for (const c of candidates) {
        if (!visible.has(c.entity.id)) continue;
        const known = pool.get(c.entity.id);
        if (known) {
          known.company ??= c.company;
        } else if (pool.size < MAX_CANDIDATES) {
          pool.set(c.entity.id, c);
        }
      }
    };
    await add(await this.duplicateHits(person));
    await add(await this.sameLastName(scope, person));
    await add(await this.sameCompany(scope, person));
    if (pool.size === 0) return null;

    const proposed = extractScoringFields(
      person as unknown as Record<string, unknown>
    );

    let best: { id: string; overall: number } | null = null;
    for (const candidate of pool.values()) {
      const [a, b] = buildFsPair(
        { id: '', fields: proposed },
        { id: candidate.entity.id, fields: candidateFields(candidate) }
      );
      const result = this.deps.matcher.scorePair(a, b, {
        bId: candidate.entity.id,
      });
      if (result.band === 'no_match') continue;
      if (!best || result.overall > best.overall) {
        best = { id: candidate.entity.id, overall: result.overall };
      }
    }
    return best?.id ?? null;
  }

  /** The existing duplicate search. */
  private async duplicateHits(person: ProposedPerson): Promise<Candidate[]> {
    const search = await this.deps.duplicateSearch.findDuplicates({
      entity_type: 'Contact',
      properties: {
        email: person.email,
        first_name: person.first_name,
        last_name: person.last_name,
      },
      similarity_threshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      max_results: MAX_DUPLICATE_HITS,
    });
    if (!search.success) {
      throw new Error(search.error || 'Duplicate search failed');
    }
    return (search.data ?? [])
      .map((hit) => hit.entity)
      .filter(isContactEntity)
      .map((entity) => ({ entity }));
  }

  /** Contacts sharing the proposed last name (scoped read). */
  private async sameLastName(
    scope: AgentReadScope,
    person: ProposedPerson
  ): Promise<Candidate[]> {
    // A `%` would turn the property filter into a LIKE wildcard scan.
    if (!person.last_name || person.last_name.includes('%')) return [];
    const filters: EntityQueryFilter = {
      type: 'Contact',
      properties: { last_name: person.last_name },
      strict_properties: true,
    };
    const result = await this.deps.reads.queryEntities(scope, filters, {
      limit: MAX_PER_RECALL,
    });
    if (!result.success) {
      throw new Error(result.error || 'Last-name recall failed');
    }
    return (result.data?.entities ?? [])
      .filter(isContactEntity)
      .map((entity) => ({ entity }));
  }

  /**
   * Contacts with a current `works_at` to the company the proposal's domain
   * names. Relations are read in scope, so a hidden company or contact
   * contributes nothing.
   */
  private async sameCompany(
    scope: AgentReadScope,
    person: ProposedPerson
  ): Promise<Candidate[]> {
    const companies = await this.companiesOf(scope, person);
    const candidates: Candidate[] = [];
    for (const company of companies.slice(0, MAX_COMPANIES)) {
      const relations = await this.deps.reads.getEntityRelations(
        scope,
        company.id,
        'incoming'
      );
      if (!relations.success) continue;
      const ids = (relations.data ?? [])
        .filter(isCurrentWorksAt)
        .map((r) => r.from_entity_id)
        .slice(0, MAX_PER_RECALL);
      const name = companyName(company);
      const contacts = await this.deps.reads.getEntities(scope, ids);
      for (const entity of contacts.filter(isContactEntity)) {
        candidates.push({ entity, company: name });
      }
    }
    return candidates;
  }

  /**
   * The companies the proposal names: by domain when it has one, else —
   * Story 77.4, only when the proposal has no email — by exact name, read in
   * scope so a hidden company is never followed. Otherwise none (a hint on a
   * public-provider address recalls no company).
   */
  private async companiesOf(
    scope: AgentReadScope,
    person: ProposedPerson
  ): Promise<Entity[]> {
    if (person.company_domain) {
      const companies = await this.deps.duplicateSearch.findCompanyByDomain(
        person.company_domain
      );
      if (!companies.success) {
        throw new Error(companies.error || 'Company lookup failed');
      }
      return companies.data ?? [];
    }
    if (person.email) return [];
    const name = person.company?.trim();
    // A `%` would turn the property filter into a LIKE wildcard scan.
    if (!name || name.includes('%')) return [];
    const result = await this.deps.reads.queryEntities(
      scope,
      { type: 'Company', properties: { name }, strict_properties: true },
      { limit: MAX_COMPANIES }
    );
    if (!result.success) {
      throw new Error(result.error || 'Company-name recall failed');
    }
    return result.data?.entities ?? [];
  }
}
