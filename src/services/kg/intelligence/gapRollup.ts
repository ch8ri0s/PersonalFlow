// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph-wide gap rollup (Epic 49, Story 49.2): the per-type count of contacts
 * whose gap analysis includes each gap type.
 *
 * Bulk-loads every contact's inputs through {@link GapRollupReads} (a constant
 * number of queries, never one per contact), groups them by contact and runs
 * the same `evaluateGaps` as `GapAnalysisService.analyze`, so the counts agree
 * with per-contact analysis by construction. One exception: relation
 * properties that are not valid JSON read as `{}` here, while `analyze`
 * throws for that contact, so it has no per-contact answer. Always the default
 * {@link RECENCY_HALF_LIFE_DAYS} window: product surfaces never pass
 * `staleness_days`.
 *
 * `open` (Story 49.4) applies the same `applyGapSuppression` as `analyze`,
 * fed by {@link readDispositionContexts} for every contact at once: at most
 * three added queries, never one per contact.
 *
 * Story 49.5: {@link evaluateContactGaps} is that pass, per contact; the
 * review list (`gapReview.ts`) orders and pages its result.
 */

import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type {
  GapRollupContactRow,
  GapRollupRepository,
} from '../../../repositories/GapRollupRepository';
import type {
  GapRollup,
  GapRollupCount,
  GapSignal,
  GapType,
} from '../IntelligenceService.types';
import type { Relation } from '../RelationshipService.types';
import {
  GAP_ORDER,
  evaluateGaps,
  latestOf,
  parseProperties,
  toMs,
} from './GapAnalysisService';
import { groupBy } from './gapPrimitives';
import {
  applyGapSuppression,
  readDispositionContexts,
  type GapDispositionReader,
} from './gapDisposition';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../integrations/recencyConstants';
import * as hiddenGaps from './hiddenGaps';

export type GapRollupReads = Pick<
  GapRollupRepository,
  | 'getContacts'
  | 'getConnectedContactIds'
  | 'getPresenceRelations'
  | 'getNoteTimestamps'
  | 'getLatestInteractions'
>;

/** One contact's gaps from the shared bulk pass. */
export interface ContactGapEvaluation {
  contact: GapRollupContactRow;
  /** `contact.properties`, parsed once. */
  properties: Record<string, any>;
  /** Every gap the 49.1 rules emit, in `analyze` order. */
  signals: GapSignal[];
  /** `signals` minus what a dismissal or snooze hides (Story 49.4). */
  open: GapSignal[];
}

/**
 * Evaluate every current contact's gaps at `now` in one bulk pass: the same
 * `evaluateGaps` and `applyGapSuppression` as `GapAnalysisService.analyze`,
 * fed by a constant number of queries. Shared by the rollup counts and the
 * Story 49.5 review list, so both read one definition. Query errors propagate.
 */
export function evaluateContactGaps(
  repo: GapRollupReads,
  dispositions: GapDispositionReader,
  now: number
): ContactGapEvaluation[] {
  const stalenessDays = RECENCY_HALF_LIFE_DAYS;
  const horizon = now + stalenessDays * MS_PER_DAY;

  const contacts = repo.getContacts();
  const connected = new Set(repo.getConnectedContactIds());
  const relationsByContact = groupBy(
    repo.getPresenceRelations(),
    (r) => r.from_entity_id
  );
  const notesByContact = groupBy(repo.getNoteTimestamps(), (n) => n.contact_id);
  const interactionByContact = new Map(
    repo
      .getLatestInteractions(new Date(horizon).toISOString())
      .map((row) => [row.contact_id, row.occurred_at])
  );

  const contexts = readDispositionContexts(dispositions, null, now);

  return contacts.map((contact) => {
    const relations: Relation[] = relationsByContact.get(contact.id) ?? [];
    const lastMs = latestOf(
      [
        toMs(contact.last_interaction_at),
        toMs(interactionByContact.get(contact.id)),
        ...(notesByContact.get(contact.id) ?? []).map((n) =>
          toMs(n.created_at)
        ),
      ],
      horizon
    );
    const properties = parseProperties(contact.properties);
    const signals = evaluateGaps({
      entityId: contact.id,
      entity: contact,
      properties,
      relations,
      hasAnyRelation: connected.has(contact.id),
      lastMs,
      stalenessDays,
      now,
    });
    const open = applyGapSuppression({
      signals,
      context: contexts.get(contact.id),
      lastInteractionMs: lastMs,
      now,
    });
    return { contact, properties, signals, open };
  });
}

/**
 * Count each gap type across every current contact at `now`: `total` counts
 * every emitted gap, `open` those no dismissal or snooze hides.
 * `relation_provenance` is omitted until Epic 48 relation tiers exist. Query
 * errors propagate.
 */
export function computeGapRollup(
  repo: GapRollupReads,
  dispositions: GapDispositionReader,
  now: number
): GapRollup {
  const zeros = () =>
    Object.fromEntries(GAP_ORDER.map((type) => [type, 0])) as Record<
      GapType,
      number
    >;
  const totals = zeros();
  const open = zeros();

  for (const evaluation of evaluateContactGaps(repo, dispositions, now)) {
    for (const signal of evaluation.signals) totals[signal.gap_type] += 1;
    for (const signal of evaluation.open) open[signal.gap_type] += 1;
  }

  const counts = Object.fromEntries(
    GAP_ORDER.map((type): [GapType, GapRollupCount] => [
      type,
      { total: totals[type], open: open[type] },
    ])
  ) as Record<GapType, GapRollupCount>;
  // AD-31 (Story 89.6): a gap type tied to a hidden source counts zero.
  return hiddenGaps.zeroIn({ counts });
}

/** The agent read scope a rollup can be bound to (Story 72.5). */
export type GapScope = AgentReadScope;

/**
 * The rollup reads bound to an agent scope (Story 72.5): with a scope, the
 * rollup and the review list count only in-scope contacts, relations and
 * notes; without one, the repository is returned as is.
 */
export function scopedGapReads(
  repo: GapRollupReads,
  agent_scope?: GapScope
): GapRollupReads {
  if (!agent_scope) return repo;
  return {
    getContacts: () => repo.getContacts(agent_scope),
    getConnectedContactIds: () => repo.getConnectedContactIds(agent_scope),
    getPresenceRelations: () => repo.getPresenceRelations(agent_scope),
    getNoteTimestamps: () => repo.getNoteTimestamps(agent_scope),
    getLatestInteractions: (notAfter) => repo.getLatestInteractions(notAfter),
  };
}
