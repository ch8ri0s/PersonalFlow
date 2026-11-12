// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity kinds and relation types that live in the graph tables but must never
 * surface in graph views, path finding, dedup candidates or global search
 * (M9: tasks). One list, so every surface excludes the same things.
 *
 * Plain constants (no service imports) so repositories can use them without
 * inverting the layer order.
 */

/** Entity kinds hidden from graph views, path finding, dedup and global search. */
export const HIDDEN_ENTITY_TYPES = ['Task'] as const;

/** Relation types hidden from graph views, path finding and network stats. */
export const HIDDEN_RELATION_TYPES = ['task_for'] as const;

const quoted = (values: readonly string[]): string =>
  values.map((v) => `'${v.replaceAll("'", "''")}'`).join(', ');

/** `col NOT IN ('task_for')` for a relation_type column reference. */
export function visibleRelationTypeSql(column = 'relation_type'): string {
  return `${column} NOT IN (${quoted(HIDDEN_RELATION_TYPES)})`;
}

/** `col NOT IN ('Task')` for an entities.type column reference. */
export function visibleEntityTypeSql(column = 'type'): string {
  return `${column} NOT IN (${quoted(HIDDEN_ENTITY_TYPES)})`;
}

export function isHiddenRelationType(type: string | null | undefined): boolean {
  return (
    type !== null &&
    type !== undefined &&
    (HIDDEN_RELATION_TYPES as readonly string[]).includes(type)
  );
}

export function isHiddenEntityType(type: string | null | undefined): boolean {
  return (
    type !== null &&
    type !== undefined &&
    (HIDDEN_ENTITY_TYPES as readonly string[]).includes(type)
  );
}

/** Drop hidden relations from a list (works on any `{ relation_type }` row). */
export function withoutHiddenRelations<T extends { relation_type?: string }>(
  relations: T[]
): T[] {
  return relations.filter((r) => !isHiddenRelationType(r.relation_type));
}
