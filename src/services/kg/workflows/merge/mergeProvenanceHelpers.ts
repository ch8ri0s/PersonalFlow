// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';
import {
  GoldenRecordBuilder,
  type MergeCandidate,
  type RecordSource,
} from '../deduplication/merge/GoldenRecordBuilder';
import type { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import { toMergeSource } from '../../../../types/merge-source';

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

export function writeProvenanceFromMerge(
  repo: FieldProvenanceRepository,
  entityId: string,
  entities: Entity[]
): void {
  const goldenResult = new GoldenRecordBuilder().build(
    entitiesToMergeCandidates(entities)
  );
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const setAt = Date.now();
  repo.upsertBatch(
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
