// SPDX-License-Identifier: EUPL-1.2
import type { MergeFieldSelections } from '../../../../types/merge';

/**
 * Map N-way UI picks to a properties patch. The N-way form only exposes
 * name/company; emails/phones/meetings are transferred separately.
 */
export function buildFieldUpdateData(
  selections: MergeFieldSelections
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (selections.first_name) data.first_name = selections.first_name;
  if (selections.last_name) data.last_name = selections.last_name;
  if (selections.company_id !== undefined)
    data.company_id = selections.company_id;
  return data;
}

/**
 * Overlay the user's field picks onto already-filled properties so
 * explicit choices (including `company_id: null`) win over survivorship.
 */
export function overlayFieldSelections(
  filledProperties: Record<string, unknown>,
  fieldUpdateData: Record<string, unknown>
): Record<string, unknown> {
  return { ...filledProperties, ...fieldUpdateData };
}

/** The scalar contact-method properties and where their values live. */
const PRIMARY_METHODS = [
  {
    property: 'email',
    list: 'emails',
    field: 'address',
    relation: 'has_email',
    selection: 'selected_email_ids',
  },
  {
    property: 'phone',
    list: 'phones',
    field: 'number',
    relation: 'has_phone',
    selection: 'selected_phone_ids',
  },
] as const;

/** A `emails` / `phones` list element's value: a string or `{ address | number | value }`. */
function listElementValue(element: unknown, field: string): string | null {
  if (typeof element === 'string') return element;
  if (!element || typeof element !== 'object') return null;
  const record = element as Record<string, unknown>;
  const value = record[field] ?? record.value;
  return typeof value === 'string' ? value : null;
}

type MethodProperty = (typeof PRIMARY_METHODS)[number]['property'];

function sameMethodValue(property: MethodProperty, a: string, b: string) {
  if (property === 'email') {
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  }
  const digits = (value: string) => value.replaceAll(/[^\d+]/g, '');
  return digits(a) === digits(b);
}

/**
 * The Email / Phone entities of the merge candidates the user did NOT tick:
 * the ones `mergeRelationsSelectively` drops. Read before the merge writes.
 */
export async function collectUnselectedMethodIds(options: {
  entityIds: readonly string[];
  selections: MergeFieldSelections;
  getOutgoingRelations: (
    entityId: string
  ) => Promise<Array<{ relation_type: string; to_entity_id: string }>>;
}): Promise<Record<MethodProperty, string[]>> {
  const dropped: Record<MethodProperty, string[]> = { email: [], phone: [] };
  for (const entityId of options.entityIds) {
    for (const relation of await options.getOutgoingRelations(entityId)) {
      const method = PRIMARY_METHODS.find(
        (m) => m.relation === relation.relation_type
      );
      if (!method) continue;
      const selected = options.selections[method.selection] ?? [];
      if (!selected.includes(relation.to_entity_id)) {
        dropped[method.property].push(relation.to_entity_id);
      }
    }
  }
  return dropped;
}

/**
 * DW-1317: when the merged `email` / `phone` property is the value of an
 * Email / Phone entity the user unticked, point it at the first selected one
 * (null when none is selected), and drop such values from the `emails` /
 * `phones` lists, so the merged contact stops showing and matching on a
 * dropped address. A value with no unticked entity behind it (e.g. a
 * property-only email the dialog never offered) is left alone. Undo
 * restores the properties from the survivor's snapshot.
 */
