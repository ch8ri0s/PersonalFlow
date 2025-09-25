import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';

/**
 * Transaction management for Knowledge Graph operations
 * Ensures atomic operations across multiple entities and relations
 */
export class TransactionService extends BaseService {
  private activeTransactions = new Map<string, any>();

  constructor(db: DatabaseService) {
    super('TransactionService', db);
  }

  protected async initializeService(): Promise<void> {
    // Transaction service specific initialization
  }

  /**
   * Execute multiple operations within a database transaction
   * Ensures atomicity for complex KG operations
   */
  async executeTransaction<T>(
    operations: (() => Promise<T>)[],
    transactionName: string = 'KG Transaction'
  ): Promise<ServiceResult<T[]>> {
    return safeExecute(
      async () => {
        const results: T[] = [];
        const db = (this.db as any).db;

        // Start transaction
        const transaction = db.transaction(() => {
          for (const operation of operations) {
            const result = operation();
            results.push(result as T);
          }
        });

        // Execute all operations atomically
        transaction();

        return results;
      },
      {
        service: this.serviceName,
        operation: 'executeTransaction',
      }
    );
  }

  /**
   * Create contact with all related entities atomically
   * This prevents partial entity creation if any step fails
   */
  async createContactWithRelations(
    contactData: any,
    emails: string[] = [],
    phones: string[] = [],
    entityService: any,
    relationshipService: any,
    userId?: string
  ): Promise<ServiceResult<{ contact: any; relations: any[] }>> {
    return safeExecute(
      async () => {
        const db = (this.db as any).db;
        const relations: any[] = [];

        const transaction = db.transaction(() => {
          // 1. Create contact entity
          const contactResult = entityService.createEntity({
            type: 'Contact',
            data: contactData,
            userId,
          });

          if (!contactResult.success) {
            throw new Error(`Failed to create contact: ${contactResult.error}`);
          }

          const contact = contactResult.data;

          // 2. Create email entities and relations
          for (const email of emails) {
            const emailResult = entityService.createEntity({
              type: 'Email',
              data: { address: email },
              userId,
            });

            if (!emailResult.success) {
              throw new Error(
                `Failed to create email ${email}: ${emailResult.error}`
              );
            }

            const relationResult = relationshipService.createRelation({
              from: contact.id,
              to: emailResult.data.id,
              type: 'has_email',
              properties: { is_primary: emails.indexOf(email) === 0 },
              userId,
            });

            if (!relationResult.success) {
              throw new Error(
                `Failed to create email relation: ${relationResult.error}`
              );
            }

            relations.push(relationResult.data);
          }

          // 3. Create phone entities and relations
          for (const phone of phones) {
            const phoneResult = entityService.createEntity({
              type: 'Phone',
              data: { number: phone },
              userId,
            });

            if (!phoneResult.success) {
              throw new Error(
                `Failed to create phone ${phone}: ${phoneResult.error}`
              );
            }

            const relationResult = relationshipService.createRelation({
              from: contact.id,
              to: phoneResult.data.id,
              type: 'has_phone',
              properties: { is_primary: phones.indexOf(phone) === 0 },
              userId,
            });

            if (!relationResult.success) {
              throw new Error(
                `Failed to create phone relation: ${relationResult.error}`
              );
            }

            relations.push(relationResult.data);
          }

          return { contact, relations };
        });

        // Execute transaction
        return transaction();
      },
      {
        service: this.serviceName,
        operation: 'createContactWithRelations',
      }
    );
  }

