// SPDX-License-Identifier: EUPL-1.2
/**
 * Fail-closed `FilterAst` → parameterised SQL (replica/architecture.md § Views
 * and filtering; contract AC-040..AC-046).
 *
 * The output is a boolean SQL expression over the alias `e` (the `entities`
 * row). Every value is bound as a parameter; only allowlisted column names
 * and fixed SQL fragments reach the SQL text.
 *
 * Fails closed: an unknown builtin, an unknown / archived / other-type
 * attribute, an operator the field type does not support, a value the codec
 * rejects, or a tree past the depth/leaf limit throws `ValidationError`. A
 * clause is never dropped (see the `query-builder-drops-unallowlisted-filters`
 * memory).
 *
 * Attribute clauses are one `EXISTS` / `NOT EXISTS` each over
 * `idx_eav_attr_text` / `idx_eav_attr_number`. `neq` and `is_empty` use
 * `NOT EXISTS`, so a record with no value matches them (AC-046).
 */
import { ValidationError } from '../../../utils/errors';
import { encodeAttributeValue } from './attributeCodec';
import {
  FilterNodeSchema,
  isFilterGroup,
  type FilterLeaf,
  type FilterNode,
  type FilterOperator,
} from './filterAst';
import type { AttributeDefinition } from './records.types';

export const MAX_FILTER_DEPTH = 3;
export const MAX_FILTER_LEAVES = 30;

export interface CompiledFilter {
  sql: string;
  params: unknown[];
}

export interface FilterContext {
  entity_type: string;
  /** Every definition for the entity type, archived ones included. */
  attributes: readonly AttributeDefinition[];
}

type BuiltinKind = 'id' | 'text' | 'date';

/** Allowlisted `entities` columns (AC-042). Real columns only — no json_extract. */
export const BUILTIN_COLUMNS: Readonly<Record<string, BuiltinKind>> = {
  id: 'id',
  name: 'text',
  created_at: 'date',
  updated_at: 'date',
  last_interaction_at: 'date',
};

