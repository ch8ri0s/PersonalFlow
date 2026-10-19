// SPDX-License-Identifier: EUPL-1.2
/**
 * RecordsQueryService — `kg:records:query`: a page of current Contacts for a
 * view config, with their custom values decoded (contract AC-050).
 *
 * The filter goes through the fail-closed `FilterCompiler`; sorts accept the
 * same builtin allowlist and live attributes, and fail closed the same way.
 */
import { ValidationError } from '../../../utils/errors';
import type { AttributeDefinitionRepository } from '../../../repositories/AttributeDefinitionRepository';
import type { EntityAttributeValueRepository } from '../../../repositories/EntityAttributeValueRepository';
import type {
  RecordQueryRepository,
  RecordRow,
  SqlFragment,
} from '../../../repositories/RecordQueryRepository';
import { decodeAttributeValue } from './attributeCodec';
import { BUILTIN_COLUMNS, compileFilter } from './FilterCompiler';
import { ViewConfigSchema, type ViewSort } from './filterAst';
import type { AttributeDefinition, AttributeScalar } from './records.types';

export const MAX_PAGE_SIZE = 200;

export interface RecordsQueryInput {
  entity_type: string;
  view_config: unknown;
  limit: number;
  offset: number;
}

export interface RecordWithValues extends RecordRow {
  values: Record<string, AttributeScalar | null>;
}

export interface RecordsPage {
  rows: RecordWithValues[];
  total: number;
}

export interface RecordsQueryServiceDeps {
  definitions: AttributeDefinitionRepository;
  values: EntityAttributeValueRepository;
  records: RecordQueryRepository;
}

const DEFAULT_ORDER = 'e.name COLLATE NOCASE ASC, e.id ASC';

function liveAttribute(
  attributes: readonly AttributeDefinition[],
  attribute_id: string
): AttributeDefinition {
  const attr = attributes.find((a) => a.id === attribute_id);
  if (!attr || attr.is_archived === 1) {
    throw new ValidationError('Invalid sort: unknown attribute', {
      attribute_id,
    });
  }
  return attr;
}

function compileSorts(
  sorts: readonly ViewSort[],
  attributes: readonly AttributeDefinition[]
): SqlFragment {
  const parts: string[] = [];
  const params: unknown[] = [];
  for (const sort of sorts) {
    const direction = sort.direction === 'desc' ? 'DESC' : 'ASC';
    if (sort.field.kind === 'builtin') {
      const name = sort.field.name;
      if (!Object.hasOwn(BUILTIN_COLUMNS, name)) {
        throw new ValidationError('Invalid sort: unknown builtin field', {
          name,
        });
      }
      const collate = BUILTIN_COLUMNS[name] === 'text' ? ' COLLATE NOCASE' : '';
      parts.push(`e.${name}${collate} ${direction}`);
    } else {
      const attr = liveAttribute(attributes, sort.field.attribute_id);
      const column =
        attr.field_type === 'number' ? 'value_number' : 'value_text';
      // NULLs (no value) sort last in both directions.
      const sub = `(SELECT v.${column} FROM entity_attribute_values v WHERE v.entity_id = e.id AND v.attribute_id = ?)`;
      parts.push(`${sub} IS NULL ASC, ${sub} ${direction}`);
      params.push(attr.id, attr.id);
    }
  }
  parts.push(DEFAULT_ORDER);
  return { sql: parts.join(', '), params };
}

export class RecordsQueryService {
  constructor(private readonly deps: RecordsQueryServiceDeps) {}

  query(input: RecordsQueryInput): RecordsPage {
    if (input.entity_type !== 'Contact') {
      throw new ValidationError('Only Contact records can be queried yet');
    }
    const parsed = ViewConfigSchema.safeParse(input.view_config ?? {});
    if (!parsed.success) {
      throw new ValidationError('Invalid view config');
    }
    const attributes = this.deps.definitions.listByEntityType(
      input.entity_type,
      true
    );
    const where = compileFilter(parsed.data.filter, {
      entity_type: input.entity_type,
      attributes,
    });
    const order = compileSorts(parsed.data.sorts, attributes);
    const page = this.deps.records.page({
      entity_type: input.entity_type,
      where,
      order,
      limit: Math.min(Math.max(1, input.limit), MAX_PAGE_SIZE),
      offset: Math.max(0, input.offset),
    });

    const byId = new Map(attributes.map((a) => [a.id, a]));
    const values = new Map<string, Record<string, AttributeScalar | null>>();
    for (const stored of this.deps.values.listForEntities(
      page.rows.map((r) => r.id)
    )) {
      const attr = byId.get(stored.attribute_id);
      if (!attr) continue;
      const bucket = values.get(stored.entity_id) ?? {};
      bucket[stored.attribute_id] = decodeAttributeValue(attr, stored);
      values.set(stored.entity_id, bucket);
    }
    return {
      rows: page.rows.map((row) => ({
        ...row,
        values: values.get(row.id) ?? {},
      })),
      total: page.total,
    };
  }
}