export async function buildPrimaryMethodPatch(options: {
  properties: Record<string, unknown>;
  selections: MergeFieldSelections;
  droppedIds: Record<MethodProperty, string[]>;
  /** The `address` / `number` of an Email / Phone entity, or null. */
  readValue: (entityId: string, field: string) => Promise<string | null>;
}): Promise<Record<string, unknown>> {
  const patch: Record<string, unknown> = {};
  for (const method of PRIMARY_METHODS) {
    const valuesOf = async (ids: readonly string[]) => {
      const values: string[] = [];
      for (const id of ids) {
        const value = await options.readValue(id, method.field);
        if (value) values.push(value);
      }
      return values;
    };
    const droppedValues = await valuesOf(options.droppedIds[method.property]);
    if (droppedValues.length === 0) continue;
    const selectedValues = await valuesOf(
      options.selections[method.selection] ?? []
    );
    const matches = (values: string[], candidate: string) =>
      values.some((value) =>
        sameMethodValue(method.property, value, candidate)
      );
    /** Named an unticked entity, and no ticked one. */
    const isDropped = (candidate: string) =>
      matches(droppedValues, candidate) && !matches(selectedValues, candidate);

    const current = options.properties[method.property];
    if (typeof current === 'string' && current.trim() && isDropped(current)) {
      patch[method.property] = selectedValues[0] ?? null;
    }

    const list = options.properties[method.list];
    if (Array.isArray(list)) {
      const kept = list.filter((element) => {
        const value = listElementValue(element, method.field);
        return value === null || !isDropped(value);
      });
      if (kept.length !== list.length) patch[method.list] = kept;
    }
  }
  return patch;
}

/** A `readValue` for {@link buildPrimaryMethodPatch} over an entity reader. */
export function entityPropertyReader(entityService: {
  getEntity(id: string): Promise<{
    data?: { properties?: Record<string, unknown> | null } | null;
  }>;
}): (entityId: string, field: string) => Promise<string | null> {
  return async (entityId, field) => {
    const value = (await entityService.getEntity(entityId)).data?.properties?.[
      field
    ];
    return typeof value === 'string' ? value : null;
  };
}

/** A `getOutgoingRelations` for {@link collectUnselectedMethodIds}. */
export function outgoingRelationReader(relationshipService: {
  getEntityRelations(
    entityId: string,
    direction: 'outgoing'
  ): Promise<{
    success: boolean;
    error?: string;
    data?: Array<{ relation_type: string; to_entity_id: string }>;
  }>;
}): (
  entityId: string
) => Promise<Array<{ relation_type: string; to_entity_id: string }>> {
  return async (entityId) => {
    const result = await relationshipService.getEntityRelations(
      entityId,
      'outgoing'
    );
    if (!result.success) {
      throw new Error(
        `Failed to load relations of ${entityId} for merge: ${result.error ?? 'unknown error'}`
      );
    }
    return result.data ?? [];
  };
}

/**
 * DW-1317 wiring for `EntityMergeService.mergeWithFieldSelections`: the
 * primary email/phone patch for the merged properties, read before the
 * merge writes anything.
 */
export async function buildSelectionMethodPatch(options: {
  properties: Record<string, unknown>;
  selections: MergeFieldSelections;
  entityIds: readonly string[];
  entityService: Parameters<typeof entityPropertyReader>[0];
  relationshipService: Parameters<typeof outgoingRelationReader>[0];
}): Promise<Record<string, unknown>> {
  return buildPrimaryMethodPatch({
    properties: options.properties,
    selections: options.selections,
    droppedIds: await collectUnselectedMethodIds({
      entityIds: options.entityIds,
      selections: options.selections,
      getOutgoingRelations: outgoingRelationReader(options.relationshipService),
    }),
    readValue: entityPropertyReader(options.entityService),
  });
}

/**
 * The N-way merge's property write: survivorship-filled properties, then the
 * user's name/company picks, then the DW-1317 primary email/phone patch.
 * `fieldUpdateData` (the explicit picks) is what merge history records.
 */
export async function buildSelectionUpdateData(options: {
  filled: Record<string, unknown>;
  selections: MergeFieldSelections;
  entityIds: readonly string[];
  entityService: Parameters<typeof entityPropertyReader>[0];
  relationshipService: Parameters<typeof outgoingRelationReader>[0];
}): Promise<{
  fieldUpdateData: Record<string, unknown>;
  updateData: Record<string, unknown>;
}> {
  const fieldUpdateData = buildFieldUpdateData(options.selections);
  const methodPatch = await buildSelectionMethodPatch({
    properties: options.filled,
    selections: options.selections,
    entityIds: options.entityIds,
    entityService: options.entityService,
    relationshipService: options.relationshipService,
  });
  return {
    fieldUpdateData,
    updateData: overlayFieldSelections(options.filled, {
      ...fieldUpdateData,
      ...methodPatch,
    }),
  };
}
