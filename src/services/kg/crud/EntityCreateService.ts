// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityCreateService - Entity Creation Operations
 *
 * Responsibilities:
 * - Entity creation with validation
 * - Duplicate detection during creation
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import type { Entity, EntityType, EntityCreateData } from '../../../types/kg';
import type { EntityValidationService } from '../validation/EntityValidationService';
import type { EntityCacheService } from '../cache/EntityCacheService';

export interface EntityCreateOptions {
  userId?: string;
  confidence?: number;
  source?: string;
}

interface ResolvedEntityWrite {
  validationData: EntityCreateData;
  name: string;
  properties: Record<string, unknown>;
  options?: EntityCreateOptions;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * CalendarSyncService writes `{ name, properties: MeetingProperties, source }`.
 * `startAt` / `externalId` are the camelCase keys that distinguish that shape
 * from a legacy flat `{ title, start_time }` Meeting create.
 */
function isCalendarMeetingWrite(
  type: EntityType,
  data: EntityCreateData
): boolean {
  if (
    type !== 'Meeting' ||
    !isPlainObject(data) ||
    !isPlainObject(data.properties)
  ) {
    return false;
  }
  const props = data.properties;
  return (
    typeof props.startAt === 'string' || typeof props.externalId === 'string'
  );
}

/** All-day calendar events store `YYYY-MM-DD`; Meeting validation wants ISO datetime. */
function toValidationDateTime(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00Z` : value;
}

function resolveCalendarMeetingWrite(
  data: EntityCreateData,
  options?: EntityCreateOptions
): ResolvedEntityWrite {
  const properties = data.properties as Record<string, unknown>;
  const fallbackTitle =
    typeof properties.title === 'string' ? properties.title : '';
  const name =
    typeof data.name === 'string' && data.name.trim().length > 0
      ? data.name
      : fallbackTitle;
  return {
    validationData: {
      title: name,
      start_time: toValidationDateTime(
        properties.startAt ?? properties.start_time
      ),
    },
    name,
    properties,
    options: {
      ...options,
      source:
        options?.source ??
        (typeof data.source === 'string' ? data.source : undefined),
    },
  };
}

export class EntityCreateService extends BaseServiceDB {
  constructor(
    db: IDatabaseAccess,
    private readonly validationService: EntityValidationService,
    private readonly cacheService?: EntityCacheService
  ) {
    super('EntityCreateService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Create new entity
   */
  async create(
    type: EntityType,
    data: EntityCreateData,
    options?: EntityCreateOptions
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        const write = this.resolveCreateWrite(type, data, options);
        const validationResult =
          await this.validationService.validateEntityData(
            type,
            write.validationData
          );
        if (!validationResult.success || !validationResult.data?.valid) {
          throw new Error(
            validationResult.data?.errors.join(', ') || 'Validation failed'
          );
        }

        const entity = this.buildEntity(
          type,
          write.name,
          write.properties,
          write.options
        );
        this.insertEntity(entity);
        this.cacheEntity(entity);

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'create',
      }
    );
  }

  /**
   * Calendar sync calls `createEntity('Meeting', { name, properties, source })`
   * with camelCase MeetingProperties. The default path treats that whole bag
   * as flat fields, so validation looks for `title`/`start_time` (always
   * missing) and sanitize snake-cases/nests the keys findExistingMeeting
   * and the timeline read. Unwrap that shape here; leave every other write
   * on the sanitize + extractEntityName path.
   */
  private resolveCreateWrite(
    type: EntityType,
    data: EntityCreateData,
    options?: EntityCreateOptions
  ): ResolvedEntityWrite {
    if (isCalendarMeetingWrite(type, data)) {
      return resolveCalendarMeetingWrite(data, options);
    }
    const sanitized = this.validationService.sanitizeEntityData(data);
    return {
      validationData: data,
      name: this.validationService.extractEntityName(type, sanitized),
      properties: sanitized,
      options,
    };
  }

  /**
   * Build entity object
   */
  private buildEntity(
    type: EntityType,
    name: string,
    properties: Record<string, unknown>,
    options?: EntityCreateOptions
  ): Entity {
    const now = new Date().toISOString();

    return {
      id: uuidv4(),
      type,
      name,
      properties,
      confidence: options?.confidence ?? 1.0,
      source: options?.source ?? 'manual',
      is_current: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      created_by: options?.userId,
      updated_by: options?.userId,
    };
  }

  /**
   * Insert entity into database
   */
  private insertEntity(entity: Entity): void {
    this.executeStatement(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entity.id,
        entity.type,
        entity.name,
        JSON.stringify(entity.properties),
        entity.confidence,
        entity.source,
        entity.is_current,
        entity.created_at,
        entity.updated_at,
        entity.created_by || null,
        entity.updated_by || null,
      ]
    );
  }

  /**
   * Cache entity if cache service available
   */
  private cacheEntity(entity: Entity): void {
    if (this.cacheService) {
      this.cacheService.setInCache(entity.id, entity as any);
    }
  }
}
