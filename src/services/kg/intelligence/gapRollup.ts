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
 */

import type { GapRollupRepository } from '../../../repositories/GapRollupRepository';
import type {
  GapRollup,
  GapRollupCount,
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
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../integrations/recencyConstants';

export type GapRollupReads = Pick<
  GapRollupRepository,
  | 'getContacts'
  | 'getConnectedContactIds'
  | 'getPresenceRelations'
  | 'getNoteTimestamps'
  | 'getLatestInteractions'
>;

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return groups;
}

/**
 * Count each gap type across every current contact at `now`. `open` equals
 * `total` until Story 49.4 adds dispositions; `relation_provenance` is
 * omitted until Epic 48 relation tiers exist. Query errors propagate.
 */
export function computeGapRollup(repo: GapRollupReads, now: number): GapRollup {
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

  const totals = Object.fromEntries(
    GAP_ORDER.map((type) => [type, 0])
  ) as Record<GapType, number>;

  for (const contact of contacts) {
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
    const signals = evaluateGaps({
      entityId: contact.id,
      entity: contact,
      properties: parseProperties(contact.properties),
      relations,
      hasAnyRelation: connected.has(contact.id),
      lastMs,
      stalenessDays,
      now,
    });
    for (const signal of signals) totals[signal.gap_type] += 1;
  }

  const counts = Object.fromEntries(
    GAP_ORDER.map((type): [GapType, GapRollupCount] => [
      type,
      { total: totals[type], open: totals[type] },
    ])
  ) as Record<GapType, GapRollupCount>;
  return { counts };
}
