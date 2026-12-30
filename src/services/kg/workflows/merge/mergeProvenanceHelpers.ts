// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';
import {
  GoldenRecordBuilder,
  type MergeCandidate,
  type RecordSource,
} from '../deduplication/merge/GoldenRecordBuilder';
import type { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import { toMergeSource } from '../../../../types/merge-source';
import { SurvivorshipService } from '../survivorship/SurvivorshipService';
import { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import { FieldPinRepository } from '../../../../repositories/FieldPinRepository';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import { logger } from '../../../../utils/logger';

const VALID_RECORD_SOURCES = new Set<RecordSource>([
  'manual',
  'import',
  'api',
  'sync',
]);

function entitiesToMergeCandidates(entities: Entity[]): MergeCandidate[] {
  return entities.map((entity) => ({
    id: entity.id,
    properties: entity.properties ?? {},
    source: VALID_RECORD_SOURCES.has(entity.source as RecordSource)
      ? (entity.source as RecordSource)
      : 'manual',
    updatedAt: entity.updated_at ? new Date(entity.updated_at) : new Date(),
  }));
}

function writeProvenanceFromGoldenRecordBuilder(
  repo: FieldProvenanceRepository,
  entityId: string,
  entities: Entity[]
): void {
  // DW-1316: the user confirmed this merge, whatever its size (spec 004
  // FR-016). The builder's default cluster cap (10) made the provenance
  // write throw and roll back every merge of more than 10 contacts.
  const goldenResult = new GoldenRecordBuilder({
    maxClusterSize: entities.length,
  }).build(entitiesToMergeCandidates(entities));
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const setAt = Date.now();
  // DW-363: a full recompute over every merged candidate replaces the set.
  repo.replaceForEntity(
    entityId,
    Object.entries(goldenResult.fieldSources).map(
      ([field, sourceEntityId]) => ({
        field,
        source: toMergeSource(entityById.get(sourceEntityId)?.source),
        confidence: goldenResult.fieldConfidence[field] ?? 1.0,
        set_at: setAt,
      })
    )
  );
}

export interface WriteProvenanceFromMergeDeps {
  /**
   * Story 52.5 Phase B: when provided, and the merged entity has raw
   * `contact_source_records` rows, the survivorship engine decides
   * provenance instead of GoldenRecordBuilder. The helper builds its own
   * `ContactSourceRecordRepository` + `SurvivorshipService` from this
   * handle so the `EntityMergeService` call site stays a one-liner.
   */
  db?: IDatabaseAccess;
  /** Fallback properties for fields the golden view has no candidates for. */
  existingProperties?: Record<string, unknown>;
}

/**
 * Attempts the Story 52.5 survivorship-decided provenance path when the
 * merged entity has raw `contact_source_records` rows. Returns `true` when
 * it wrote provenance (caller should skip the GoldenRecordBuilder path),
 * `false` when there's nothing to delegate to (no db wired, or no records)
 * or a lookup itself failed — in every `false` case the caller falls back
 * to the pre-52.5 GoldenRecordBuilder path so merge golden masters keep
 * working unchanged.
 */
function tryWriteProvenanceFromSurvivorship(
  repo: FieldProvenanceRepository,
  entityId: string,
  deps: WriteProvenanceFromMergeDeps
): boolean {
  if (!deps.db) return false;
  try {
    const records = new ContactSourceRecordRepository(deps.db).getLiveByEntity(
      entityId
    );
    // Include pins so provenance names the same source the read overlay
    // displays — otherwise a pinned field's provenance would name the
    // un-pinned winner (Story 52.5 review, AC4).
    const pins = new FieldPinRepository(deps.db).getByEntity(entityId);
    if (records.length === 0 && pins.length === 0) return false;

    const { provenance } = new SurvivorshipService().computeGoldenView(
      entityId,
      records,
      { existingProperties: deps.existingProperties ?? {}, pins }
    );
    // DW-363: every live record and pin was weighed, so the result replaces
    // the set; a field no live record covers any more loses its row.
    repo.replaceForEntity(
      entityId,
      provenance.map((p) => ({
        field: p.field,
        source: p.source,
        confidence: p.confidence,
        set_at: p.setAt,
      }))
    );
    return true;
  } catch (error) {
    logger.warn(
      'writeProvenanceFromMerge: survivorship delegation failed, falling back to GoldenRecordBuilder',
      {
        entityId,
        error: error instanceof Error ? error.message : String(error),
      }
    );
    return false;
  }
}

export function writeProvenanceFromMerge(
  repo: FieldProvenanceRepository,
  entityId: string,
  entities: Entity[],
  deps: WriteProvenanceFromMergeDeps = {}
): void {
  if (tryWriteProvenanceFromSurvivorship(repo, entityId, deps)) return;
  writeProvenanceFromGoldenRecordBuilder(repo, entityId, entities);
}
