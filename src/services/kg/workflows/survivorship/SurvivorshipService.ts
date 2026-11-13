// SPDX-License-Identifier: EUPL-1.2
/**
 * Read-time per-field survivorship engine (Story 52.5, Phase A).
 *
 * Computes a "golden view" for a contact from its raw per-source records
 * (`contact_source_records`), resolving each field independently via the
 * `FieldStrategyRegistry`. This is additive-only infrastructure: nothing in
 * Phase A wires `computeGoldenView` into the read path or merge path — that
 * is Phase B. The critical guarantee this engine must never violate is the
 * fallback: an entity with no raw source records keeps its existing
 * properties untouched, never blanked.
 */

import type { ContactSourceRecord } from '../../../../repositories/ContactSourceRecordRepository';
import type { FieldPin } from '../../../../repositories/FieldPinRepository';
import {
  toMergeSource,
  type MergeSource,
  type SourceConnector,
} from '../../../../types/merge-source';
import {
  DEFAULT_DEDUP_CONFIG,
  type DeduplicationConfig,
  type SurvivorshipConfig,
} from '../deduplication/config';
import {
  FieldStrategyRegistry,
  ManualResolveStrategy,
  MultiValueStrategy,
  SingleValueStrategy,
  isEmptyValue,
  type FieldCandidate,
} from '../deduplication/merge/strategies';

export interface SurvivorshipProvenanceRow {
  field: string;
  source: MergeSource;
  confidence: number;
  setAt: number;
}

export interface GoldenViewResult {
  values: Record<string, unknown>;
  provenance: SurvivorshipProvenanceRow[];
}

export interface ComputeGoldenViewOptions {
  existingProperties: Record<string, unknown>;
  pins?: FieldPin[];
}

export interface SurvivorshipServiceDeps {
  config?: DeduplicationConfig;
  registry?: FieldStrategyRegistry;
}

/**
 * Per-field resolution context, threaded through `resolveField` as a single
 * options object (max-params) rather than a growing parameter list.
 */
interface FieldResolutionContext {
  sourceRecords: ContactSourceRecord[];
  pinsByField: Map<string, FieldPin>;
  existingProperties: Record<string, unknown>;
  values: Record<string, unknown>;
  provenance: SurvivorshipProvenanceRow[];
}

/**
 * Maps a `contact_source_records` connector to the `MergeSource` used in
 * provenance rows. 'apple' -> 'apple_contacts'; every other connector value
 * (linkedin/gmail/manual/outlook) is already a valid `MergeSource`. Outlook
 * (Story 54.2) must stay in `MergeSource`: `toMergeSource` maps anything it
 * does not know to 'manual', which would outrank every real connector.
 */
function connectorToSource(connector: SourceConnector): MergeSource {
  return connector === 'apple' ? 'apple_contacts' : toMergeSource(connector);
}

/**
 * Raw-record keys that are sync bookkeeping, never contact content: they are
 * not projected into the golden view (Story 54.3 — the photo change key).
 */
const NON_CONTENT_FIELDS = new Set(['photo_change_key']);

/**
 * Fields a connector may only FILL (Story 54.3, owner decision 3): its value
 * wins only when the contact's stored property is empty and no other source
 * supplies one. An Outlook photo therefore never displaces a LinkedIn or
 * Apple photo, nor one the contact already has.
 */
const FILL_ONLY_FIELDS: ReadonlyMap<
  string,
  ReadonlySet<SourceConnector>
> = new Map([['avatar_url', new Set<SourceConnector>(['outlook'])]]);

/** Drop fill-only candidates when the field is already filled otherwise. */
function applyFillOnly(
  field: string,
  candidates: Array<FieldCandidate & { connector?: SourceConnector }>,
  existingProperties: Record<string, unknown>
): FieldCandidate[] {
  const fillOnly = FILL_ONLY_FIELDS.get(field);
  const strip = (
    list: Array<FieldCandidate & { connector?: SourceConnector }>
  ): FieldCandidate[] =>
    list.map(({ connector: _connector, ...candidate }) => candidate);
  if (!fillOnly) return strip(candidates);
  const isFillOnly = (c: { connector?: SourceConnector }): boolean =>
    c.connector !== undefined && fillOnly.has(c.connector);
  const filledElsewhere =
    !isEmptyValue(existingProperties[field]) ||
    candidates.some((candidate) => !isFillOnly(candidate));
  return strip(
    filledElsewhere
      ? candidates.filter((candidate) => !isFillOnly(candidate))
      : candidates
  );
}

function buildDefaultRegistry(sourcePriority: string[]): FieldStrategyRegistry {
  return new FieldStrategyRegistry({
    single: new SingleValueStrategy(sourcePriority),
    multi: new MultiValueStrategy(sourcePriority),
    manual: new ManualResolveStrategy(sourcePriority),
  });
}

export class SurvivorshipService {
  private readonly registry: FieldStrategyRegistry;

