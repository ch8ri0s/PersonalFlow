// SPDX-License-Identifier: EUPL-1.2
/**
 * ProposalDuplicateMatcher (Story 77.2) — is a person an agent proposes
 * possibly someone the user already has?
 *
 * Candidates come from the existing duplicate search
 * (`DuplicateSearchService.findDuplicates`, through the search facade), are
 * cut down to the ones the calling agent may see (`AgentReadService
 * .filterInScope`, so a Sensitive or system entity is never matched or
 * named), and each survivor is scored by the one-engine Fellegi-Sunter
 * matcher (`UnifiedDedupMatcher.scorePair`). A pair at or above the review
 * band — the matcher's band is not `no_match` — flags the proposal with the
 * best such candidate's id.
 *
 * The review threshold is read from `DeduplicationConfig.ts`, never copied;
 * the scoring model is the matcher's own.
 *
 * Type-only service imports: the agent pack is built in the composition root.
 */

import type { Entity } from '../EntityService.types';
import type { SearchService } from '../SearchService.types';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type { UnifiedDedupMatcher } from '../workflows/deduplication/scoring/UnifiedDedupMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../workflows/deduplication/config/DeduplicationConfig';
import { contactDataToFsRecord } from '../workflows/contactWorkflow/creation/creationTimeDedupRouting';

/** How many raw candidates the recall step returns. */
const MAX_CANDIDATES = 10;

/** The person an agent proposes, as the matcher compares it. */
export interface ProposedPerson {
  email: string;
  first_name?: string;
  last_name?: string;
  company?: string;
}

export interface ProposalDuplicateMatcherDeps {
  /** The search facade's duplicate recall (`DuplicateSearchService`). */
  duplicateSearch: Pick<SearchService, 'findDuplicates'>;
  matcher: Pick<UnifiedDedupMatcher, 'scorePair'>;
  /** Scope filter; only the agent-visible candidates are scored. */
  reads: {
    filterInScope(
      scope: AgentReadScope,
      ids: readonly string[]
    ): Promise<Set<string>>;
  };
}

/** String-valued contact fields only; anything else compares as missing. */
function candidateFields(
  entity: Entity
): Parameters<typeof contactDataToFsRecord>[0] {
  const raw = (entity.properties ?? {}) as Record<string, unknown>;
  const str = (key: string): string | undefined =>
    typeof raw[key] === 'string' && raw[key] !== ''
      ? (raw[key] as string)
      : undefined;
  return {
    email: str('email'),
    first_name: str('first_name'),
    last_name: str('last_name'),
    company: str('company'),
    phone: str('phone'),
    linkedin_url: str('linkedin_url'),
  };
}

export class ProposalDuplicateMatcher {
  constructor(private readonly deps: ProposalDuplicateMatcherDeps) {}

  /**
   * Id of the in-scope contact the proposed person may already be, or null.
   * Throws when the search fails; the caller queues the proposal unflagged.
   */
  async findPossibleDuplicate(
    scope: AgentReadScope,
    person: ProposedPerson
  ): Promise<string | null> {
    const search = await this.deps.duplicateSearch.findDuplicates({
      entity_type: 'Contact',
      properties: {
        email: person.email,
        first_name: person.first_name,
        last_name: person.last_name,
      },
      similarity_threshold: DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold,
      max_results: MAX_CANDIDATES,
    });
    if (!search.success) {
      throw new Error(search.error || 'Duplicate search failed');
    }
    const candidates = (search.data ?? [])
      .map((hit) => hit.entity)
      .filter((e): e is Entity => !!e && typeof e.id === 'string');
    if (candidates.length === 0) return null;

    const visible = await this.deps.reads.filterInScope(
      scope,
      candidates.map((e) => e.id)
    );
    const proposed = contactDataToFsRecord(person);

    let best: { id: string; overall: number } | null = null;
    for (const candidate of candidates) {
      if (!visible.has(candidate.id)) continue;
      const result = this.deps.matcher.scorePair(
        proposed,
        contactDataToFsRecord(candidateFields(candidate)),
        { bId: candidate.id }
      );
      if (result.band === 'no_match') continue;
      if (!best || result.overall > best.overall) {
        best = { id: candidate.id, overall: result.overall };
      }
    }
    return best?.id ?? null;
  }
}
