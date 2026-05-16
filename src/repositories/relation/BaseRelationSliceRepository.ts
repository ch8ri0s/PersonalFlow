// SPDX-License-Identifier: EUPL-1.2
/**
 * Base class for sliced relation sub-repositories that don't own the
 * full CRUD lifecycle. Implements the six abstract members of
 * `BaseRepository<Relation, RelationCreateData, RelationUpdateData>`
 * (`create`, `createMany`, `findById`, `findByIds`, `update`,
 * `delete`) as throw-stubs — these are unreachable in practice
 * because `RelationRepositoryFacade` always routes such calls to
 * `RelationCRUDRepository`. Centralizing the stubs here removes the
 * ~40 lines of duplicated boilerplate that previously appeared in
 * every slice sub-repo.
 *
 * `RelationCRUDRepository` continues to extend `BaseRepository`
 * directly because it actually implements the six methods.
 */

import { BaseRepository } from '../BaseRepository';
import type {
  Relation,
  RelationCreateData,
  RelationUpdateData,
} from '../interfaces/IRelationRepository';

const NOT_SUPPORTED =
  'not supported on this sub-repository — call via RelationRepositoryFacade';

export abstract class BaseRelationSliceRepository extends BaseRepository<
  Relation,
  RelationCreateData,
  RelationUpdateData
> {
  async create(): Promise<Relation> {
    throw new Error(`create() ${NOT_SUPPORTED}`);
  }
  async createMany(): Promise<Relation[]> {
    throw new Error(`createMany() ${NOT_SUPPORTED}`);
  }
  async findById(): Promise<Relation | null> {
    throw new Error(`findById() ${NOT_SUPPORTED}`);
  }
  async findByIds(): Promise<Relation[]> {
    throw new Error(`findByIds() ${NOT_SUPPORTED}`);
  }
  async update(): Promise<Relation | null> {
    throw new Error(`update() ${NOT_SUPPORTED}`);
  }
  async delete(): Promise<boolean> {
    throw new Error(`delete() ${NOT_SUPPORTED}`);
  }
}
