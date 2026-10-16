// SPDX-License-Identifier: EUPL-1.2
/**
 * Gap dispositions (Epic 49, Story 49.4): which emitted gaps a dismissal or
 * snooze hides.
 *
 * One suppression rule, {@link applyGapSuppression}, shared by the per-contact
 * `GapAnalysisService.analyze` and the graph-wide `computeGapRollup`, so the
 * Profile Gaps panel, the MCP `gap-analysis` tool and the rollup's `open`
 * count agree. Both feed it from {@link readDispositionContexts}, which reads
 * through a {@link GapDispositionReader} in a constant number of queries.
 *
 * Rules:
 * - Latest wins, by `observed_at` then insertion order, descending; at an
 *   equal time a contact's own disposition outranks one inherited by merge.
 *   A `clear` skips the disposition it reverts (`reverts_id`), so undoing a
 *   dismissal that replaced a still-active snooze restores the snooze.
 * - Merges are read-through: a survivor reads the dispositions of every
 *   contact merged into it, transitively, over merges not undone. Nothing is
 *   written on merge, so undoing one needs no code.
 * - A snooze hides the gap until `snooze_until`; it is purely time-based.
 * - A dismissal hides the gap while it stays continuously present, judged by
 *   per-type evidence that it was absent after the dismissal (option D), never
 *   by `entities.updated_at`, which background writers bump:
 *
 *   | gap_type                                    | the dismissal ends when                                   |
 *   | ------------------------------------------- | --------------------------------------------------------- |
 *   | stale_interaction                           | latest interaction >= dismissal - RECENCY_HALF_LIFE_DAYS  |
 *   | missing_email                               | an outgoing `has_email` was written after the dismissal   |
 *   | missing_phone                               | an outgoing `has_phone` was written after it              |
 *   | missing_linkedin                            | an outgoing LinkedIn `has_social_profile` was written     |
 *   | missing_company_relation, incomplete_role   | an outgoing `works_at` was written (properties included)  |
 *   | orphan                                      | any relation, either direction, was written after it      |
 *
 *   "Written" is the latest of a row's `created_at`, `updated_at` and
 *   `deleted_at`, over current, ended and soft-deleted rows. A merge writes no
 *   marker on the rows it moves: `MergeOperationsService.transferEntityRelations`
 *   re-creates the loser's relations on the survivor through plain
 *   `createRelation`. So a write on a contact within a minute of a merge into
 *   it (`merge_history.merged_at`, not undone) is taken as the merge's own and
 *   ignored, as are rows the bulk copier marks `merged_from_%`; nothing is
 *   written on merge for this. A whole-second write in the dismissal's second
 *   counts as after it. Property-only data has no history: a value typed and
 *   then cleared leaves the dismissal in force (accepted deviation).
 * - A disposition dated after the read time (clock skew) is judged from the
 *   read time.
 * - Dismissing or snoozing `orphan` also hides the gaps grouped under it in the
 *   panel (every other gap of the contact) for as long as `orphan` is hidden.
 * - A gap that `evaluateGaps` no longer emits is resolved, whatever its
 *   disposition: suppression only ever removes signals.
 */

import type {
  GapDispositionAction,
  GapDispositionState,
  GapSignal,
  GapType,
} from '../IntelligenceService.types';
import type {
  MergeAncestorRow,
  RelationWriteRow,
} from '../../../repositories/GapDispositionRepository';
import { LINKEDIN_EVIDENCE_KEY } from '../../../repositories/GapDispositionRepository';
import type { ObservationRecord } from '../../../repositories/ObservationRepository';
import {
  RECENCY_HALF_LIFE_DAYS,
  MS_PER_DAY,
} from '../integrations/recencyConstants';
import { GAP_ORDER, groupBy, toMs } from './gapPrimitives';

/**
 * The reads suppression needs, narrowed so the MCP container (Story 32.8) can
 * build one over its own, possibly read-only, database handle.
 * `GapDispositionRepository` is the production implementation.
 */
export interface GapDispositionReader {
  getDispositions(entity_ids: readonly string[] | null): ObservationRecord[];
  getMergeAncestors(contact_ids: readonly string[] | null): MergeAncestorRow[];
  getRelationWriteEvidence(entity_ids: readonly string[]): RelationWriteRow[];
}

/** One parsed `gap_disposition` observation. */
export interface StoredGapDisposition {
  id: string;
  gap_type: GapType;
  action: GapDispositionAction;
  /** `observed_at`, epoch ms: the ordering key. */
  observed_ms: number;
  /** `observed_at` clamped to the read time `now` (clock skew): the continuity reference. */
  effective_ms: number;
  seq: number;
  /** Owned by a contact merged into the one being read. */
  inherited: boolean;
  snooze_until_ms: number | null;
  reverts_id: string | null;
}