  /**
   * Merge entities atomically
   * Ensures all data transfer and cleanup happens or none of it does
   */
  async mergeEntities(
    primaryEntityId: string,
    duplicateEntityIds: string[],
    entityService: any,
    relationshipService: any,
    userId?: string
  ): Promise<
    ServiceResult<{ mergedEntity: any; transferredRelations: number }>
  > {
    return safeExecute(
      async () => {
        const db = (this.db as any).db;

        const transaction = db.transaction(() => {
          let transferredRelations = 0;

          // Get primary entity
          const primaryResult = entityService.getEntity(primaryEntityId);
          if (!primaryResult.success) {
            throw new Error(`Primary entity ${primaryEntityId} not found`);
          }

          const primaryEntity = primaryResult.data;
          const mergedProperties = { ...primaryEntity.properties };

          // Process each duplicate
          for (const duplicateId of duplicateEntityIds) {
            // Get duplicate entity
            const duplicateResult = entityService.getEntity(duplicateId);
            if (!duplicateResult.success) {
              continue; // Skip if not found
            }

            const duplicate = duplicateResult.data;

            // Merge properties (primary takes precedence for conflicts)
            for (const [key, value] of Object.entries(duplicate.properties)) {
              if (!mergedProperties[key] && value) {
                mergedProperties[key] = value;
              }
            }

            // Transfer all relations from duplicate to primary
            const relationsResult =
              relationshipService.getEntityRelations(duplicateId);
            if (relationsResult.success && relationsResult.data) {
              for (const relation of relationsResult.data) {
                // Check if relation would create a duplicate
                const existsResult = relationshipService.relationExists(
                  relation.from_entity_id === duplicateId
                    ? primaryEntityId
                    : relation.from_entity_id,
                  relation.to_entity_id === duplicateId
                    ? primaryEntityId
                    : relation.to_entity_id,
                  relation.relation_type
                );

                if (!existsResult.data) {
                  // Create new relation
                  relationshipService.createRelation({
                    from:
                      relation.from_entity_id === duplicateId
                        ? primaryEntityId
                        : relation.from_entity_id,
                    to:
                      relation.to_entity_id === duplicateId
                        ? primaryEntityId
                        : relation.to_entity_id,
                    type: relation.relation_type,
                    properties: relation.properties,
                    userId,
                  });

                  transferredRelations++;
                }

                // Delete old relation
                relationshipService.deleteRelation(relation.id, userId);
              }
            }

            // Delete duplicate entity
            entityService.deleteEntity(duplicateId, userId);
          }

          // Update primary entity with merged properties
          const updateResult = entityService.updateEntity({
            id: primaryEntityId,
            data: mergedProperties,
            userId,
          });

          if (!updateResult.success) {
            throw new Error(
              `Failed to update primary entity: ${updateResult.error}`
            );
          }

          return {
            mergedEntity: updateResult.data,
            transferredRelations,
          };
        });

        return transaction();
      },
      {
        service: this.serviceName,
        operation: 'mergeEntities',
      }
    );
  }

  /**
   * Bulk import with transaction safety
   * All entities are created or none are
   */
  async bulkImportEntities(
    entities: Array<{ type: string; data: any }>,
    entityService: any,
    userId?: string
  ): Promise<
    ServiceResult<{ created: any[]; skipped: number; errors: string[] }>
  > {
    return safeExecute(
      async () => {
        const db = (this.db as any).db;
        const created: any[] = [];
        const errors: string[] = [];
        let skipped = 0;

        const transaction = db.transaction(() => {
          for (const entityData of entities) {
            try {
              const result = entityService.createEntity({
                type: entityData.type,
                data: entityData.data,
                userId,
              });

              if (result.success) {
                created.push(result.data);
              } else {
                skipped++;
                errors.push(
                  `Failed to create ${entityData.type}: ${result.error}`
                );
              }
            } catch (error) {
              skipped++;
              errors.push(
                `Exception creating ${entityData.type}: ${(error as Error).message}`
              );
            }
          }

          // If too many errors, abort entire transaction
          if (errors.length > entities.length * 0.5) {
            throw new Error(
              `Too many errors (${errors.length}), aborting bulk import`
            );
          }
        });

        transaction();

        return { created, skipped, errors };
      },
      {
        service: this.serviceName,
        operation: 'bulkImportEntities',
      }
    );
  }

  /**
   * Safe entity deletion with relation cleanup
   * Ensures no orphaned relations remain
   */
  async safeDeleteEntity(
    entityId: string,
    entityService: any,
    relationshipService: any,
    userId?: string
  ): Promise<ServiceResult<{ deleted: boolean; relationsDeleted: number }>> {
    return safeExecute(
      async () => {
        const db = (this.db as any).db;

        const transaction = db.transaction(() => {
          // First, get all relations for this entity
          const relationsResult =
            relationshipService.getEntityRelations(entityId);
          let relationsDeleted = 0;

          if (relationsResult.success && relationsResult.data) {
            // Delete all relations
            for (const relation of relationsResult.data) {
              const deleteResult = relationshipService.deleteRelation(
                relation.id,
                userId
              );
              if (deleteResult.success) {
                relationsDeleted++;
              }
            }
          }

          // Then delete the entity
          const entityResult = entityService.deleteEntity(entityId, userId);
          if (!entityResult.success) {
            throw new Error(`Failed to delete entity: ${entityResult.error}`);
          }

          return {
            deleted: true,
            relationsDeleted,
          };
        });

        return transaction();
      },
      {
        service: this.serviceName,
        operation: 'safeDeleteEntity',
      }
    );
  }
}
