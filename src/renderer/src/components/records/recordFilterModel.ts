// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure model behind the minimal filter builder (typed records slice 1b).
 *
 * A builder row is `{field, operator, value}` where `field` is an attribute
 * id or `NAME_FIELD`. Rows convert to the camelCase `FilterAst` the
 * `kg:records:query` / `kg:view:*` channels accept, and back. The operator
 * lists mirror the backend's fail-closed compiler, so the UI never offers a
 * combination the compiler rejects.
 */
import type {
  AttributeDefinitionRecord,
  FilterLeafInput,
  FilterNodeInput,
  FilterOperator,
  RecordFieldType,
} from '../../ipc/operations/recordsOperations';

/** Builder field id for the builtin contact name. */
export const NAME_FIELD = '__name__';

export type BuilderFieldType = RecordFieldType | 'name';
export type MatchMode = 'and' | 'or';

export interface FilterCondition {
  id: string;
  field: string;
  operator: FilterOperator;
  value: string;
}

const OPERATORS: Readonly<Record<BuilderFieldType, readonly FilterOperator[]>> =
  {
    select: ['eq', 'neq', 'is_empty', 'not_empty'],
    text: ['eq', 'neq', 'contains', 'is_empty', 'not_empty'],
    name: ['eq', 'neq', 'contains', 'is_empty', 'not_empty'],
    number: ['eq', 'neq', 'lt', 'gt', 'is_empty', 'not_empty'],
    date: ['eq', 'neq', 'lt', 'gt', 'is_empty', 'not_empty'],
  };

export function operatorsFor(type: BuilderFieldType): FilterOperator[] {
  return [...OPERATORS[type]];
}

export function needsValue(operator: FilterOperator): boolean {
  return operator !== 'is_empty' && operator !== 'not_empty';
}

export function fieldTypeOf(
  field: string,
  attributes: readonly AttributeDefinitionRecord[]
): BuilderFieldType | null {
  if (field === NAME_FIELD) return 'name';
  return attributes.find((a) => a.id === field)?.fieldType ?? null;
}

function toLeaf(
  condition: FilterCondition,
  attributes: readonly AttributeDefinitionRecord[]
): FilterLeafInput | null {
  const type = fieldTypeOf(condition.field, attributes);
  if (!type || !OPERATORS[type].includes(condition.operator)) return null;
  const field: FilterLeafInput['field'] =
    type === 'name'
      ? { kind: 'builtin', name: 'name' }
      : { kind: 'attr', attributeId: condition.field };
  if (!needsValue(condition.operator)) {
    return { field, operator: condition.operator };
  }
  const raw = condition.value.trim();
  if (raw === '') return null;
  if (type !== 'number')
    return { field, operator: condition.operator, value: raw };
  const value = Number(raw);
  return Number.isFinite(value)
    ? { field, operator: condition.operator, value }
    : null;
}

/** Rows → FilterAst; unfinished or invalid rows are left out. */
export function toFilterNode(
  conditions: readonly FilterCondition[],
  match: MatchMode,
  attributes: readonly AttributeDefinitionRecord[]
): FilterNodeInput | null {
  const children = conditions
    .map((c) => toLeaf(c, attributes))
    .filter((leaf): leaf is FilterLeafInput => leaf !== null);
  return children.length === 0 ? null : { op: match, children };
}

function newId(): string {
  return globalThis.crypto.randomUUID();
}

function fromLeaf(leaf: FilterLeafInput): FilterCondition {
  const field =
    leaf.field.kind === 'builtin' ? NAME_FIELD : leaf.field.attributeId;
  const value =
    leaf.value === undefined || leaf.value === null ? '' : String(leaf.value);
  return { id: newId(), field, operator: leaf.operator, value };
}

/** FilterAst (as saved in a view) → rows. Nested groups are flattened one level. */
export function fromFilterNode(node: FilterNodeInput | null | undefined): {
  match: MatchMode;
  conditions: FilterCondition[];
} {
  if (!node) return { match: 'and', conditions: [] };
  if (!('op' in node)) return { match: 'and', conditions: [fromLeaf(node)] };
  const leaves = node.children.filter(
    (child): child is FilterLeafInput => !('op' in child)
  );
  return { match: node.op, conditions: leaves.map(fromLeaf) };
}

export function emptyCondition(
  attributes: readonly AttributeDefinitionRecord[]
): FilterCondition {
  const field = attributes[0]?.id ?? NAME_FIELD;
  return { id: newId(), field, operator: 'eq', value: '' };
}