/** Everything suppression reads for one contact. */
export interface GapDispositionContext {
  /** Own and inherited dispositions, latest first (see module rules). */
  dispositions: StoredGapDisposition[];
  /** Latest relation write (epoch ms) per evidence key. */
  relationWriteMs: Map<string, number>;
}

const ACTIONS: ReadonlySet<string> = new Set<GapDispositionAction>([
  'dismiss',
  'snooze',
  'clear',
]);

/** Julian day of the Unix epoch. */
const UNIX_EPOCH_JD = 2440587.5;

function julianDayToMs(jd: number | null): number | null {
  if (jd === null || jd <= 0) return null;
  return Math.round((jd - UNIX_EPOCH_JD) * MS_PER_DAY);
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

/**
 * Parse one stored observation, or null when it is not a disposition this
 * version understands: an unknown `gap_type` or action, a snooze without a
 * parseable `snooze_until`, or a `clear` without `reverts_id`.
 */
export function parseDisposition(
  record: ObservationRecord,
  inherited: boolean,
  now: number
): StoredGapDisposition | null {
  const props = record.data?.properties as Record<string, unknown> | undefined;
  const gapType = props?.gap_type as GapType;
  const action = props?.action as GapDispositionAction;
  if (!GAP_ORDER.includes(gapType) || !ACTIONS.has(action)) return null;
  const observedMs = toMs(record.observed_at);
  if (observedMs === null) return null;
  const snoozeUntilMs = toMs(asString(props?.snooze_until));
  const revertsId = asString(props?.reverts_id);
  if (action === 'snooze' && snoozeUntilMs === null) return null;
  if (action === 'clear' && revertsId === null) return null;

  return {
    id: record.id,
    gap_type: gapType,
    action,
    observed_ms: observedMs,
    // Clock skew: a disposition dated in the future would outlive any
    // evidence, so continuity is judged from no later than the read time.
    effective_ms: Math.min(observedMs, now),
    seq: record.seq,
    inherited,
    snooze_until_ms: snoozeUntilMs,
    reverts_id: revertsId,
  };
}

/** Latest first; a contact's own disposition outranks an inherited one at an equal time. */
function compareLatestFirst(
  a: StoredGapDisposition,
  b: StoredGapDisposition
): number {
  return (
    b.observed_ms - a.observed_ms ||
    Number(a.inherited) - Number(b.inherited) ||
    b.seq - a.seq
  );
}

/**
 * Disposition contexts for `contact_ids` (every contact when null), keyed by
 * contact; a contact with no own or inherited disposition has no entry. At
 * most three queries whatever the number of contacts.
 */
export function readDispositionContexts(
  reader: GapDispositionReader,
  contact_ids: readonly string[] | null,
  now: number
): Map<string, GapDispositionContext> {
  const ancestors = reader.getMergeAncestors(contact_ids);
  const owners =
    contact_ids === null
      ? null
      : [...contact_ids, ...ancestors.map((a) => a.ancestor_id)];
  const byOwner = groupBy(reader.getDispositions(owners), (r) => r.entity_id);
  if (byOwner.size === 0) return new Map();

  const ancestorsOf = groupBy(ancestors, (a) => a.contact_id);
  const roots = contact_ids ?? [
    ...new Set([...byOwner.keys(), ...ancestorsOf.keys()]),
  ];

  const dispositionsByContact = new Map<string, StoredGapDisposition[]>();
  for (const contactId of roots) {
    const parse = (
      records: ObservationRecord[] | undefined,
      inherited: boolean
    ) =>
      (records ?? [])
        .map((r) => parseDisposition(r, inherited, now))
        .filter((d): d is StoredGapDisposition => d !== null);
    const dispositions = [
      ...parse(byOwner.get(contactId), false),
      ...(ancestorsOf.get(contactId) ?? []).flatMap((a) =>
        parse(byOwner.get(a.ancestor_id), true)
      ),
    ];
    if (dispositions.length > 0) {
      dispositions.sort(compareLatestFirst);
      dispositionsByContact.set(contactId, dispositions);
    }
  }

  const evidence = groupBy(
    reader.getRelationWriteEvidence([...dispositionsByContact.keys()]),
    (row) => row.entity_id
  );
  const contexts = new Map<string, GapDispositionContext>();
  for (const [contactId, dispositions] of dispositionsByContact) {
    const relationWriteMs = new Map<string, number>();
    for (const row of evidence.get(contactId) ?? []) {
      const ms = julianDayToMs(row.last_write_jd);
      if (ms !== null) relationWriteMs.set(row.evidence_key, ms);
    }
    contexts.set(contactId, { dispositions, relationWriteMs });
  }
  return contexts;
}

/**
 * The disposition in force for `gapType`: the latest dismiss or snooze that no
 * `clear` reverts, or null. Every `clear` of the type is collected first, so a
 * clear still reverts a row whose `observed_at` is later than its own (clock
 * skew). Whether it still hides the gap is {@link activeDisposition}'s call.
 */
export function effectiveDisposition(
  dispositions: readonly StoredGapDisposition[],
  gapType: GapType
): StoredGapDisposition | null {
  const ofType = dispositions.filter((d) => d.gap_type === gapType);
  const reverted = new Set(
    ofType.filter((d) => d.action === 'clear').map((d) => d.reverts_id!)
  );
  return (
    ofType.find((d) => d.action !== 'clear' && !reverted.has(d.id)) ?? null
  );
}

/**
 * True when a relation write at `writeMs` happened after `sinceMs`. A
 * zone-less `CURRENT_TIMESTAMP` write has whole-second precision, so it is
 * compared against the dismissal floored to the second: a write in the same
 * second counts as after it rather than being lost to truncation.
 */
function writtenAfter(writeMs: number, sinceMs: number): boolean {
  if (writeMs % 1000 === 0) return writeMs >= Math.floor(sinceMs / 1000) * 1000;
  return writeMs > sinceMs;
}

/** Relation evidence keys that end a dismissal of each relation-backed gap. */
const EVIDENCE_KEYS: Partial<Record<GapType, readonly string[]>> = {
  missing_email: ['has_email'],
  missing_phone: ['has_phone'],
  missing_linkedin: [LINKEDIN_EVIDENCE_KEY],
  missing_company_relation: ['works_at'],
  incomplete_role: ['works_at'],
};

/** True once the data shows the gap was absent after the dismissal (see the module table). */
function dismissalEnded(
  dismissal: StoredGapDisposition,
  context: GapDispositionContext,
  lastInteractionMs: number | null
): boolean {
  const since = dismissal.effective_ms;
  if (dismissal.gap_type === 'stale_interaction') {
    return (
      lastInteractionMs !== null &&
      lastInteractionMs >= since - RECENCY_HALF_LIFE_DAYS * MS_PER_DAY
    );
  }
  const keys =
    dismissal.gap_type === 'orphan'
      ? [...context.relationWriteMs.keys()]
      : (EVIDENCE_KEYS[dismissal.gap_type] ?? []);
  return keys.some((key) => {
    const writeMs = context.relationWriteMs.get(key);
    return writeMs !== undefined && writtenAfter(writeMs, since);
  });
}

/** The disposition hiding `gapType` at `now`, or null when the gap is open. */
export function activeDisposition(
  context: GapDispositionContext | undefined,
  gapType: GapType,
  lastInteractionMs: number | null,
  now: number
): GapDispositionState | null {
  if (!context) return null;
  const d = effectiveDisposition(context.dispositions, gapType);
  if (!d) return null;
  if (d.action === 'snooze') {
    return d.snooze_until_ms! > now
      ? { action: 'snooze', until: new Date(d.snooze_until_ms!).toISOString() }
      : null;
  }
  return dismissalEnded(d, context, lastInteractionMs)
    ? null
    : { action: 'dismiss' };
}

export interface GapSuppressionInput {
  signals: GapSignal[];
  context: GapDispositionContext | undefined;
  /** Latest interaction (epoch ms), as `evaluateGaps` read it. */
  lastInteractionMs: number | null;
  now: number;
  /** Keep hidden signals, annotated with their `disposition`. */
  includeDismissed?: boolean;
}

/**
 * Apply dispositions to the signals `evaluateGaps` emitted. Without
 * `includeDismissed`, hidden signals are dropped; with it, every signal is
 * kept and annotated. Order is preserved.
 */
export function applyGapSuppression({
  signals,
  context,
  lastInteractionMs,
  now,
  includeDismissed = false,
}: GapSuppressionInput): GapSignal[] {
  if (!context && !includeDismissed) return signals;
  const stateOf = (gapType: GapType) =>
    activeDisposition(context, gapType, lastInteractionMs, now);
  const orphanState = signals.some((s) => s.gap_type === 'orphan')
    ? stateOf('orphan')
    : null;

  const annotated = signals.map((signal) => ({
    ...signal,
    disposition:
      signal.gap_type === 'orphan'
        ? orphanState
        : (stateOf(signal.gap_type) ?? orphanState),
  }));
  if (includeDismissed) return annotated;
  return signals.filter((_, i) => annotated[i].disposition === null);
}