  constructor(deps: SurvivorshipServiceDeps = {}) {
    const config = deps.config ?? DEFAULT_DEDUP_CONFIG;
    const survivorship: SurvivorshipConfig =
      config.survivorship ??
      (DEFAULT_DEDUP_CONFIG.survivorship as SurvivorshipConfig);
    this.registry =
      deps.registry ?? buildDefaultRegistry(survivorship.sourcePriority);
  }

  /**
   * Computes the golden view for `entityId` from its raw source records.
   *
   * Critical fallback: when `sourceRecords` is empty, `existingProperties`
   * is returned untouched with no provenance — an entity must never be
   * blanked just because it has no `contact_source_records` rows yet.
   */
  computeGoldenView(
    entityId: string,
    sourceRecords: ContactSourceRecord[],
    opts: ComputeGoldenViewOptions
  ): GoldenViewResult {
    const pins = opts.pins ?? [];

    // Critical fallback: with NO source records AND NO pins, existing
    // properties are returned untouched. A pin must still win even when the
    // contact has no source records yet (the un-backfilled population), so we
    // only short-circuit when there is genuinely nothing to apply.
    // (Story 52.5 review)
    if (sourceRecords.length === 0 && pins.length === 0) {
      return { values: { ...opts.existingProperties }, provenance: [] };
    }

    const pinsByField = new Map(pins.map((pin) => [pin.field, pin]));
    const fields = this.collectFields(
      sourceRecords,
      opts.existingProperties,
      pinsByField
    );

    const values: Record<string, unknown> = {};
    const provenance: SurvivorshipProvenanceRow[] = [];

    const context: FieldResolutionContext = {
      sourceRecords,
      pinsByField,
      existingProperties: opts.existingProperties,
      values,
      provenance,
    };

    for (const field of fields) {
      this.resolveField(field, context);
    }

    return { values, provenance };
  }

  private collectFields(
    sourceRecords: ContactSourceRecord[],
    existingProperties: Record<string, unknown>,
    pinsByField: Map<string, FieldPin>
  ): string[] {
    const fields = new Set<string>(Object.keys(existingProperties));
    for (const record of sourceRecords) {
      const payload = record.payload;
      if (payload && typeof payload === 'object') {
        for (const key of Object.keys(payload as Record<string, unknown>)) {
          if (!NON_CONTENT_FIELDS.has(key)) fields.add(key);
        }
      }
    }
    // Include pinned fields even when no source record and no existing property
    // has them, otherwise a pin on such a field is silently dropped.
    // (Story 52.5 review)
    for (const field of pinsByField.keys()) {
      fields.add(field);
    }
    return Array.from(fields);
  }

  private buildCandidates(
    field: string,
    context: Pick<
      FieldResolutionContext,
      'sourceRecords' | 'existingProperties'
    >,
    pin: FieldPin | undefined
  ): FieldCandidate[] {
    const { sourceRecords, existingProperties } = context;
    const candidates: Array<FieldCandidate & { connector?: SourceConnector }> =
      [];

    for (const record of sourceRecords) {
      const payload = record.payload as Record<string, unknown> | null;
      const value = payload?.[field];
      // Skip empty values entirely (not just undefined) so a higher-priority
      // source's blank never outranks a lower-priority source's real value —
      // the winner is the first NON-empty by priority/recency. (Story 52.5
      // review)
      if (isEmptyValue(value)) continue;
      candidates.push({
        value,
        source: connectorToSource(record.connector),
        observedAt: record.observedAt,
        confidence: 1,
        connector: record.connector,
      });
    }

    if (pin) {
      candidates.push({
        value: pin.value,
        source: 'manual',
        observedAt: pin.pinnedAt,
        confidence: 1,
        pinned: true,
      });
    }

    return applyFillOnly(field, candidates, existingProperties);
  }

  private resolveField(field: string, context: FieldResolutionContext): void {
    const {
      sourceRecords,
      pinsByField,
      existingProperties,
      values,
      provenance,
    } = context;
    const candidates = this.buildCandidates(
      field,
      { sourceRecords, existingProperties },
      pinsByField.get(field)
    );

    if (candidates.length === 0) {
      if (field in existingProperties)
        values[field] = existingProperties[field];
      return;
    }

    const strategy = this.registry.resolve(field);
    const outcome = strategy.merge(candidates);

    if (strategy.name === 'multi') {
      values[field] = outcome.runners_up.map((c) => c.value);
      const top = outcome.runners_up[0];
      if (top) {
        provenance.push({
          field,
          source: top.source,
          confidence: top.confidence,
          setAt: top.observedAt,
        });
      }
      return;
    }

    if (outcome.winner) {
      values[field] = outcome.winner.value;
      provenance.push({
        field,
        source: outcome.winner.source,
        confidence: outcome.winner.confidence,
        setAt: outcome.winner.observedAt,
      });
    } else if (field in existingProperties) {
      values[field] = existingProperties[field];
    }
  }
}
