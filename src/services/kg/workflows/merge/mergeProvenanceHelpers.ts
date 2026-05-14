// SPDX-License-Identifier: EUPL-1.2
import type { Entity } from '../../EntityService.types';
import type { FieldProvenanceRepository } from '../../../../repositories/FieldProvenanceRepository';
import { toMergeSource } from '../../../../types/merge-source';

export function writeProvenanceFromMerge(
  repo: FieldProvenanceRepository,
  entityId: string,
  entities: Entity[],
  mergedProperties: Record<string, unknown>
): void {
  const setAt = Date.now();
  repo.upsertBatch(
    entityId,
    Object.entries(mergedProperties).map(([field, mergedValue]) => {
      const serialized = JSON.stringify(mergedValue);
      const contributors = entities.filter(
        (e) => field in (e.properties ?? {})
      );
      const agreeing = contributors.filter(
        (e) => JSON.stringify(e.properties?.[field]) === serialized
      );
      const sourceEntity = agreeing[0] ?? entities[0];
      return {
        field,
        source: toMergeSource(sourceEntity?.source),
        confidence:
          contributors.length > 0 ? agreeing.length / contributors.length : 1.0,
        set_at: setAt,
      };
    })
  );
}
