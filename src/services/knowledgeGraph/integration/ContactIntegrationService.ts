// @ts-nocheck
/**
 * Contact Integration Service
 * 
 * Handles integration between existing contact data and knowledge graph entities.
 * Manages contact-to-entity mapping, synchronization, and person entity creation.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type { Contact } from '../../../types/database';
import type {
  Entity,
  Observation,
  ContactEntity
} from '../../../types/knowledgeGraph';
import type {
  ContactIntegrationResult,
  ValidationResult
} from '../types';

export class ContactIntegrationService {
  private db: DatabaseServiceType;

  constructor(db: DatabaseServiceType) {
    this.db = db;
  }

  /**
   * Link an existing contact to a knowledge graph entity
   */
  async linkContactToEntity(
    contactId: string,
    entityId: string,
    isPrimary: boolean = true
  ): Promise<ServiceResult<ContactEntity>> {
    try {
      // Validate inputs
      const validation = await this.validateContactEntityLink(contactId, entityId);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid contact-entity link: ${validation.errors.join(', ')}`
        };
      }

      // Check if link already exists
      const existingQuery = `
        SELECT id FROM contact_entities
        WHERE contact_id = ? AND entity_id = ?
      `;
      
      const existingRow = await this.db.prepare(existingQuery).get(contactId, entityId);
      if (existingRow) {
        return {
          success: false,
          error: 'Contact-entity link already exists'
        };
      }

      // If this is a primary link, unset any existing primary links for this contact
      if (isPrimary) {
        await this.unsetPrimaryLinks(contactId);
      }

      const contactEntity: ContactEntity = {
        id: uuidv4(),
        contact_id: contactId,
        entity_id: entityId,
        is_primary: isPrimary,
        created_at: new Date().toISOString(),
        metadata: {}
      };

      const insertQuery = `
        INSERT INTO contact_entities (id, contact_id, entity_id, is_primary, created_at, metadata)
        VALUES (?, ?, ?, ?, ?, ?)
      `;

      const result = await this.db.prepare(insertQuery).run(
        contactEntity.id,
        contactEntity.contact_id,
        contactEntity.entity_id,
        contactEntity.is_primary ? 1 : 0,
        contactEntity.created_at,
        JSON.stringify(contactEntity.metadata)
      );

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Failed to create contact-entity link'
        };
      }

      logger.info('Contact linked to entity successfully', {
        contactId,
        entityId,
        isPrimary,
        linkId: contactEntity.id
      });

      return { success: true, data: contactEntity };

    } catch (error) {
      logger.error('Failed to link contact to entity', { error, contactId, entityId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Create a person entity from contact data
   */
  async createPersonFromContact(contact: Contact): Promise<ServiceResult<{entity: Entity, observations: Observation[]}>> {
    try {
      // Validate contact data
      const validation = this.validateContactData(contact);
      if (!validation.isValid) {
        return {
          success: false,
          error: `Invalid contact data: ${validation.errors.join(', ')}`
        };
      }

      // Check if entity already exists for this contact
      const existingEntityResult = await this.getEntityByContactId(contact.id);
      if (existingEntityResult.success && existingEntityResult.data) {
        return {
          success: false,
          error: 'Entity already exists for this contact'
        };
      }

      // Create person entity
      const entity: Entity = {
        id: uuidv4(),
        type: 'person',
        name: this.buildPersonName(contact),
        properties: this.extractContactProperties(contact),
        metadata: {
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          confidence_score: 0.9,
          source: 'contact_import',
          source_id: contact.id
        }
      };

      // Insert entity
      const entityQuery = `
        INSERT INTO entities (id, type, name, properties, metadata)
        VALUES (?, ?, ?, ?, ?)
      `;

      const entityResult = await this.db.prepare(entityQuery).run(
        entity.id,
        entity.type,
        entity.name,
        JSON.stringify(entity.properties),
        JSON.stringify(entity.metadata)
      );

      if (entityResult.changes === 0) {
        return {
          success: false,
          error: 'Failed to create entity'
        };
      }

      // Create observations from contact data
      const observations = await this.createObservationsFromContact(entity.id, contact);

      // Link contact to entity
      await this.linkContactToEntity(contact.id, entity.id, true);

      logger.info('Person entity created from contact', {
        contactId: contact.id,
        entityId: entity.id,
        observationCount: observations.length
      });

      return { 
        success: true, 
        data: { entity, observations } 
      };

    } catch (error) {
      logger.error('Failed to create person from contact', { error, contactId: contact.id });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Synchronize contact data with linked entity
   */
  async syncContactToEntity(contactId: string): Promise<ServiceResult<ContactIntegrationResult>> {
    try {
      // Get contact data
      const contact = await this.getContactById(contactId);
      if (!contact) {
        return {
          success: false,
          error: 'Contact not found'
        };
      }

      // Get linked entity
      const entityResult = await this.getEntityByContactId(contactId);
      if (!entityResult.success || !entityResult.data) {
        return {
          success: false,
          error: 'No linked entity found for contact'
        };
      }

      const entity = entityResult.data;

      // Update entity with contact data
      const updatedEntity = await this.updateEntityFromContact(entity, contact);
      
      // Create/update observations
      const observations = await this.syncObservationsFromContact(entity.id, contact);

      const result: ContactIntegrationResult = {
        entityId: entity.id,
        contactId: contactId,
        observationsCreated: observations.length,
        relationsCreated: 0, // Relations would be created separately
        warnings: []
      };

      logger.info('Contact synchronized with entity', {
        contactId,
        entityId: entity.id,
        observationsCreated: observations.length
      });

      return { success: true, data: result };

    } catch (error) {
      logger.error('Failed to sync contact to entity', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get entity by contact ID
   */
  async getEntityByContactId(contactId: string): Promise<ServiceResult<Entity | null>> {
    try {
      const query = `
        SELECT e.id, e.type, e.name, e.properties, e.metadata
        FROM entities e
        JOIN contact_entities ce ON e.id = ce.entity_id
        WHERE ce.contact_id = ? AND ce.is_primary = 1
        LIMIT 1
      `;

      const row = await this.db.prepare(query).get(contactId);

      if (!row) {
        return { success: true, data: null };
      }

      const entity: Entity = {
        id: row.id,
        type: row.type,
        name: row.name,
        properties: JSON.parse(row.properties || '{}'),
        metadata: JSON.parse(row.metadata || '{}')
      };

      return { success: true, data: entity };

    } catch (error) {
      logger.error('Failed to get entity by contact ID', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Get contact-entity links for a contact
   */
  async getContactEntityLinks(contactId: string): Promise<ServiceResult<ContactEntity[]>> {
    try {
      const query = `
        SELECT id, contact_id, entity_id, is_primary, created_at, metadata
        FROM contact_entities
        WHERE contact_id = ?
        ORDER BY is_primary DESC, created_at DESC
      `;

      const rows = await this.db.prepare(query).all(contactId);
      
      const links: ContactEntity[] = rows.map(row => ({
        id: row.id,
        contact_id: row.contact_id,
        entity_id: row.entity_id,
        is_primary: row.is_primary === 1,
        created_at: row.created_at,
        metadata: JSON.parse(row.metadata || '{}')
      }));

      return { success: true, data: links };

    } catch (error) {
      logger.error('Failed to get contact entity links', { error, contactId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Remove contact-entity link
   */
  async removeContactEntityLink(contactId: string, entityId: string): Promise<ServiceResult<boolean>> {
    try {
      const query = `
        DELETE FROM contact_entities
        WHERE contact_id = ? AND entity_id = ?
      `;

      const result = await this.db.prepare(query).run(contactId, entityId);

      if (result.changes === 0) {
        return {
          success: false,
          error: 'Contact-entity link not found'
        };
      }

      logger.info('Contact-entity link removed', { contactId, entityId });

      return { success: true, data: true };

    } catch (error) {
      logger.error('Failed to remove contact-entity link', { error, contactId, entityId });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  /**
   * Private helper methods
   */

  private async validateContactEntityLink(contactId: string, entityId: string): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check if contact exists
    const contactExists = await this.contactExists(contactId);
    if (!contactExists) {
      errors.push('Contact does not exist');
    }

    // Check if entity exists
    const entityExists = await this.entityExists(entityId);
    if (!entityExists) {
      errors.push('Entity does not exist');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private validateContactData(contact: Contact): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!contact.id) {
      errors.push('Contact ID is required');
    }

    if (!contact.first_name && !contact.last_name) {
      errors.push('Contact must have at least first name or last name');
    }

    if (!contact.email && !contact.phone) {
      warnings.push('Contact has no email or phone number');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private buildPersonName(contact: Contact): string {
    const parts: string[] = [];
    
    if (contact.first_name) parts.push(contact.first_name);
    if (contact.last_name) parts.push(contact.last_name);
    
    return parts.join(' ') || contact.email || 'Unknown Person';
  }

  private extractContactProperties(contact: Contact): Record<string, any> {
    const properties: Record<string, any> = {};

    if (contact.first_name) properties.firstName = contact.first_name;
    if (contact.last_name) properties.lastName = contact.last_name;
    if (contact.email) properties.email = contact.email;
    if (contact.phone) properties.phone = contact.phone;
    if (contact.company) properties.company = contact.company;
    if (contact.title) properties.title = contact.title;
    if (contact.linkedin) properties.linkedInUrl = contact.linkedin;
    if (contact.notes) properties.notes = contact.notes;

    return properties;
  }

  private async createObservationsFromContact(entityId: string, contact: Contact): Promise<Observation[]> {
    const observations: Observation[] = [];

    // Email observation
    if (contact.email) {
      observations.push(this.createObservation(
        entityId,
        'contact_info',
        'email',
        contact.email,
        0.95,
        'contact_import',
        contact.id
      ));
    }

    // Phone observation
    if (contact.phone) {
      observations.push(this.createObservation(
        entityId,
        'contact_info',
        'phone',
        contact.phone,
        0.95,
        'contact_import',
        contact.id
      ));
    }

    // Company observation
    if (contact.company) {
      observations.push(this.createObservation(
        entityId,
        'professional',
        'company',
        contact.company,
        0.9,
        'contact_import',
        contact.id
      ));
    }

    // Title observation
    if (contact.title) {
      observations.push(this.createObservation(
        entityId,
        'professional',
        'title',
        contact.title,
        0.9,
        'contact_import',
        contact.id
      ));
    }

    // LinkedIn observation
    if (contact.linkedin) {
      observations.push(this.createObservation(
        entityId,
        'social',
        'linkedin_url',
        contact.linkedin,
        0.95,
        'contact_import',
        contact.id
      ));
    }

    // Insert all observations
    for (const observation of observations) {
      const query = `
        INSERT INTO observations (id, entity_id, category, type, value, confidence, source, source_id, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;

      await this.db.prepare(query).run(
        observation.id,
        observation.entity_id,
        observation.category,
        observation.type,
        JSON.stringify(observation.value),
        observation.confidence,
        observation.source,
        observation.source_id,
        JSON.stringify(observation.metadata)
      );
    }

    return observations;
  }

  private createObservation(
    entityId: string,
    category: string,
    type: string,
    value: any,
    confidence: number,
    source: string,
    sourceId: string
  ): Observation {
    return {
      id: uuidv4(),
      entity_id: entityId,
      category,
      type,
      value,
      confidence,
      source,
      source_id: sourceId,
      metadata: {
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }
    };
  }

  private async syncObservationsFromContact(entityId: string, contact: Contact): Promise<Observation[]> {
    // Get existing observations
    const existingQuery = `
      SELECT type, id
      FROM observations
      WHERE entity_id = ? AND source = 'contact_import' AND source_id = ?
    `;

    const existingRows = await this.db.prepare(existingQuery).all(entityId, contact.id);
    const existingTypes = new Set(existingRows.map(row => row.type));

    const observations: Observation[] = [];

    // Update or create observations
    const contactObservations = [
      { type: 'email', value: contact.email, category: 'contact_info' },
      { type: 'phone', value: contact.phone, category: 'contact_info' },
      { type: 'company', value: contact.company, category: 'professional' },
      { type: 'title', value: contact.title, category: 'professional' },
      { type: 'linkedin_url', value: contact.linkedin, category: 'social' }
    ].filter(obs => obs.value); // Only include observations with values

    for (const obsData of contactObservations) {
      if (existingTypes.has(obsData.type)) {
        // Update existing observation
        const updateQuery = `
          UPDATE observations
          SET value = ?, metadata = JSON_SET(metadata, '$.updated_at', ?)
          WHERE entity_id = ? AND type = ? AND source = 'contact_import' AND source_id = ?
        `;

        await this.db.prepare(updateQuery).run(
          JSON.stringify(obsData.value),
          new Date().toISOString(),
          entityId,
          obsData.type,
          contact.id
        );
      } else {
        // Create new observation
        const observation = this.createObservation(
          entityId,
          obsData.category,
          obsData.type,
          obsData.value,
          0.9,
          'contact_import',
          contact.id
        );

        const insertQuery = `
          INSERT INTO observations (id, entity_id, category, type, value, confidence, source, source_id, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        await this.db.prepare(insertQuery).run(
          observation.id,
          observation.entity_id,
          observation.category,
          observation.type,
          JSON.stringify(observation.value),
          observation.confidence,
          observation.source,
          observation.source_id,
          JSON.stringify(observation.metadata)
        );

        observations.push(observation);
      }
    }

    return observations;
  }

  private async updateEntityFromContact(entity: Entity, contact: Contact): Promise<Entity> {
    const updatedEntity: Entity = {
      ...entity,
      name: this.buildPersonName(contact),
      properties: {
        ...entity.properties,
        ...this.extractContactProperties(contact)
      },
      metadata: {
        ...entity.metadata,
        updated_at: new Date().toISOString(),
        last_contact_sync: new Date().toISOString()
      }
    };

    const updateQuery = `
      UPDATE entities
      SET name = ?, properties = ?, metadata = ?
      WHERE id = ?
    `;

    await this.db.prepare(updateQuery).run(
      updatedEntity.name,
      JSON.stringify(updatedEntity.properties),
      JSON.stringify(updatedEntity.metadata),
      entity.id
    );

    return updatedEntity;
  }

  private async unsetPrimaryLinks(contactId: string): Promise<void> {
    const query = `
      UPDATE contact_entities
      SET is_primary = 0
      WHERE contact_id = ? AND is_primary = 1
    `;

    await this.db.prepare(query).run(contactId);
  }

  private async contactExists(contactId: string): Promise<boolean> {
    try {
      const query = `SELECT 1 FROM contacts WHERE id = ? LIMIT 1`;
      const row = await this.db.prepare(query).get(contactId);
      return !!row;
    } catch {
      return false;
    }
  }

  private async entityExists(entityId: string): Promise<boolean> {
    try {
      const query = `SELECT 1 FROM entities WHERE id = ? LIMIT 1`;
      const row = await this.db.prepare(query).get(entityId);
      return !!row;
    } catch {
      return false;
    }
  }

  private async getContactById(contactId: string): Promise<Contact | null> {
    try {
      const query = `
        SELECT id, first_name, last_name, email, phone, company, title, linkedin, notes
        FROM contacts
        WHERE id = ?
      `;

      const row = await this.db.prepare(query).get(contactId);
      return row || null;

    } catch (error) {
      logger.error('Failed to get contact by ID', { error, contactId });
      return null;
    }
  }
}