const OPERATORS_BY_TYPE: Readonly<Record<string, readonly FilterOperator[]>> = {
  text: ['eq', 'neq', 'in', 'contains', 'is_empty', 'not_empty'],
  number: ['eq', 'neq', 'in', 'lt', 'gt', 'is_empty', 'not_empty'],
  select: ['eq', 'neq', 'in', 'is_empty', 'not_empty'],
  date: ['eq', 'neq', 'in', 'lt', 'gt', 'is_empty', 'not_empty'],
  'builtin:text': ['eq', 'neq', 'in', 'contains', 'is_empty', 'not_empty'],
  'builtin:date': ['lt', 'gt', 'is_empty', 'not_empty'],
  // `id` exists so a page of rows can fetch its own values (eq / in only).
  'builtin:id': ['eq', 'in'],
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/;
const ISO_ZONE = /(?:Z|[+-]\d{2}:\d{2})$/;

/** `YYYY-MM-DD`, optionally `THH:MM[:SS[.sss]]` with an optional `Z` or `±HH:MM`. */
function isIsoDateOrInstant(value: string): boolean {
  const sep = value.indexOf('T');
  if (sep === -1) return ISO_DATE.test(value);
  if (!ISO_DATE.test(value.slice(0, sep))) return false;
  const time = value.slice(sep + 1);
  const zone = ISO_ZONE.exec(time);
  return ISO_TIME.test(zone ? time.slice(0, zone.index) : time);
}

function reject(message: string, details: Record<string, unknown> = {}): never {
  throw new ValidationError(`Invalid filter: ${message}`, details);
}

function checkOperator(typeKey: string, operator: FilterOperator): void {
  if (!OPERATORS_BY_TYPE[typeKey]?.includes(operator)) {
    reject(`operator '${operator}' is not valid for this field`, {
      field_type: typeKey,
      operator,
    });
  }
}

function valuesFor(leaf: FilterLeaf): unknown[] {
  if (leaf.operator === 'in') {
    if (!Array.isArray(leaf.value) || leaf.value.length === 0) {
      reject("'in' needs a non-empty array");
    }
    if (leaf.value.length > 100) reject("'in' accepts at most 100 values");
    return leaf.value;
  }
  if (leaf.value === undefined || leaf.value === null) {
    reject(`operator '${leaf.operator}' needs a value`);
  }
  return [leaf.value];
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

function compileBuiltinDate(column: string, leaf: FilterLeaf): CompiledFilter {
  const [value] = valuesFor(leaf);
  const valid =
    typeof value === 'string' &&
    isIsoDateOrInstant(value) &&
    !Number.isNaN(Date.parse(value));
  if (!valid) reject('expected an ISO-8601 date or instant');
  const cmp = leaf.operator === 'lt' ? '<' : '>';
  return { sql: `julianday(${column}) ${cmp} julianday(?)`, params: [value] };
}

function compileBuiltinText(column: string, leaf: FilterLeaf): CompiledFilter {
  const values = valuesFor(leaf);
  for (const value of values) {
    if (typeof value !== 'string') reject('expected a string value');
  }
  switch (leaf.operator) {
    case 'eq':
      return { sql: `${column} = ?`, params: values };
    case 'neq':
      return { sql: `(${column} IS NULL OR ${column} <> ?)`, params: values };
    case 'in':
      return {
        sql: `${column} IN (${placeholders(values.length)})`,
        params: values,
      };
    default: {
      const needle = (values[0] as string).trim();
      if (needle === '') reject("'contains' needs a non-blank value");
      return {
        sql: `instr(lower(COALESCE(${column}, '')), lower(?)) > 0`,
        params: [needle],
      };
    }
  }
}

function compileBuiltin(
  leaf: FilterLeaf & { field: { kind: 'builtin' } }
): CompiledFilter {
  const name = leaf.field.name;
  const kind = Object.hasOwn(BUILTIN_COLUMNS, name)
    ? BUILTIN_COLUMNS[name]
    : undefined;
  if (!kind) reject(`unknown builtin field '${name}'`, { name });
  checkOperator(`builtin:${kind}`, leaf.operator);
  const column = `e.${name}`;

  if (leaf.operator === 'is_empty') {
    return { sql: `(${column} IS NULL OR trim(${column}) = '')`, params: [] };
  }
  if (leaf.operator === 'not_empty') {
    return {
      sql: `(${column} IS NOT NULL AND trim(${column}) <> '')`,
      params: [],
    };
  }
  return kind === 'date'
    ? compileBuiltinDate(column, leaf)
    : compileBuiltinText(column, leaf);
}

function resolveAttribute(
  attribute_id: string,
  ctx: FilterContext
): AttributeDefinition {
  const attr = ctx.attributes.find((a) => a.id === attribute_id);
  const inScope =
    attr?.target_kind === 'entity' && attr.entity_type === ctx.entity_type;
  if (!attr || !inScope) {
    reject('unknown attribute', { attribute_id });
  }
  if (attr.is_archived === 1) reject('archived attribute', { attribute_id });
  return attr;
}

/** Codec-encode one filter value; archived options stay filterable. */
function encodeFilterValue(
  attr: AttributeDefinition,
  raw: unknown
): string | number {
  const filterable = {
    id: attr.id,
    field_type: attr.field_type,
    options: attr.options.map((o) => ({ id: o.id, is_archived: 0 as const })),
  };
  const encoded = encodeAttributeValue(filterable, raw);
  if (encoded === null) reject('a filter value cannot be empty');
  return attr.field_type === 'number'
    ? (encoded.value_number as number)
    : (encoded.value_text as string);
}

function compileAttr(
  leaf: FilterLeaf & { field: { kind: 'attr' } },
  ctx: FilterContext
): CompiledFilter {
  const attr = resolveAttribute(leaf.field.attribute_id, ctx);
  checkOperator(attr.field_type, leaf.operator);
  const column =
    attr.field_type === 'number' ? 'v.value_number' : 'v.value_text';
  const base =
    'SELECT 1 FROM entity_attribute_values v WHERE v.entity_id = e.id AND v.attribute_id = ?';

  if (leaf.operator === 'is_empty') {
    return { sql: `NOT EXISTS (${base})`, params: [attr.id] };
  }
  if (leaf.operator === 'not_empty') {
    return { sql: `EXISTS (${base})`, params: [attr.id] };
  }

  if (leaf.operator === 'contains') {
    const [raw] = valuesFor(leaf);
    if (typeof raw !== 'string' || raw.trim() === '') {
      reject("'contains' needs a non-blank string");
    }
    return {
      sql: `EXISTS (${base} AND instr(lower(${column}), lower(?)) > 0)`,
      params: [attr.id, raw.trim()],
    };
  }

  const values = valuesFor(leaf).map((raw) => encodeFilterValue(attr, raw));
  switch (leaf.operator) {
    case 'eq':
      return {
        sql: `EXISTS (${base} AND ${column} = ?)`,
        params: [attr.id, ...values],
      };
    case 'neq':
      return {
        sql: `NOT EXISTS (${base} AND ${column} = ?)`,
        params: [attr.id, ...values],
      };
    case 'in':
      return {
        sql: `EXISTS (${base} AND ${column} IN (${placeholders(values.length)}))`,
        params: [attr.id, ...values],
      };
    default: {
      const cmp = leaf.operator === 'lt' ? '<' : '>';
      return {
        sql: `EXISTS (${base} AND ${column} ${cmp} ?)`,
        params: [attr.id, ...values],
      };
    }
  }
}

function compileNode(
  node: FilterNode,
  ctx: FilterContext,
  depth: number,
  budget: { leaves: number }
): CompiledFilter {
  if (isFilterGroup(node)) {
    if (depth > MAX_FILTER_DEPTH) {
      reject(`groups nest deeper than ${MAX_FILTER_DEPTH}`);
    }
    if (node.children.length === 0) {
      return { sql: node.op === 'and' ? '1' : '0', params: [] };
    }
    const parts = node.children.map((child) =>
      compileNode(child, ctx, depth + 1, budget)
    );
    const joiner = node.op === 'and' ? ' AND ' : ' OR ';
    return {
      sql: `(${parts.map((p) => p.sql).join(joiner)})`,
      params: parts.flatMap((p) => p.params),
    };
  }

  budget.leaves += 1;
  if (budget.leaves > MAX_FILTER_LEAVES) {
    reject(`more than ${MAX_FILTER_LEAVES} conditions`);
  }
  return node.field.kind === 'builtin'
    ? compileBuiltin(node as FilterLeaf & { field: { kind: 'builtin' } })
    : compileAttr(node as FilterLeaf & { field: { kind: 'attr' } }, ctx);
}

/**
 * Compile a filter (raw or already parsed) for `ctx.entity_type`. `null`
 * means "no filter" and compiles to `1`.
 */
export function compileFilter(
  raw: unknown,
  ctx: FilterContext
): CompiledFilter {
  if (raw === null || raw === undefined) return { sql: '1', params: [] };
  const parsed = FilterNodeSchema.safeParse(raw);
  if (!parsed.success) reject('malformed filter tree');
  return compileNode(parsed.data, ctx, 1, { leaves: 0 });
}
