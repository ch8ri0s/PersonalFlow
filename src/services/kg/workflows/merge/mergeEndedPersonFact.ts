// SPDX-License-Identifier: EUPL-1.2
import {
  isPersonRelationType,
  reversePersonRelationType,
} from '../../../../shared/relations/personRelationTypes';
import type {
  QueryRelationOptions,
  Relation,
} from '../../RelationshipService.types';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';

interface EndedFactReader {
  queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>>;
}

interface CurrentFactReader {
  relationExists(
    from: string,
    to: string,
    type: string
  ): Promise<ServiceResult<boolean>>;
}

/**
 * The current edge that already holds this fact on the merge target: the
 * same direction, else (person types only) the reverse direction under the
 * symmetric type or the inverse (`reports_to`↔`manages`).
 */
export async function findExistingFact(
  relationshipService: CurrentFactReader,
  fromId: string,
  toId: string,
  type: string
): Promise<{ fromId: string; toId: string; type: string } | null> {
  const same = await relationshipService.relationExists(fromId, toId, type);
  if (same.data) return { fromId, toId, type };

  const reverseType = isPersonRelationType(type)
    ? reversePersonRelationType(type)
    : null;
  if (!reverseType) return null;
  const reverse = await relationshipService.relationExists(
    toId,
    fromId,
    reverseType
  );
  return reverse.data
    ? { fromId: toId, toId: fromId, type: reverseType }
    : null;
}

/**
 * True when the merge target holds this person fact as an ENDED row (same
 * direction, or the reverse/inverse). The duplicate rule refuses re-creating
 * an ended fact (Story 95.2), so a merge transfer keeps the ended row and
 * drops the source edge instead of failing — and rolling back — the merge.
 * Current rows are found earlier by `findExistingFact`.
 */
export async function holdsEndedPersonFact(
  relationshipService: EndedFactReader,
  fromId: string,
  toId: string,
  type: string
): Promise<boolean> {
  if (!isPersonRelationType(type)) return false;
  const reverseType = reversePersonRelationType(type);
  const legs: Array<[string, string, string]> = [[fromId, toId, type]];
  if (reverseType) legs.push([toId, fromId, reverseType]);
  for (const [from, to, legType] of legs) {
    const result = await relationshipService.queryRelations({
      from_entity_id: from,
      to_entity_id: to,
      relation_type: legType,
      includeEnded: true,
    });
    if (!result.success) {
      throw new Error(
        `Failed to check ended ${legType} on merge target: ${result.error ?? 'unknown error'}`
      );
    }
    if ((result.data ?? []).length > 0) return true;
  }
  return false;
}
