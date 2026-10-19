// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeDefinitionRepository — `attribute_definitions` + `attribute_options`
 * (ADR-0047 decision 1, typed records slice 1a).
 *
 * Synchronous `prepare(...).run/all`, snake_case rows. No try/catch: writes
 * run inside the attribute service's transaction and must propagate.
 * Entity-scoped definitions only in this slice; list-scoped rows are a later
 * slice's concern.
 *
 * @module repositories/AttributeDefinitionRepository
 */
import type { IDatabaseAccess } from '../types/IDatabaseAccess';
import type {
  AttributeDefinition,
  AttributeOption,
  FieldType,
} from '../services/kg/records/records.types';

export interface NewAttributeDefinitionRow {
  id: string;
  entity_type: string;
  api_slug: string;
  title: string;
  description: string | null;
  field_type: FieldType;
  config: Record<string, unknown>;
  position: number;
  created_at: number;
}

export interface NewAttributeOptionRow {
  id: string;
  attribute_id: string;
  title: string;
  color: string;
  position: number;
  created_at: number;
}

export interface AttributeOptionPatch {
  title?: string;
  color?: string;
  position?: number;
}

type DefinitionRow = Omit<AttributeDefinition, 'config' | 'options'> & {
  config: string;
};

const DEFINITION_COLUMNS = `id, target_kind, entity_type, list_id, api_slug, title,
  description, field_type, is_required, is_archived, config, position,
  created_at, updated_at`;

const OPTION_COLUMNS = `id, attribute_id, title, color, position, is_archived, created_at`;

function parseConfig(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export class AttributeDefinitionRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  insertDefinition(row: NewAttributeDefinitionRow): void {
    this.db
      .prepare(
        `INSERT INTO attribute_definitions
           (id, target_kind, entity_type, list_id, api_slug, title, description,
            field_type, config, position, created_at, updated_at)
         VALUES (?, 'entity', ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.entity_type,
        row.api_slug,
        row.title,
        row.description,
        row.field_type,
        JSON.stringify(row.config),
        row.position,
        row.created_at,
        row.created_at
      );
  }

  insertOption(row: NewAttributeOptionRow): void {
    this.db
      .prepare(
        `INSERT INTO attribute_options (id, attribute_id, title, color, position, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.attribute_id,
        row.title,
        row.color,
        row.position,
        row.created_at
      );
  }

  updateOption(id: string, patch: AttributeOptionPatch): void {
    this.db
      .prepare(
        `UPDATE attribute_options SET
           title = COALESCE(?, title),
           color = COALESCE(?, color),
           position = COALESCE(?, position)
         WHERE id = ?`
      )
      .run(
        patch.title ?? null,
        patch.color ?? null,
        patch.position ?? null,
        id
      );
  }

  findOption(id: string): AttributeOption | null {
    const rows: AttributeOption[] = this.db
      .prepare(`SELECT ${OPTION_COLUMNS} FROM attribute_options WHERE id = ?`)
      .all(id);
    return rows[0] ?? null;
  }

  findById(id: string): AttributeDefinition | null {
    const rows: DefinitionRow[] = this.db
      .prepare(
        `SELECT ${DEFINITION_COLUMNS} FROM attribute_definitions WHERE id = ?`
      )
      .all(id);
    const row = rows[0];
    return row ? this.withOptions([row])[0] : null;
  }

  listByEntityType(
    entity_type: string,
    include_archived: boolean
  ): AttributeDefinition[] {
    const rows: DefinitionRow[] = this.db
      .prepare(
        `SELECT ${DEFINITION_COLUMNS} FROM attribute_definitions
         WHERE target_kind = 'entity' AND entity_type = ?
           AND (? = 1 OR is_archived = 0)
         ORDER BY position, created_at, id`
      )
      .all(entity_type, include_archived ? 1 : 0);
    return this.withOptions(rows);
  }

  slugExists(entity_type: string, api_slug: string): boolean {
    const rows: unknown[] = this.db
      .prepare(
        `SELECT 1 FROM attribute_definitions
         WHERE target_kind = 'entity' AND entity_type = ? AND api_slug = ?`
      )
      .all(entity_type, api_slug);
    return rows.length > 0;
  }

  nextPosition(entity_type: string): number {
    const rows: { next: number }[] = this.db
      .prepare(
        `SELECT COALESCE(MAX(position) + 1, 0) AS next FROM attribute_definitions
         WHERE target_kind = 'entity' AND entity_type = ?`
      )
      .all(entity_type);
    return rows[0].next;
  }

  nextOptionPosition(attribute_id: string): number {
    const rows: { next: number }[] = this.db
      .prepare(
        `SELECT COALESCE(MAX(position) + 1, 0) AS next FROM attribute_options
         WHERE attribute_id = ?`
      )
      .all(attribute_id);
    return rows[0].next;
  }

  private withOptions(rows: DefinitionRow[]): AttributeDefinition[] {
    if (rows.length === 0) return [];
    const options: AttributeOption[] = this.db
      .prepare(
        `SELECT ${OPTION_COLUMNS} FROM attribute_options
         WHERE attribute_id IN (SELECT value FROM json_each(?))
         ORDER BY position, created_at, id`
      )
      .all(JSON.stringify(rows.map((r) => r.id)));
    return rows.map((row) => ({
      ...row,
      config: parseConfig(row.config),
      options: options.filter((o) => o.attribute_id === row.id),
    }));
  }
}
