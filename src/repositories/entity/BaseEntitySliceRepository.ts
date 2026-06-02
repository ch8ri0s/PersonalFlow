// SPDX-License-Identifier: EUPL-1.2
/**
 * Base class for sliced entity sub-repositories that don't own the
 * full CRUD lifecycle. Implements the six abstract members of
 * `BaseRepository<Entity, EntityCreateData, EntityUpdateData>`
 * (`create`, `createMany`, `findById`, `findByIds`, `update`,
 * `delete`) as throw-stubs — these are unreachable in practice
 * because `EntityRepositoryFacade` always routes such calls to
 * `EntityCRUDRepository`. Centralizing the stubs here removes the
 * boilerplate that would otherwise duplicate across each slice.
 *
 * Mirrors the `BaseRelationSliceRepository` pattern introduced for
 * the relation sub-repositories. `EntityCRUDRepository` continues to
 * extend `BaseRepository` directly because it actually implements
 * the six methods.
 */

import { BaseRepository } from '../BaseRepository';
import type { Entity } from '../../types/kg/entity.types';
import type {
  EntityCreateData,
  EntityUpdateData,
} from '../interfaces/IEntityRepository';

const NOT_SUPPORTED =
  'not supported on this sub-repository — call via EntityRepositoryFacade';

export abstract class BaseEntitySliceRepository extends BaseRepository<
  Entity,
  EntityCreateData,
  EntityUpdateData
> {
  async create(): Promise<Entity> {
    throw new Error(`create() ${NOT_SUPPORTED}`);
  }
  async createMany(): Promise<Entity[]> {
    throw new Error(`createMany() ${NOT_SUPPORTED}`);
  }
  async findById(): Promise<Entity | null> {
    throw new Error(`findById() ${NOT_SUPPORTED}`);
  }
  async findByIds(): Promise<Entity[]> {
    throw new Error(`findByIds() ${NOT_SUPPORTED}`);
  }
  async update(): Promise<Entity | null> {
    throw new Error(`update() ${NOT_SUPPORTED}`);
  }
  async delete(): Promise<boolean> {
    throw new Error(`delete() ${NOT_SUPPORTED}`);
  }
}
