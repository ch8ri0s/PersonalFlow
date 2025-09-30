import { BaseService } from '../BaseService';
import type { ServiceResult } from '../../types/services';
import type { DatabaseService } from '../../types/services';

import { safeExecute } from '../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';

// Common relationship types in the Knowledge Graph
export type RelationType =
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  | 'reports_to'
  | 'manages'
  // Company relationships
  | 'subsidiary_of'
  | 'partner_with'
  | 'competitor_of'
  // Meeting relationships
  | 'participated_in'
  | 'organized'
  | 'invited_to'
  // Tag relationships
  | 'tagged_with'
  | 'categorized_as'
  // Settings relationships
  | 'configured_for'
  | 'prefers'
  // Generic relationships
  | 'related_to'
  | 'associated_with'
  | 'derived_from';

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string; // Allow custom types
  properties?: Record<string, any>;

  // Relationship metadata
  strength?: number;
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
}

export interface CreateRelationOptions {
  from: string; // from_entity_id
  to: string; // to_entity_id
  type: RelationType | string;
  properties?: Record<string, any>;
  strength?: number;
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface QueryRelationOptions {
  from_entity_id?: string;
  to_entity_id?: string;
  relation_type?: RelationType | string;
  is_current?: boolean;
  limit?: number;
  offset?: number;
}

export interface NetworkQueryOptions {
  entity_id: string;
  relation_types?: (RelationType | string)[];
  depth?: number; // How many hops to traverse
  direction?: 'incoming' | 'outgoing' | 'both';
}

export class RelationshipService extends BaseService {
  constructor(db: DatabaseService) {
    super('RelationshipService', db);
  }

  protected async initializeService(): Promise<void> {
    // Relationship service specific initialization if needed
  }

  /**
   * Create a new relationship between entities
   */
  async createRelation(
    options: CreateRelationOptions
  ): Promise<ServiceResult<Relation>> {
    return safeExecute(
      // eslint-disable-next-line complexity
      async () => {
        const id = uuidv4();
        const now = new Date();

        const relation: Relation = {
          id,
          from_entity_id: options.from,
          to_entity_id: options.to,
          relation_type: options.type,
          properties: options.properties,
          strength: options.strength || 0.5,
          confidence: options.confidence || 1.0,
          source: options.source || 'manual',
          is_current: true,
          created_at: now,
          updated_at: now,
          created_by: options.userId,
        };

        // Insert into database
        const stmt = (this.db as any).db.prepare(`
        INSERT INTO relations (
          id, from_entity_id, to_entity_id, relation_type, properties,
          strength, confidence, source, is_current,
          created_at, updated_at, created_by
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, ?, ?, ?,
          ?, ?, ?
        )
      `);

        const result = stmt.run(
          relation.id,
          relation.from_entity_id,
          relation.to_entity_id,
          relation.relation_type,
          JSON.stringify(relation.properties || {}),
          relation.strength,
          relation.confidence,
          relation.source,
          relation.is_current ? 1 : 0,
          relation.created_at?.toISOString() || new Date().toISOString(),
          relation.updated_at?.toISOString() || new Date().toISOString(),
          relation.created_by
        );

        // Verify insert succeeded
        if (result.changes === 0) {
          throw new Error('Failed to insert relation into database');
        }

        return relation;
      },
      {
        service: this.serviceName,
        operation: 'createRelation',
      }
    );
  }

  /**
   * Get a relationship by ID
   */
  async getRelation(id: string): Promise<ServiceResult<Relation | null>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        SELECT * FROM relations WHERE id = ? AND is_current = 1
      `);

        const row = stmt.get(id) as any;

        if (!row) {
          return null;
        }

        return this.rowToRelation(row);
      },
      {
        service: this.serviceName,
        operation: 'getRelation',
      }
    );
  }

  /**
   * Delete a relationship (soft delete)
   */
  async deleteRelation(
    id: string,
    userId?: string
  ): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        UPDATE relations
        SET
          is_current = 0,
          valid_to = ?,
          updated_at = ?,
          created_by = ?
        WHERE id = ? AND is_current = 1
      `);

