// SPDX-License-Identifier: EUPL-1.2
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';

// Import types from RelationshipService.types
import type { Relation, RelationType } from '../RelationshipService.types';

// Import RelationshipCRUDService for delegating operations
import { RelationshipCRUDService } from './RelationshipCRUDService';

interface RelationshipToMerge {
  sourceId: string;
  to: string;
  type: string;
  properties?: Record<string, any>;
  confidence?: number;
}

/**
 * Handles high-level relationship helper methods for the Knowledge Graph.
 * Extracted from RelationshipService following the facade pattern.
 */
export class RelationshipHelperService extends BaseService {
  private readonly crudService: RelationshipCRUDService;

  constructor(db: IDatabaseAccess) {
    super('RelationshipHelperService', db as any);
    this.crudService = new RelationshipCRUDService(db);
  }

  protected async initializeService(): Promise<void> {
    // Initialize the CRUD service
    await this.crudService.initialize();
  }

  /**
   * Create a symmetric (bidirectional) relationship
   * Creates both A -> B and B -> A relationships
   *
   * @example
   * // Create mutual "colleague_of" relationship
   * await relationshipService.createSymmetricRelation({
   *   entity1: contactA_id,
   *   entity2: contactB_id,
   *   type: 'colleague_of',
   *   properties: { since: '2024-01-01' }
   * });
   */
  async createSymmetricRelation(options: {
    entity1: string;
    entity2: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<{ forward: Relation; reverse: Relation }>> {
    return safeExecute(
      async () => {
        // Create forward relation: entity1 -> entity2
        const forwardResult = await this.crudService.createRelation({
          from: options.entity1,
          to: options.entity2,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!forwardResult.success || !forwardResult.data) {
          throw new Error(
            `Failed to create forward relation: ${forwardResult.error}`
          );
        }

        // Create reverse relation: entity2 -> entity1
        const reverseResult = await this.crudService.createRelation({
          from: options.entity2,
          to: options.entity1,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!reverseResult.success || !reverseResult.data) {
          // Rollback forward relation if reverse fails
          await this.crudService.deleteRelation(
            forwardResult.data.id,
            options.userId
          );
          throw new Error(
            `Failed to create reverse relation: ${reverseResult.error}`
          );
        }

        return {
          forward: forwardResult.data,
          reverse: reverseResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'createSymmetricRelation',
      }
    );
  }

  /**
   * Replace a relationship atomically (delete old, create new)
   * Useful for updating relationships that shouldn't have history
   *
   * @example
   * // Update primary email
   * await relationshipService.replaceRelationship({
   *   from: contactId,
   *   oldTo: oldEmailId,
   *   newTo: newEmailId,
   *   type: 'has_email',
   *   properties: { is_primary: true }
   * });
   */
  async replaceRelationship(options: {
    from: string;
    oldTo: string;
    newTo: string;
    type: RelationType | string;
    properties?: Record<string, any>;
    userId?: string;
  }): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        // Find the old relationship
        const existingResult = await this.crudService.queryRelations({
          from_entity_id: options.from,
          to_entity_id: options.oldTo,
          relation_type: options.type,
        });

        if (
          !existingResult.success ||
          !existingResult.data ||
          existingResult.data.length === 0
        ) {
          throw new Error(
            `No existing relationship found from ${options.from} to ${options.oldTo} of type ${options.type}`
          );
        }

        const oldRelation = existingResult.data[0];

        // Delete old relationship
        await this.crudService.deleteRelation(oldRelation.id, options.userId);

        // Create new relationship
        const newResult = await this.crudService.createRelation({
          from: options.from,
          to: options.newTo,
          type: options.type,
          properties: options.properties,
          userId: options.userId,
        });

        if (!newResult.success || !newResult.data) {
          throw new Error(
            `Failed to create new relationship: ${newResult.error}`
          );
        }

        return newResult.data;
      },
      {
        service: this.serviceName,
        operation: 'replaceRelationship',
      }
    );
  }

  /**
   * Clone a relationship to a new entity
   * Useful when duplicating contacts or creating templates
   *
   * @example
   * // Clone all emails from one contact to another
   * const emailRels = await relationshipService.queryRelations({
   *   from_entity_id: sourceContactId,
   *   relation_type: 'has_email'
   * });
   * for (const rel of emailRels.data) {
   *   await relationshipService.cloneRelationship(rel.id, newContactId);
   * }
   */
  async cloneRelationship(
    relationId: string,
    newFromEntityId: string,
    userId?: string
  ): Promise<ServiceResult<Relation>> {
    return safeExecute(
      async () => {
        // Get the original relationship
        const originalResult = await this.crudService.getRelation(relationId);

        if (!originalResult.success || !originalResult.data) {
          throw new Error(`Relationship ${relationId} not found`);
        }

        const original = originalResult.data;

        // Create new relationship with same properties
        const cloneResult = await this.crudService.createRelation({
          from: newFromEntityId,
          to: original.to_entity_id,
          type: original.relation_type,
          properties: { ...original.properties },
          confidence: original.confidence,
          source: `cloned_from_${relationId}`,
          userId,
        });

        if (!cloneResult.success || !cloneResult.data) {
          throw new Error(`Failed to clone relationship: ${cloneResult.error}`);
        }

        return cloneResult.data;
      },
      {
        service: this.serviceName,
        operation: 'cloneRelationship',
      }
    );
  }

  /**
   * Merge relationships from multiple entities into one
   * Useful when merging duplicate contacts
   *
   * @example
   * // Merge duplicate contacts' relationships
   * await relationshipService.mergeRelationships({
   *   sourceEntityIds: [duplicateContact1, duplicateContact2],
   *   targetEntityId: primaryContact,
   *   relationTypes: ['has_email', 'has_phone', 'works_at']
   * });
   */
  async mergeRelationships(options: {
    sourceEntityIds: string[];
    targetEntityId: string;
    relationTypes?: (RelationType | string)[];
    userId?: string;
  }): Promise<
    ServiceResult<{ merged: number; skipped: number; errors: string[] }>
  > {
    return safeExecute(
      async () => {
        const errors: string[] = [];
        const relationshipsToCheck = await this.collectRelationshipsToMerge(
          options,
          errors
        );

        const { toCreate, skipped } = await this.filterExistingRelationships(
          relationshipsToCheck,
          options.targetEntityId
        );

        const merged = await this.bulkInsertRelationships(
          toCreate,
          options,
          errors
        );

        return { merged, skipped, errors };
      },
      {
        service: this.serviceName,
        operation: 'mergeRelationships',
      }
    );
  }

  private async collectRelationshipsToMerge(
    options: {
      sourceEntityIds: string[];
      targetEntityId: string;
      relationTypes?: (RelationType | string)[];
    },
    errors: string[]
  ): Promise<RelationshipToMerge[]> {
    const relationshipsToCheck: RelationshipToMerge[] = [];

    for (const sourceId of options.sourceEntityIds) {
      if (sourceId === options.targetEntityId) {
        continue;
      }

      const relationsResult = await this.crudService.getEntityRelations(
        sourceId,
        'outgoing'
      );

      if (!relationsResult.success || !relationsResult.data) {
        errors.push(`Failed to get relationships for ${sourceId}`);
        continue;
      }

      const filteredRelations = this.filterRelationsByType(
        relationsResult.data,
        options.relationTypes
      );

      this.addToMergeList(filteredRelations, sourceId, relationshipsToCheck);
    }

    return relationshipsToCheck;
  }

  private filterRelationsByType(
    relations: Relation[],
    relationTypes?: (RelationType | string)[]
  ): Relation[] {
    if (!relationTypes || relationTypes.length === 0) {
      return relations;
    }
    return relations.filter((r) => relationTypes.includes(r.relation_type));
  }

  private addToMergeList(
    relations: Relation[],
    sourceId: string,
    relationshipsToCheck: RelationshipToMerge[]
  ): void {
    for (const rel of relations) {
      relationshipsToCheck.push({
        sourceId,
        to: rel.to_entity_id,
        type: rel.relation_type,
        properties: rel.properties,
        confidence: rel.confidence,
      });
    }
  }

  private async filterExistingRelationships(
    relationshipsToCheck: RelationshipToMerge[],
    targetEntityId: string
  ): Promise<{ toCreate: RelationshipToMerge[]; skipped: number }> {
    const checksForBatch = relationshipsToCheck.map((rel) => ({
      from: targetEntityId,
      to: rel.to,
      type: rel.type,
    }));

    const existingSet = await this.batchCheckRelationExists(checksForBatch);

    const toCreate = relationshipsToCheck.filter(
      (rel) => !existingSet.has(`${targetEntityId}:${rel.to}:${rel.type}`)
    );

    const skipped = relationshipsToCheck.length - toCreate.length;
    return { toCreate, skipped };
  }

  private async bulkInsertRelationships(
    toCreate: RelationshipToMerge[],
    options: { targetEntityId: string; userId?: string },
    errors: string[]
  ): Promise<number> {
    if (toCreate.length === 0) {
      return 0;
    }

    try {
      // Canonical IDatabaseAccess transaction + single-hop prepare — no raw
      // better-sqlite3 handle. withTransaction runs the callback synchronously
      // inside a transaction, matching the prior db.transaction() semantics.
      // (withTransaction/prepare live on IDatabaseAccess, not the legacy half of
      // the DbParam union; this.db is always the IDatabaseAccess impl at runtime.)
      const idb = this.db as IDatabaseAccess;
      idb.withTransaction(() => {
        const stmt = idb.prepare(`
          INSERT INTO relations (
            id, from_entity_id, to_entity_id, relation_type,
            properties, confidence, source,
            is_current, created_at, created_by
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
        `);

        for (const rel of toCreate) {
          const id = uuidv4();
          const now = new Date().toISOString();

          stmt.run(
            id,
            options.targetEntityId,
            rel.to,
            rel.type,
            JSON.stringify(rel.properties || {}),
            rel.confidence ?? 1.0,
            `merged_from_${rel.sourceId}`,
            now,
            options.userId || null
          );
        }
      });

      return toCreate.length;
    } catch (error) {
      errors.push(
        `Failed to bulk insert merged relationships: ${error instanceof Error ? error.message : String(error)}`
      );
      return 0;
    }
  }

  /**
   * Add email to contact
   */
  async addEmailToContact(
    contactId: string,
    emailId: string,
    isPrimary: boolean = false
  ): Promise<ServiceResult<Relation>> {
    return this.crudService.createRelation({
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
    return this.crudService.createRelation({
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
    return this.crudService.createRelation({
      from: contactId,
      to: companyId,
      type: 'works_at',
      properties: { role },
    });
  }

  /**
   * Update contact's company with historical tracking
   * Marks old works_at relation as historical (past employment)
   * Creates new works_at relation as current
   *
   * @param contactId - Contact entity ID
   * @param newCompanyId - New company entity ID
   * @param jobTitle - Job title at new company
   * @returns Object with historical and current relations
   */
  async updateContactCompany(
    contactId: string,
    newCompanyId: string,
    jobTitle?: string
  ): Promise<ServiceResult<{ historical?: Relation; current: Relation }>> {
    return safeExecute(
      async () => {
        // Find existing current works_at relation
        const existingResult = await this.crudService.queryRelations({
          from_entity_id: contactId,
          relation_type: 'works_at',
        });

        // A stint is current when properties.is_current is true or absent —
        // only an explicit `false` marks it historical.
        const existingCurrent = existingResult.data?.find(
          (r) => r.properties?.is_current !== false
        );

        // Same company: graceful no-op — update the position only if the
        // payload carries a change, otherwise return the existing stint
        // untouched. Avoids INSERTing a second active works_at row for the
        // same (from, to, type), which would violate the
        // idx_relations_unique_active partial UNIQUE index.
        if (existingCurrent?.to_entity_id === newCompanyId) {
          const currentPosition = existingCurrent.properties?.position;
          if (jobTitle !== undefined && jobTitle !== currentPosition) {
            const updateResult = await this.crudService.updateRelation(
              existingCurrent.id,
              {
                properties: {
                  ...existingCurrent.properties,
                  position: jobTitle,
                },
              }
            );
            if (!updateResult.data) {
              throw new Error('Failed to update existing works_at relation');
            }
            return { historical: undefined, current: updateResult.data };
          }
          return { historical: undefined, current: existingCurrent };
        }

        let historical: Relation | undefined;

        // Mark old relation as historical (past employment)
        if (existingCurrent && existingCurrent.to_entity_id !== newCompanyId) {
          const updateResult = await this.crudService.updateRelation(
            existingCurrent.id,
            {
              properties: {
                ...existingCurrent.properties,
                is_current: false,
                end_date: new Date().toISOString(),
              },
              valid_to: new Date().toISOString(),
            }
          );

          if (updateResult.data) {
            historical = updateResult.data;
          }
        }

        // Create new current relation
        const currentResult = await this.crudService.createRelation({
          from: contactId,
          to: newCompanyId,
          type: 'works_at',
          properties: {
            position: jobTitle,
            is_current: true,
            start_date: new Date().toISOString(),
          },
        });

        if (!currentResult.data) {
          throw new Error('Failed to create new works_at relation');
        }

        return {
          historical,
          current: currentResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'updateContactCompany',
      }
    );
  }

  /**
   * Add participant to meeting
   */
  async addParticipantToMeeting(
    meetingId: string,
    contactId: string
  ): Promise<ServiceResult<Relation>> {
    return this.crudService.createRelation({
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
    return this.crudService.createRelation({
      from: entityId,
      to: tagId,
      type: 'tagged_with',
    });
  }

  /**
   * Batch check if relationships exist (internal helper)
   * @private
   */
  private async batchCheckRelationExists(
    checks: Array<{ from: string; to: string; type: string }>
  ): Promise<Set<string>> {
    if (checks.length === 0) return new Set();

    const existingSet = new Set<string>();

    // Chunk into groups of 300 to avoid SQLite parameter limit (999 / 3 params)
    const chunkSize = 300;

    for (let i = 0; i < checks.length; i += chunkSize) {
      const chunk = checks.slice(i, i + chunkSize);

      // Build UNION ALL query for batch checking
      const queries = chunk
        .map(
          () => `
        SELECT from_entity_id, to_entity_id, relation_type
        FROM relations
        WHERE from_entity_id = ? AND to_entity_id = ? AND relation_type = ?
          AND is_current = 1 AND deleted_at IS NULL
      `
        )
        .join(' UNION ALL ');

      const params = chunk.flatMap((c) => [c.from, c.to, c.type]);
      // Canonical IDatabaseAccess primitive — no raw better-sqlite3 handle.
      const rows = await this.db!.all(queries, params);

      // Add to set
      for (const row of rows) {
        existingSet.add(
          `${row.from_entity_id}:${row.to_entity_id}:${row.relation_type}`
        );
      }
    }

    return existingSet;
  }
}
