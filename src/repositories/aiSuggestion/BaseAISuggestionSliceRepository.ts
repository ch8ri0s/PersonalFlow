// SPDX-License-Identifier: EUPL-1.2
/**
 * Base class for sliced AI suggestion sub-repositories that don't own the
 * full CRUD lifecycle. Implements the six abstract members of
 * `BaseRepository<AISuggestionRow, CreateSuggestionInput, Partial<AISuggestionRow>>`
 * (`create`, `createMany`, `findById`, `findByIds`, `update`, `delete`)
 * as throw-stubs — unreachable in practice because the facade always
 * routes such calls to `AISuggestionCRUDRepository`. Centralizing the
 * stubs removes ~40 lines of duplicated boilerplate per slice.
 *
 * Also hosts two shared helpers (`toEntity`, `safeParseJson`) that the
 * CRUD, Query, and Audit slices all need.
 *
 * `AISuggestionCRUDRepository` continues to extend `BaseRepository`
 * directly because it actually implements the six methods.
 */

import { BaseRepository } from '../BaseRepository';
import { logger } from '../../utils/logger';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from './AISuggestion.types';

const NOT_SUPPORTED =
  'not supported on this sub-repository — call via AISuggestionRepositoryFacade';

export abstract class BaseAISuggestionSliceRepository extends BaseRepository<
  AISuggestionRow,
  CreateSuggestionInput,
  Partial<AISuggestionRow>
> {
  async create(): Promise<AISuggestionRow> {
    throw new Error(`create() ${NOT_SUPPORTED}`);
  }
  async createMany(): Promise<AISuggestionRow[]> {
    throw new Error(`createMany() ${NOT_SUPPORTED}`);
  }
  async findById(): Promise<AISuggestionRow | null> {
    throw new Error(`findById() ${NOT_SUPPORTED}`);
  }
  async findByIds(): Promise<AISuggestionRow[]> {
    throw new Error(`findByIds() ${NOT_SUPPORTED}`);
  }
  async update(): Promise<AISuggestionRow | null> {
    throw new Error(`update() ${NOT_SUPPORTED}`);
  }
  async delete(): Promise<boolean> {
    throw new Error(`delete() ${NOT_SUPPORTED}`);
  }

  /**
   * Convert database row to entity (snake_case → camelCase, JSON parse).
   * Shared by CRUD reads, Query result rows, and Audit history mapping.
   */
  protected toEntity(row: AISuggestionRow): AISuggestion {
    return {
      id: row.id,
      suggestionType: row.suggestion_type,
      payload: this.safeParseJson(row.payload, row.id) ?? {},
      confidence: row.confidence,
      status: row.status,
      sourceContext: row.source_context ?? undefined,
      parentOperationId: row.parent_operation_id ?? undefined,
      reviewedAt: row.reviewed_at ?? undefined,
      reviewedBy: row.reviewed_by ?? undefined,
      archivedAt: row.archived_at ?? undefined,
      archiveReason: row.archive_reason ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Defensive JSON parse — returns undefined and logs a warning when the
   * stored payload is malformed. Used by `toEntity` (suggestion rows) and
   * by `getAuditHistory` (audit-row original_payload).
   */
  protected safeParseJson(
    json: string,
    contextId: string
  ): Record<string, unknown> | undefined {
    try {
      return JSON.parse(json);
    } catch {
      logger.warn('Failed to parse audit original_payload', { contextId });
      return undefined;
    }
  }
}