        const result = stmt.run(
          new Date().toISOString(),
          new Date().toISOString(),
          userId,
          id
        );

        if (result.changes === 0) {
          throw new Error(`Relation ${id} not found`);
        }
      },
      {
        service: this.serviceName,
        operation: 'deleteRelation',
      }
    );
  }

  /**
   * Query relationships with filters
   */
  async queryRelations(
    options: QueryRelationOptions
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        let query = 'SELECT * FROM relations WHERE 1=1';
        const params: any[] = [];

        if (options.from_entity_id) {
          query += ' AND from_entity_id = ?';
          params.push(options.from_entity_id);
        }

        if (options.to_entity_id) {
          query += ' AND to_entity_id = ?';
          params.push(options.to_entity_id);
        }

        if (options.relation_type) {
          query += ' AND relation_type = ?';
          params.push(options.relation_type);
        }

        if (options.is_current !== undefined) {
          query += ' AND is_current = ?';
          params.push(options.is_current ? 1 : 0);
        } else {
          // Default to current relations only
          query += ' AND is_current = 1';
        }

        query += ' ORDER BY created_at DESC';

        if (options.limit) {
          query += ' LIMIT ?';
          params.push(options.limit);
        }

        if (options.offset) {
          query += ' OFFSET ?';
          params.push(options.offset);
        }

        const stmt = (this.db as any).db.prepare(query);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => this.rowToRelation(row));
      },
      {
        service: this.serviceName,
        operation: 'queryRelations',
      }
    );
  }

  /**
   * Get all relationships for an entity
   */
  async getEntityRelations(
    entityId: string,
    direction: 'incoming' | 'outgoing' | 'both' = 'both'
  ): Promise<ServiceResult<Relation[]>> {
    return safeExecute(
      async () => {
        let query: string;
        const params: any[] = [];

        if (direction === 'outgoing') {
          query =
            'SELECT * FROM relations WHERE from_entity_id = ? AND is_current = 1';
          params.push(entityId);
        } else if (direction === 'incoming') {
          query =
            'SELECT * FROM relations WHERE to_entity_id = ? AND is_current = 1';
          params.push(entityId);
        } else {
          query =
            'SELECT * FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1';
          params.push(entityId, entityId);
        }

        const stmt = (this.db as any).db.prepare(query);
        const rows = stmt.all(...params) as any[];

        return rows.map((row) => this.rowToRelation(row));
      },
      {
        service: this.serviceName,
        operation: 'queryRelations',
      }
    );
  }

  /**
   * Find path between two entities (graph traversal)
   */
  async findPath(
    fromEntityId: string,
    toEntityId: string,
    maxDepth: number = 3
  ): Promise<ServiceResult<Relation[][]>> {
    return safeExecute(
      async () => {
        // Simple BFS implementation for finding paths
        const visited = new Set<string>();
        const queue: { entityId: string; path: Relation[] }[] = [
          { entityId: fromEntityId, path: [] },
        ];
        const paths: Relation[][] = [];

        while (queue.length > 0 && paths.length < 10) {
          // Limit to 10 paths
          const current = queue.shift()!;

          if (current.path.length >= maxDepth) {
            continue;
          }

          if (current.entityId === toEntityId && current.path.length > 0) {
            paths.push(current.path);
            continue;
          }

          if (visited.has(current.entityId)) {
            continue;
          }

          visited.add(current.entityId);

          // Get all outgoing relations
          const relations = await this.getEntityRelations(
            current.entityId,
            'outgoing'
          );

          if (relations.data) {
            for (const relation of relations.data) {
              queue.push({
                entityId: relation.to_entity_id,
                path: [...current.path, relation],
              });
            }
          }
        }

        return paths;
      },
      {
        service: this.serviceName,
        operation: 'findPath',
      }
    );
  }

  /**
   * Get network around an entity (subgraph)
   */
  async getNetwork(
    options: NetworkQueryOptions
  ): Promise<ServiceResult<{ entities: Set<string>; relations: Relation[] }>> {
    return safeExecute(
      // eslint-disable-next-line sonarjs/cognitive-complexity
      async () => {
        const entities = new Set<string>();
        const relations: Relation[] = [];
        const visited = new Set<string>();
        const queue: { entityId: string; depth: number }[] = [
          { entityId: options.entity_id, depth: 0 },
        ];

        entities.add(options.entity_id);

        while (queue.length > 0) {
          const current = queue.shift()!;

          if (current.depth >= (options.depth || 1)) {
            continue;
          }

          if (visited.has(current.entityId)) {
            continue;
          }

          visited.add(current.entityId);

          // Get relations based on direction
          const entityRelations = await this.getEntityRelations(
            current.entityId,
            options.direction
          );

          if (entityRelations.data) {
            for (const relation of entityRelations.data) {
              // Filter by relation types if specified
              if (
                options.relation_types &&
                !options.relation_types.includes(relation.relation_type)
              ) {
                continue;
              }

              relations.push(relation);
              entities.add(relation.from_entity_id);
              entities.add(relation.to_entity_id);

              // Add connected entities to queue for next depth
              const nextEntityId =
                relation.from_entity_id === current.entityId
                  ? relation.to_entity_id
                  : relation.from_entity_id;

              queue.push({ entityId: nextEntityId, depth: current.depth + 1 });
            }
          }
        }

        return { entities, relations };
      },
      {
        service: this.serviceName,
        operation: 'getNetwork',
      }
    );
  }

  // Convenience methods for common relationships

  /**
   * Add email to contact
   */
  async addEmailToContact(
    contactId: string,
    emailId: string,
    isPrimary: boolean = false
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: emailId,
      type: 'has_email',
      properties: { is_primary: isPrimary },
    });
  }

  /**
   * Add phone to contact
   */
  async addPhoneToContact(
    contactId: string,
    phoneId: string,
    phoneType: string = 'mobile'
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: phoneId,
      type: 'has_phone',
      properties: { phone_type: phoneType },
    });
  }

  /**
   * Link contact to company
   */
  async linkContactToCompany(
    contactId: string,
    companyId: string,
    role?: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: companyId,
      type: 'works_at',
      properties: { role },
    });
  }

  /**
   * Add participant to meeting
   */
  async addParticipantToMeeting(
    meetingId: string,
    contactId: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: contactId,
      to: meetingId,
      type: 'participated_in',
      properties: { status: 'confirmed' },
    });
  }

  /**
   * Tag an entity
   */
  async tagEntity(
    entityId: string,
    tagId: string
  ): Promise<ServiceResult<Relation>> {
    return this.createRelation({
      from: entityId,
      to: tagId,
      type: 'tagged_with',
    });
  }

  /**
   * Check if relationship exists
   */
  async relationExists(
    from: string,
    to: string,
    type: RelationType | string
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const stmt = (this.db as any).db.prepare(`
        SELECT COUNT(*) as count FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ? AND is_current = 1
      `);

        const result = stmt.get(from, to, type) as any;
        return result.count > 0;
      },
      {
        service: this.serviceName,
        operation: 'relationExists',
      }
    );
  }

  // Helper methods

  private rowToRelation(row: any): Relation {
    return {
      id: row.id,
      from_entity_id: row.from_entity_id,
      to_entity_id: row.to_entity_id,
      relation_type: row.relation_type,
      properties: row.properties ? JSON.parse(row.properties) : undefined,
      strength: row.strength,
      confidence: row.confidence,
      source: row.source,
      source_metadata: row.source_metadata
        ? JSON.parse(row.source_metadata)
        : undefined,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
    };
  }
}
