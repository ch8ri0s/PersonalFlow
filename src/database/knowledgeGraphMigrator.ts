/**
 * Knowledge Graph Data Migration Helper
 * 
 * This script helps migrate existing contacts and companies to the new knowledge graph system.
 * Run this after the schema migration to populate initial entities and observations.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger, logError } from '../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../types/services';
import type { Contact, Organization } from '../types/database';
import type { 
  Entity, 
  Observation, 
  EntityRelation, 
  ContactEntity, 
  CompanyEntity,
  CreateEntityRequest,
  CreateObservationRequest,
  CreateEntityRelationRequest 
} from '../types/knowledgeGraph';
import { 
  safeExecute, 
  createFailureResult, 
  createSuccessResult,
  ErrorMigrationHelpers 
} from '../utils/modernErrorHandling';

export class KnowledgeGraphMigrator {
  constructor(private db: DatabaseServiceType) {}

  /**
   * Main migration method - migrates all existing data to knowledge graph
   */
  async migrateAllData(): Promise<ServiceResult<{
    entities_created: number;
    observations_created: number;
    relations_created: number;
    contact_links_created: number;
    company_links_created: number;
  }>> {
    return safeExecute(async () => {
      logger.info('Starting knowledge graph data migration...');
      
      const stats = {
        entities_created: 0,
        observations_created: 0,
        relations_created: 0,
        contact_links_created: 0,
        company_links_created: 0
      };

      // Use database transaction for data integrity
      await this.db.beginTransaction();

      try {
        // 1. Migrate contacts to person entities
        const contactResult = await this.migrateContacts();
        if (!contactResult.success) {
          throw new Error(contactResult.error!);
        }
        stats.entities_created += contactResult.data!.entities_created;
        stats.observations_created += contactResult.data!.observations_created;
        stats.contact_links_created += contactResult.data!.contact_links_created;

        // 2. Migrate companies to company entities  
        const companyResult = await this.migrateCompanies();
        if (!companyResult.success) {
          throw new Error(companyResult.error!);
        }
        stats.entities_created += companyResult.data!.entities_created;
        stats.observations_created += companyResult.data!.observations_created;
        stats.company_links_created += companyResult.data!.company_links_created;

        // 3. Migrate employment relationships
        const relationResult = await this.migrateEmploymentRelationships();
        if (!relationResult.success) {
          throw new Error(relationResult.error!);
        }
        stats.relations_created += relationResult.data!.relations_created;

        // 4. Update metadata
        const metadataResult = await this.updateKnowledgeGraphMetadata(stats);
        if (!metadataResult.success) {
          throw new Error(metadataResult.error!);
        }

        await this.db.commitTransaction();
        logger.info('Knowledge graph data migration completed successfully', stats);
        return stats;

      } catch (error) {
        await this.db.rollbackTransaction();
        throw error;
      }
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'migrateAllData'
    });
  }

  /**
   * Migrate existing contacts to person entities with observations
   */
  async migrateContacts(): Promise<ServiceResult<{ entities_created: number; observations_created: number; contact_links_created: number }>> {
    return safeExecute(async () => {
      logger.info('Migrating contacts to person entities...');
      
      // Get all existing contacts with safe database operation
      const contacts = await this.db.dbAll('SELECT * FROM people');
      
      let entities_created = 0;
      let observations_created = 0;
      let contact_links_created = 0;

      for (const contact of contacts) {
        // Use individual result checking for each contact
        const contactResult = await safeExecute(async () => {
          // Validate contact data
          const firstNameCheck = ErrorMigrationHelpers.requireParam(
            contact.first_name, 
            'Contact first_name',
            { service: 'KnowledgeGraphMigrator', operation: 'migrateContact' }
          );
          if (typeof firstNameCheck !== 'string') return firstNameCheck;

          // Create person entity
          const entityId = uuidv4();
          const fullName = `${contact.first_name} ${contact.last_name || ''}`.trim();
          
          const entity: CreateEntityRequest = {
            name: fullName,
            type: 'person',
            metadata: {
              original_contact_id: contact.id,
              first_name: contact.first_name,
              last_name: contact.last_name
            },
            confidence_score: 1.0,
            source: 'manual'
          };

          const createResult = await this.createEntity(entityId, entity);
          if (!createResult.success) {
            throw new Error(createResult.error!);
          }

          // Create observations from contact data
          const observations = this.extractObservationsFromContact(entityId, contact);
          let obsCreated = 0;
          for (const obs of observations) {
            const obsResult = await this.createObservation(obs);
            if (obsResult.success) {
              obsCreated++;
            } else {
              logger.warn(`Failed to create observation for contact ${contact.id}: ${obsResult.error}`);
            }
          }

          // Link contact to entity
          const linkResult = await safeExecute(async () => {
            await this.db.dbRun(
              'INSERT INTO contact_entities (contact_id, entity_id, is_primary) VALUES (?, ?, ?)',
              [contact.id, entityId, true]
            );
          }, {
            service: 'KnowledgeGraphMigrator',
            operation: 'linkContactToEntity'
          });

          if (!linkResult.success) {
            throw new Error(linkResult.error!);
          }

          logger.debug(`Migrated contact: ${fullName} -> Entity: ${entityId}`);
          return { entities: 1, observations: obsCreated, links: 1 };
        }, {
          service: 'KnowledgeGraphMigrator',
          operation: 'migrateContact',
          logLevel: 'warn'
        });

        if (contactResult.success) {
          entities_created += contactResult.data!.entities;
          observations_created += contactResult.data!.observations;
          contact_links_created += contactResult.data!.links;
        } else {
          logger.warn(`Failed to migrate contact ${contact.id}: ${contactResult.error}`);
        }
      }

      logger.info(`Migrated ${entities_created} contacts to person entities with ${observations_created} observations`);
      return { entities_created, observations_created, contact_links_created };
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'migrateContacts'
    });
  }

  /**
   * Migrate existing companies to company entities with observations
   */
  async migrateCompanies(): Promise<ServiceResult<{ entities_created: number; observations_created: number; company_links_created: number }>> {
    return safeExecute(async () => {
      logger.info('Migrating companies to company entities...');
      
      // Get all existing companies with safe database operation
      const companies = await this.db.dbAll('SELECT * FROM companies');
      
      let entities_created = 0;
      let observations_created = 0;
      let company_links_created = 0;

      for (const company of companies) {
        // Use individual result checking for each company
        const companyResult = await safeExecute(async () => {
          // Validate company data
          const nameCheck = ErrorMigrationHelpers.requireParam(
            company.name, 
            'Company name',
            { service: 'KnowledgeGraphMigrator', operation: 'migrateCompany' }
          );
          if (typeof nameCheck !== 'string') return nameCheck;

          // Create company entity
          const entityId = uuidv4();
          
          const entity: CreateEntityRequest = {
            name: company.name,
            type: 'company',
            metadata: {
              original_company_id: company.id,
              domain: company.domain,
              website: company.website
            },
            confidence_score: 1.0,
            source: 'manual'
          };

          const createResult = await this.createEntity(entityId, entity);
          if (!createResult.success) {
            throw new Error(createResult.error!);
          }

          // Create observations from company data
          const observations = this.extractObservationsFromCompany(entityId, company);
          let obsCreated = 0;
          for (const obs of observations) {
            const obsResult = await this.createObservation(obs);
            if (obsResult.success) {
              obsCreated++;
            } else {
              logger.warn(`Failed to create observation for company ${company.id}: ${obsResult.error}`);
            }
          }

          // Link company to entity
          const linkResult = await safeExecute(async () => {
            await this.db.dbRun(
              'INSERT INTO company_entities (company_id, entity_id, is_primary) VALUES (?, ?, ?)',
              [company.id, entityId, true]
            );
          }, {
            service: 'KnowledgeGraphMigrator',
            operation: 'linkCompanyToEntity'
          });

          if (!linkResult.success) {
            throw new Error(linkResult.error!);
          }

          logger.debug(`Migrated company: ${company.name} -> Entity: ${entityId}`);
          return { entities: 1, observations: obsCreated, links: 1 };
        }, {
          service: 'KnowledgeGraphMigrator',
          operation: 'migrateCompany',
          logLevel: 'warn'
        });

        if (companyResult.success) {
          entities_created += companyResult.data!.entities;
          observations_created += companyResult.data!.observations;
          company_links_created += companyResult.data!.links;
        } else {
          logger.warn(`Failed to migrate company ${company.id}: ${companyResult.error}`);
        }
      }

      logger.info(`Migrated ${entities_created} companies to company entities with ${observations_created} observations`);
      return { entities_created, observations_created, company_links_created };
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'migrateCompanies'
    });
  }

  /**
   * Migrate employment relationships from people_companies table
   */
  async migrateEmploymentRelationships(): Promise<ServiceResult<{ relations_created: number }>> {
    return safeExecute(async () => {
      logger.info('Migrating employment relationships...');
      
      // Get all employment relationships with entity IDs
      const employments = await this.db.dbAll(`
        SELECT 
          pc.*,
          ce.entity_id as person_entity_id,
          comp_e.entity_id as company_entity_id
        FROM people_companies pc
        LEFT JOIN contact_entities ce ON pc.person_id = ce.contact_id AND ce.is_primary = 1
        LEFT JOIN company_entities comp_e ON pc.company_id = comp_e.company_id AND comp_e.is_primary = 1
        WHERE ce.entity_id IS NOT NULL AND comp_e.entity_id IS NOT NULL
      `);
      
      let relations_created = 0;

      for (const employment of employments) {
        const relationResult = await safeExecute(async () => {
          const relationId = uuidv4();
          
          const relation: CreateEntityRelationRequest = {
            from_entity_id: employment.person_entity_id,
            to_entity_id: employment.company_entity_id,
            relation_type: employment.end_date ? 'former_employee_of' : 'employee_of',
            strength: employment.is_primary ? 0.9 : 0.7,
            confidence_score: employment.confidence_score || 0.8,
            start_date: employment.start_date,
            end_date: employment.end_date,
            metadata: {
              role: employment.role,
              is_primary: employment.is_primary,
              detection_method: employment.detection_method,
              original_people_companies_id: employment.id
            },
            source: 'manual'
          };

          const createResult = await this.createEntityRelation(relationId, relation);
          if (!createResult.success) {
            throw new Error(createResult.error!);
          }

          logger.debug(`Migrated employment relationship: ${employment.id}`);
          return 1;
        }, {
          service: 'KnowledgeGraphMigrator',
          operation: 'migrateEmploymentRelation',
          logLevel: 'warn'
        });

        if (relationResult.success) {
          relations_created += relationResult.data!;
        } else {
          logger.warn(`Failed to migrate employment relationship ${employment.id}: ${relationResult.error}`);
        }
      }

      logger.info(`Migrated ${relations_created} employment relationships`);
      return { relations_created };
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'migrateEmploymentRelationships'
    });
  }

  /**
   * Extract observations from contact data
   */
  private extractObservationsFromContact(entityId: string, contact: Contact): CreateObservationRequest[] {
    const observations: CreateObservationRequest[] = [];

    // Basic identity observations
    if (contact.email) {
      observations.push({
        entity_id: entityId,
        content: contact.email,
        observation_type: 'identity',
        category: 'email',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    if (contact.phone) {
      observations.push({
        entity_id: entityId,
        content: contact.phone,
        observation_type: 'identity',
        category: 'phone',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    if (contact.job_title) {
      observations.push({
        entity_id: entityId,
        content: contact.job_title,
        observation_type: 'identity',
        category: 'job_title',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    // Social profiles
    if (contact.linkedin) {
      observations.push({
        entity_id: entityId,
        content: contact.linkedin,
        observation_type: 'identity',
        category: 'linkedin_profile',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    if (contact.twitter) {
      observations.push({
        entity_id: entityId,
        content: contact.twitter,
        observation_type: 'identity',
        category: 'twitter_profile',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    if (contact.website) {
      observations.push({
        entity_id: entityId,
        content: contact.website,
        observation_type: 'identity',
        category: 'website',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    // Notes as behavioral observations
    if (contact.notes && Array.isArray(contact.notes)) {
      contact.notes.forEach((note, index) => {
        if (note && note.trim()) {
          observations.push({
            entity_id: entityId,
            content: note,
            observation_type: 'fact',
            category: 'note',
            confidence_score: 0.8,
            source: 'manual',
            source_reference: `original_note_${index}`
          });
        }
      });
    }

    return observations;
  }

  /**
   * Extract observations from company data
   */
  private extractObservationsFromCompany(entityId: string, company: Organization): CreateObservationRequest[] {
    const observations: CreateObservationRequest[] = [];

    if (company.industry) {
      observations.push({
        entity_id: entityId,
        content: company.industry,
        observation_type: 'fact',
        category: 'industry',
        confidence_score: 0.9,
        source: 'manual'
      });
    }

    if (company.size) {
      observations.push({
        entity_id: entityId,
        content: company.size,
        observation_type: 'fact',
        category: 'company_size',
        confidence_score: 0.8,
        source: 'manual'
      });
    }

    if (company.location) {
      observations.push({
        entity_id: entityId,
        content: company.location,
        observation_type: 'fact',
        category: 'location',
        confidence_score: 0.9,
        source: 'manual'
      });
    }

    if (company.description) {
      observations.push({
        entity_id: entityId,
        content: company.description,
        observation_type: 'fact',
        category: 'description',
        confidence_score: 0.7,
        source: 'manual'
      });
    }

    // Social profiles
    if (company.linkedin) {
      observations.push({
        entity_id: entityId,
        content: company.linkedin,
        observation_type: 'identity',
        category: 'linkedin_profile',
        confidence_score: 1.0,
        source: 'manual'
      });
    }

    return observations;
  }

  /**
   * Helper methods for database operations
   */
  private async createEntity(id: string, entity: CreateEntityRequest): Promise<ServiceResult<void>> {
    return safeExecute(async () => {
      // Validate required parameters
      const idCheck = ErrorMigrationHelpers.requireParam(id, 'Entity ID', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createEntity'
      });
      if (typeof idCheck !== 'string') throw new Error(idCheck.error!);

      const nameCheck = ErrorMigrationHelpers.requireParam(entity.name, 'Entity name', {
        service: 'KnowledgeGraphMigrator', 
        operation: 'createEntity'
      });
      if (typeof nameCheck !== 'string') throw new Error(nameCheck.error!);

      await this.db.dbRun(`
        INSERT INTO entities (
          id, name, type, subtype, metadata, confidence_score, source, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `, [
        id,
        entity.name,
        entity.type,
        entity.subtype || null,
        JSON.stringify(entity.metadata || {}),
        entity.confidence_score || 1.0,
        entity.source || 'manual'
      ]);
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'createEntity'
    });
  }

  private async createObservation(observation: CreateObservationRequest): Promise<ServiceResult<void>> {
    return safeExecute(async () => {
      // Validate required parameters
      const entityIdCheck = ErrorMigrationHelpers.requireParam(observation.entity_id, 'Entity ID', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createObservation'
      });
      if (typeof entityIdCheck !== 'string') throw new Error(entityIdCheck.error!);

      const contentCheck = ErrorMigrationHelpers.requireParam(observation.content, 'Observation content', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createObservation'
      });
      if (typeof contentCheck !== 'string') throw new Error(contentCheck.error!);

      const id = uuidv4();
      await this.db.dbRun(`
        INSERT INTO observations (
          id, entity_id, content, observation_type, category, value_type, 
          confidence_score, source, source_reference, tags, validated_by_user,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `, [
        id,
        observation.entity_id,
        observation.content,
        observation.observation_type,
        observation.category || null,
        observation.value_type || 'text',
        observation.confidence_score || 1.0,
        observation.source || 'manual',
        observation.source_reference || null,
        observation.tags || null,
        false
      ]);
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'createObservation'
    });
  }

  private async createEntityRelation(id: string, relation: CreateEntityRelationRequest): Promise<ServiceResult<void>> {
    return safeExecute(async () => {
      // Validate required parameters
      const idCheck = ErrorMigrationHelpers.requireParam(id, 'Relation ID', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createEntityRelation'
      });
      if (typeof idCheck !== 'string') throw new Error(idCheck.error!);

      const fromEntityCheck = ErrorMigrationHelpers.requireParam(relation.from_entity_id, 'From Entity ID', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createEntityRelation'
      });
      if (typeof fromEntityCheck !== 'string') throw new Error(fromEntityCheck.error!);

      const toEntityCheck = ErrorMigrationHelpers.requireParam(relation.to_entity_id, 'To Entity ID', {
        service: 'KnowledgeGraphMigrator',
        operation: 'createEntityRelation'
      });
      if (typeof toEntityCheck !== 'string') throw new Error(toEntityCheck.error!);

      await this.db.dbRun(`
        INSERT INTO entity_relations (
          id, from_entity_id, to_entity_id, relation_type, relation_subtype,
          strength, confidence_score, is_bidirectional, start_date, end_date,
          metadata, source, source_reference, tags, validated_by_user,
          interaction_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `, [
        id,
        relation.from_entity_id,
        relation.to_entity_id,
        relation.relation_type,
        relation.relation_subtype || null,
        relation.strength || 1.0,
        relation.confidence_score || 1.0,
        relation.is_bidirectional || false,
        relation.start_date || null,
        relation.end_date || null,
        JSON.stringify(relation.metadata || {}),
        relation.source || 'manual',
        relation.source_reference || null,
        relation.tags || null,
        false,
        0
      ]);
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'createEntityRelation'
    });
  }

  private async updateKnowledgeGraphMetadata(stats: any): Promise<ServiceResult<void>> {
    return safeExecute(async () => {
      // Validate stats parameter
      const statsCheck = ErrorMigrationHelpers.requireParam(stats, 'Migration stats', {
        service: 'KnowledgeGraphMigrator',
        operation: 'updateKnowledgeGraphMetadata'
      });
      if (typeof statsCheck !== 'object') throw new Error(statsCheck.error!);

      const updates = [
        ['entity_count', stats.entities_created.toString()],
        ['observation_count', stats.observations_created.toString()],
        ['relation_count', stats.relations_created.toString()],
        ['last_migration_date', new Date().toISOString()],
        ['migration_stats', JSON.stringify(stats)]
      ];

      for (const [key, value] of updates) {
        await this.db.dbRun(`
          INSERT OR REPLACE INTO knowledge_graph_metadata (key, value, updated_at) 
          VALUES (?, ?, datetime('now'))
        `, [key, value]);
      }
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'updateKnowledgeGraphMetadata'
    });
  }

  /**
   * Utility method to check migration status
   */
  async getMigrationStatus(): Promise<ServiceResult<{
    is_migrated: boolean;
    stats?: any;
    last_migration_date?: string;
  }>> {
    return safeExecute(async () => {
      const metadata = await this.db.dbGet(`
        SELECT value FROM knowledge_graph_metadata WHERE key = 'migration_stats'
      `);
      
      const lastMigration = await this.db.dbGet(`
        SELECT value FROM knowledge_graph_metadata WHERE key = 'last_migration_date'
      `);

      if (metadata && metadata.value) {
        return {
          is_migrated: true,
          stats: JSON.parse(metadata.value),
          last_migration_date: lastMigration?.value
        };
      }
      
      return { is_migrated: false };
    }, {
      service: 'KnowledgeGraphMigrator',
      operation: 'getMigrationStatus',
      logLevel: 'warn'
    });
  }
}

/**
 * CLI script to run the migration
 */
export async function runKnowledgeGraphMigration(databaseService: DatabaseServiceType): Promise<ServiceResult<void>> {
  return safeExecute(async () => {
    const migrator = new KnowledgeGraphMigrator(databaseService);
    
    // Check if already migrated
    const statusResult = await migrator.getMigrationStatus();
    if (!statusResult.success) {
      throw new Error(`Failed to check migration status: ${statusResult.error}`);
    }
    
    const status = statusResult.data!;
    if (status.is_migrated) {
      logger.info('Knowledge graph already migrated:', status.stats);
      logger.info('Last migration date:', { date: status.last_migration_date });
      return;
    }

    // Run migration
    const migrationResult = await migrator.migrateAllData();
    if (!migrationResult.success) {
      throw new Error(`Migration failed: ${migrationResult.error}`);
    }
    
    logger.info('Knowledge graph migration completed successfully:', migrationResult.data);
  }, {
    service: 'KnowledgeGraphMigrator',
    operation: 'runKnowledgeGraphMigration'
  });
}
