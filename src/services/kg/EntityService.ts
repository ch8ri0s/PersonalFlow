import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import { ValidationService } from './ValidationService';

// Entity types following KG architecture
export type EntityType =
  // Core entities
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  // Contact method entities
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  // Interaction entities
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  // Configuration entities
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  // Platform entities
  | 'VideoConferencePlatform'
  | 'EmailProvider';

export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  embedding?: Buffer;

  // Knowledge Graph metadata
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Encryption
  is_encrypted?: boolean;
  encryption_key_id?: string;
  encrypted_properties?: Buffer;

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
  updated_by?: string;
}

export interface CreateEntityOptions {
  type: EntityType;
  name?: string;
  data: Record<string, any>;
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface UpdateEntityOptions {
  id: string;
  name?: string;
  data?: Record<string, any>;
  confidence?: number;
  userId?: string;
}

export interface QueryEntityOptions {
  type?: EntityType;
  name?: string;
  properties?: Record<string, any>;
  is_current?: boolean;
  limit?: number;
  offset?: number;
}

export class EntityService extends BaseService {
  private validationService: ValidationService;

  constructor(db: DatabaseService) {
    super('EntityService', db);
    this.validationService = new ValidationService();
  }

  protected async initializeService(): Promise<void> {
    // Entity service specific initialization if needed
    // For now, just ensure database is ready
  }

