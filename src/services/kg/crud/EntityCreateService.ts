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
import type {
  DuplicateSearchService,
  SearchResult,
} from '../search/DuplicateSearchService';

/**
 * Result from createWithDuplicateCheck when duplicates are found
 */
export interface DuplicateCheckCreateResult {
  /** Whether duplicates were found */
  hasDuplicates: boolean;
  /** Created entity (only if no duplicates or skipDuplicateCheck was true) */
  entity?: Entity;
  /** Potential duplicate entities found */
  duplicates?: SearchResult[];
  /** Overall confidence of duplicate detection (0-100) */
  confidence?: number;
}

export interface EntityCreateOptions {
  userId?: string;
  confidence?: number;
  source?: string;
}

export interface DuplicateCheckOptions extends EntityCreateOptions {
  /** Skip duplicate check and create anyway (default: false) */
  skipDuplicateCheck?: boolean;
  /** Similarity threshold for duplicate detection (0-1, default: 0.7) */
  similarityThreshold?: number;
  /** Maximum duplicates to return (default: 5) */
  maxDuplicates?: number;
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
  private duplicateSearchService?: DuplicateSearchService;

  constructor(
    db: IDatabaseAccess,
    private readonly validationService: EntityValidationService,
    private readonly cacheService?: EntityCacheService
  ) {
    super('EntityCreateService', db as any);
  }

  /**
   * Set duplicate search service for duplicate detection during creation
   * Called after initialization to avoid circular dependency
   */
  setDuplicateSearchService(service: DuplicateSearchService): void {
    this.duplicateSearchService = service;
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
   * Create entity with optional duplicate detection
   * Returns duplicates if found, allowing caller to decide action (skip, merge, or create anyway)
   */
  async createWithDuplicateCheck(
    type: EntityType,
    data: EntityCreateData,
    options?: DuplicateCheckOptions
  ): Promise<ServiceResult<DuplicateCheckCreateResult>> {
    return safeExecute(
      async () => {
        const {
          skipDuplicateCheck = false,
          similarityThreshold = 0.7,
          maxDuplicates = 5,
          ...createOptions
        } = options || {};

        // If duplicate check is skipped or service not available, create directly
        if (skipDuplicateCheck || !this.duplicateSearchService) {
          const createResult = await this.create(type, data, createOptions);
          if (!createResult.success || !createResult.data) {
            throw new Error(createResult.error || 'Failed to create entity');
          }
          return {
            hasDuplicates: false,
            entity: createResult.data,
          };
        }

        // Validate first (same as create method)
        const validationResult =
          await this.validationService.validateEntityData(type, data);
        if (!validationResult.success || !validationResult.data?.valid) {
          throw new Error(
            validationResult.data?.errors.join(', ') || 'Validation failed'
          );
        }

        // Check for duplicates
        const duplicateResult =
          await this.duplicateSearchService.findDuplicates({
            entity_type: type,
            properties: data,
            similarity_threshold: similarityThreshold,
            max_results: maxDuplicates,
          });

        if (
          duplicateResult.success &&
          duplicateResult.data &&
          duplicateResult.data.length > 0
        ) {
          // Duplicates found - return them for caller to handle
          const topDuplicate = duplicateResult.data[0];
          const confidence =
            (topDuplicate.similarity || topDuplicate.score || 0) * 100;

          return {
            hasDuplicates: true,
            duplicates: duplicateResult.data,
            confidence,
          };
        }

        // No duplicates found - proceed with creation
        const createResult = await this.create(type, data, createOptions);
        if (!createResult.success || !createResult.data) {
          throw new Error(createResult.error || 'Failed to create entity');
        }

        return {
          hasDuplicates: false,
          entity: createResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'createWithDuplicateCheck',
      }
    );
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
