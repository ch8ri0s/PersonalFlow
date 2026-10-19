// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedViewRepository — `saved_views` (typed records slice 1a).
 *
 * Entity-scoped table views only in this slice. `config` is validated by the
 * Zod `ViewConfig` in `SavedViewService` before it reaches this repository.
 *
 * @module repositories/SavedViewRepository
 */
import type { IDatabaseAccess } from '../types/IDatabaseAccess';

export interface SavedView {
  id: string;
  scope_kind: 'entity' | 'list';
  entity_type: string | null;
  list_id: string | null;
  name: string;
  view_type: 'table' | 'kanban';
  config: Record<string, unknown>;
  position: number;
  is_default: 0 | 1;
  created_at: number;
  updated_at: number;
}

export interface NewSavedViewRow {
  id: string;
  entity_type: string;
  name: string;
  config: Record<string, unknown>;
  position: number;
  created_at: number;
}

export interface SavedViewPatch {
  name?: string;
  config?: Record<string, unknown>;
  updated_at: number;
}

type ViewRow = Omit<SavedView, 'config'> & { config: string };

const COLUMNS = `id, scope_kind, entity_type, list_id, name, view_type, config,
  position, is_default, created_at, updated_at`;

function toView(row: ViewRow): SavedView {
  let config: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(row.config);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      config = parsed as Record<string, unknown>;
    }
  } catch {
    // A malformed row reads as an empty config; the service re-validates.
  }
  return { ...row, config };
}

export class SavedViewRepository {
  constructor(private readonly db: IDatabaseAccess) {}

  insert(row: NewSavedViewRow): void {
    this.db
      .prepare(
        `INSERT INTO saved_views
           (id, scope_kind, entity_type, list_id, name, view_type, config,
            position, is_default, created_at, updated_at)
         VALUES (?, 'entity', ?, NULL, ?, 'table', ?, ?, 0, ?, ?)`
      )
      .run(
        row.id,
        row.entity_type,
        row.name,
        JSON.stringify(row.config),
        row.position,
        row.created_at,
        row.created_at
      );
  }

  update(id: string, patch: SavedViewPatch): void {
    this.db
      .prepare(
        `UPDATE saved_views SET
           name = COALESCE(?, name),
           config = COALESCE(?, config),
           updated_at = ?
         WHERE id = ?`
      )
      .run(
        patch.name ?? null,
        patch.config === undefined ? null : JSON.stringify(patch.config),
        patch.updated_at,
        id
      );
  }

  findById(id: string): SavedView | null {
    const rows: ViewRow[] = this.db
      .prepare(`SELECT ${COLUMNS} FROM saved_views WHERE id = ?`)
      .all(id);
    return rows[0] ? toView(rows[0]) : null;
  }

  listByEntityType(entity_type: string): SavedView[] {
    const rows: ViewRow[] = this.db
      .prepare(
        `SELECT ${COLUMNS} FROM saved_views
         WHERE scope_kind = 'entity' AND entity_type = ?
         ORDER BY position, created_at, id`
      )
      .all(entity_type);
    return rows.map(toView);
  }

  nextPosition(entity_type: string): number {
    const rows: { next: number }[] = this.db
      .prepare(
        `SELECT COALESCE(MAX(position) + 1, 0) AS next FROM saved_views
         WHERE scope_kind = 'entity' AND entity_type = ?`
      )
      .all(entity_type);
    return rows[0].next;
  }
}
