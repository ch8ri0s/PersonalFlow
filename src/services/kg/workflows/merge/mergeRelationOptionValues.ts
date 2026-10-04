// SPDX-License-Identifier: EUPL-1.2
/**
 * N-way merge option values for has_email / has_phone / has_meeting_id.
 *
 * Production stores the address/number on the Email/Phone/MeetingID entity
 * (`properties.address` / `.number` / `.meeting_id`). Relation properties
 * are flags (`is_primary`, `type`). The option builder used to read
 * `relation.properties.value`, which production never writes, so auto-select
 * was `[]` and selective merge deleted every loser method.
 */

const METHOD_RELATION_TYPES = new Set([
  'has_email',
  'has_phone',
  'has_meeting_id',
]);

export interface StampableRelation {
  to_entity_id: string;
  relation_type: string;
  properties?: {
    value?: string;
    type?: string;
    is_primary?: boolean;
  };
}

export function isMethodRelationType(relationType: string): boolean {
  return METHOD_RELATION_TYPES.has(relationType);
}

/** Display value from the target Email/Phone/MeetingID entity. */
export function displayValueFromTargetProperties(
  relationType: string,
  targetProperties: Record<string, unknown> | undefined
): string {
  if (!targetProperties) return '';
  switch (relationType) {
    case 'has_email':
      return String(targetProperties.address ?? '').trim();
    case 'has_phone':
      return String(targetProperties.number ?? '').trim();
    case 'has_meeting_id':
      return String(
        targetProperties.meeting_id ?? targetProperties.value ?? ''
      ).trim();
    default:
      return '';
  }
}

/**
 * Copy the target-entity display value onto `relation.properties.value`
 * so `generateRelationOptions` / `entityToMergeCandidate` can see it.
 * Leaves an already-populated `value` alone (tests + legacy snapshots).
 */
export function stampRelationDisplayValues(
  relations: StampableRelation[],
  targetPropertiesById: Map<string, Record<string, unknown>>
): void {
  for (const relation of relations) {
    if (!isMethodRelationType(relation.relation_type)) continue;
    const existing =
      typeof relation.properties?.value === 'string'
        ? relation.properties.value.trim()
        : '';
    if (existing) continue;
    const value = displayValueFromTargetProperties(
      relation.relation_type,
      targetPropertiesById.get(relation.to_entity_id)
    );
    if (!value) continue;
    relation.properties = { ...relation.properties, value };
  }
}

/** Narrow lookup used by the merge-candidate handler — matches EntityService. */
export type MethodEntityLookup = (id: string) => Promise<
  | {
      success: boolean;
      data?: { properties?: Record<string, unknown> | null } | null;
    }
  | undefined
>;

export async function loadMethodTargetProperties(
  relations: StampableRelation[],
  getEntity: MethodEntityLookup
): Promise<Map<string, Record<string, unknown>>> {
  const targetIds = [
    ...new Set(
      relations
        .filter((relation) => isMethodRelationType(relation.relation_type))
        .map((relation) => relation.to_entity_id)
    ),
  ];
  const propertiesById = new Map<string, Record<string, unknown>>();
  for (const id of targetIds) {
    const result = await getEntity(id);
    const properties = result?.success ? result.data?.properties : undefined;
    if (
      properties &&
      typeof properties === 'object' &&
      !Array.isArray(properties)
    ) {
      propertiesById.set(id, properties);
    }
  }
  return propertiesById;
}
