// SPDX-License-Identifier: EUPL-1.2
/**
 * Base class for sliced AI suggestion sub-repositories that don't own
 * the full CRUD lifecycle. Implements the six abstract members of
 * `BaseRepository<AISuggestionRow, CreateSuggestionInput, Partial<AISuggestionRow>>`
 * (`create`, `createMany`, `findById`, `findByIds`, `update`, `delete`)
 * as throw-stubs — unreachable in practice because the facade always
 * routes such calls to `AISuggestionCRUDRepository`. Centralizing the
 * stubs removes ~40 lines of duplicated boilerplate per slice.
 *
 * Row → entity mapping and JSON parsing live in
 * `./AISuggestionMapper.ts` (pure functions) and are imported directly
 * by the slices that need them. `AISuggestionCRUDRepository` continues
 * to extend `BaseRepository` directly because it actually implements
 * the six methods.
 */

import { BaseRepository } from '../BaseRepository';
import type {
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
}