  /**
   * Create a new entity in the Knowledge Graph
   */
  async createEntity(
    options: CreateEntityOptions
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Validate and sanitize input data
        const validationResult = await this.validationService.validateEntity(
          options.type,
          options.data
        );

        if (!validationResult.isValid) {
          throw new Error(
            `Entity validation failed: ${validationResult.errors.map((e) => e.message).join(', ')}`
          );
        }

        const validatedData = this.validationService.sanitizeEntityData(
          options.type,
          options.data
        );
        const id = uuidv4();
        const now = new Date();

        // Extract name based on entity type
        const name =
          options.name || this.extractEntityName(options.type, validatedData);

        const entity: Entity = {
          id,
          type: options.type,
          name,
          properties: validatedData,
          confidence: options.confidence || 1.0,
          source: options.source || 'manual',
          is_current: true,
          created_at: now,
          updated_at: now,
          created_by: options.userId,
          updated_by: options.userId,
        };

        // Insert into database
        const stmt = (this.db as any).db.prepare(`
        INSERT INTO entities (
          id, type, name, properties, confidence, source,
          is_current, created_at, updated_at, created_by, updated_by
        ) VALUES (
          ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?
        )
      `);

        stmt.run(
          entity.id,
          entity.type,
          entity.name,
          JSON.stringify(entity.properties),
          entity.confidence,
          entity.source,
          entity.is_current ? 1 : 0,
          entity.created_at?.toISOString() || new Date().toISOString(),
          entity.updated_at?.toISOString() || new Date().toISOString(),
          entity.created_by,
          entity.updated_by
        );

        // Properties are already in correct format

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'createEntity',
      }
    );
  }

  /**
   * Get an entity by ID
   */
  async getEntity(id: string): Promise<ServiceResult<Entity | null>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        SELECT * FROM entities WHERE id = ? AND is_current = 1
      `);

        const row = stmt.get(id) as any;

        if (!row) {
          return null;
        }

        return this.rowToEntity(row);
      },
      {
        service: this.serviceName,
        operation: 'getEntity',
      }
    );
  }

  /**
   * Update an existing entity
   */
  async updateEntity(
    options: UpdateEntityOptions
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Query entity directly without ServiceResult wrapper
        const stmt = (this.db as any).db.prepare(`
          SELECT * FROM entities WHERE id = ? AND is_current = 1
        `);
        const existingRow = stmt.get(options.id) as any;

        if (!existingRow) {
          throw new Error(`Entity ${options.id} not found`);
        }

        const existing = this.rowToEntity(existingRow);
        const now = new Date();

        // Merge updated data with existing properties (shallow merge)
        const updatedData = options.data
          ? { ...existing.properties, ...options.data }
          : existing.properties;

        // Validate merged data
        const validationResult = await this.validationService.validateEntity(
          existing.type,
          updatedData
        );

        if (!validationResult.isValid) {
          throw new Error(
            `Entity validation failed: ${validationResult.errors.map((e) => e.message).join(', ')}`
          );
        }

        // Sanitize merged data
        const sanitizedData = this.validationService.sanitizeEntityData(
          existing.type,
          updatedData
        );

        // Extract updated name from sanitized data if not explicitly provided
        const updatedName =
          options.name || this.extractEntityName(existing.type, sanitizedData);

        // Update entity
        const updateStmt = (this.db as any).db.prepare(`
          UPDATE entities
          SET
            name = ?,
            properties = ?,
            confidence = ?,
            updated_at = ?,
            updated_by = ?
          WHERE id = ? AND is_current = 1
        `);

        const result = updateStmt.run(
          updatedName,
          JSON.stringify(sanitizedData),
          options.confidence || existing.confidence,
          now.toISOString(),
          options.userId,
          options.id
        );

        if (result.changes === 0) {
          throw new Error(`Entity ${options.id} not found or update failed`);
        }

        // Query updated entity and return directly (safeExecute will wrap it)
        const updatedRow = stmt.get(options.id) as any;
        return this.rowToEntity(updatedRow);
      },
      {
        service: this.serviceName,
        operation: 'updateEntity',
      }
    );
  }

  /**
   * Delete an entity (soft delete by marking as not current)
   */
  async deleteEntity(
    id: string,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const now = new Date().toISOString();

        // Soft delete entity
        const stmt = (this.db as any).db.prepare(`
        UPDATE entities
        SET
          is_current = 0,
          valid_to = ?,
          updated_at = ?,
          updated_by = ?
        WHERE id = ? AND is_current = 1
      `);

        const result = stmt.run(now, now, userId, id);

        if (result.changes === 0) {
          throw new Error(`Entity ${id} not found`);
        }

        // CASCADE: Soft delete all relations where this entity is involved
        const relationStmt = (this.db as any).db.prepare(`
        UPDATE relations
        SET
          is_current = 0,
          valid_to = ?,
          updated_at = ?
        WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
      `);

        relationStmt.run(now, now, id, id);
      },
      {
        service: this.serviceName,
        operation: 'deleteEntity',
      }
    );
  }

  /**
   * Query entities with filters
   */
  async queryEntities(
    options: QueryEntityOptions
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      // eslint-disable-next-line complexity
      async () => {
        // Validate pagination parameters
        const paginationResult = this.validationService.validatePagination(
          options.limit,
          options.offset
        );

        if (!paginationResult.isValid) {
          throw new Error(
            `Pagination validation failed: ${paginationResult.errors.map((e) => e.message).join(', ')}`
          );
        }

        const limit = options.limit || 100;
        const offset = options.offset || 0;
        let query = 'SELECT * FROM entities WHERE 1=1';
        const params: any[] = [];

        if (options.type) {
          query += ' AND type = ?';
          params.push(options.type);
        }

        if (options.name) {
          query += ' AND name LIKE ?';
          params.push(`%${options.name}%`);
        }

        if (options.is_current !== undefined) {
          query += ' AND is_current = ?';
          params.push(options.is_current ? 1 : 0);
        } else {
          // Default to current entities only
          query += ' AND is_current = 1';
        }

        // Add properties filter if provided
        if (options.properties) {
          for (const [key, value] of Object.entries(options.properties)) {
            query += ` AND json_extract(properties, '$.${key}') = ?`;
            params.push(value);
          }
        }

        query += ' ORDER BY created_at DESC';

        query += ' LIMIT ?';
        params.push(limit);

        if (offset > 0) {
          query += ' OFFSET ?';
          params.push(offset);
        }

        const stmt = (this.db as any).db.prepare(query);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'queryEntities',
      }
    );
  }

  /**
   * Get entities by type
   */
  async getEntitiesByType(
    type: EntityType,
    limit?: number
  ): Promise<ServiceResult<Entity[]>> {
    return this.queryEntities({ type, limit });
  }

  /**
   * Search entities by name (case-insensitive)
   */
  async searchByName(
    name: string,
    type?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return this.queryEntities({ name, type });
  }

  /**
   * Check if an entity exists
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE id = ? AND is_current = 1
      `);

        const result = stmt.get(id) as any;
        return result.count > 0;
      },
      {
        service: this.serviceName,
        operation: 'exists',
      }
    );
  }

  /**
   * Batch create entities
   */
  async batchCreate(
    entities: CreateEntityOptions[]
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const db = (this.db as any).db;
        const created: Entity[] = [];

        const transaction = db.transaction(async () => {
          for (const entityOptions of entities) {
            const result = await this.createEntity(entityOptions);
            if (result.success && result.data) {
              created.push(result.data);
            }
          }
        });

        transaction();
        return created;
      },
      {
        service: this.serviceName,
        operation: 'batchCreate',
      }
    );
  }

  /**
   * Get entity history (temporal versions)
   */
  async getEntityHistory(id: string): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        SELECT * FROM entities
        WHERE id = ?
        ORDER BY created_at DESC
      `);

        const rows = stmt.all(id) as any[];
        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'queryEntities',
      }
    );
  }

  // Helper methods

  // eslint-disable-next-line complexity
  private extractEntityName(
    type: EntityType,
    data: Record<string, any>
  ): string {
    switch (type) {
      case 'Contact':
        return (
          `${data.first_name || ''} ${data.last_name || ''}`.trim() ||
          'Unnamed Contact'
        );
      case 'Company':
        return data.name || data.company_name || 'Unnamed Company';
      case 'Email':
        return data.address || data.email || 'unknown@email.com';
      case 'Phone':
        return data.number || data.phone || 'Unknown Phone';
      case 'Meeting':
        return data.title || data.subject || 'Untitled Meeting';
      case 'Tag':
        return data.name || data.label || 'Unnamed Tag';
      case 'Setting':
        return data.key || 'Unknown Setting';
      case 'User':
        return data.username || data.email || 'Unknown User';
      default:
        return data.name || `Unnamed ${type}`;
    }
  }

  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      source_metadata: row.source_metadata
        ? JSON.parse(row.source_metadata)
        : undefined,
      is_encrypted: Boolean(row.is_encrypted),
      encryption_key_id: row.encryption_key_id,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }
}
