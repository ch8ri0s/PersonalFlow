/**
 * ContactObservationManager - Observation Operations
 *
 * Manages observations and insights for contacts
 * in the Knowledge Graph architecture.
 */

import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import { Contact } from '../../../types/database';
import {
  Observation,
  CreateObservationRequest,
} from '../../../types/knowledgeGraph';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import {
  withServiceErrorHandling,
  createErrorContext,
} from '../../../utils/serviceErrorHandler';
import { ContactEntityManager } from './ContactEntityManager';
import type KnowledgeGraphService from '../../KnowledgeGraphService';

export class ContactObservationManager {
  constructor(
    private entityManager: ContactEntityManager,
    private knowledgeGraphService: KnowledgeGraphService
  ) {}

  /**
   * Add an observation to a contact's entity
   */
  async addObservation(
    contactId: string,
    observation: string | { content: string },
    type: string = 'general'
  ): Promise<ServiceResult<Observation>> {
    return withServiceErrorHandling(
      async () => {
        // Ensure entity exists
        let entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          const createResult =
            await this.entityManager.createEntityFromContact(contactId);
          if (!createResult.success || !createResult.data) {
            return ServiceResultBuilder.error(
              'Failed to create or find entity'
            );
          }
          entity_id = createResult.data.id;
        }

        // Extract content from observation
        const content =
          typeof observation === 'string' ? observation : observation.content;

        // Create observation
        const observationRequest: CreateObservationRequest = {
          entity_id,
          observation_type: type as any,
          content,
          source: 'manual' as const,
        };

        const result =
          await this.knowledgeGraphService.addObservation(observationRequest);
        if (!result.success) {
          return ServiceResultBuilder.error('Failed to create observation');
        }

        logger.info('Added observation to contact entity');
        return result;
      },
      createErrorContext('addObservation', 'ContactObservationManager', {
        contactId,
        type,
      }),
      'Observation Creation'
    );
  }

  /**
   * Get all observations for a contact
   */
  async getObservations(
    contactId: string
  ): Promise<ServiceResult<Observation[]>> {
    return withServiceErrorHandling(
      async () => {
        const entity_id = this.entityManager.getEntityMapping(contactId);
        if (!entity_id) {
          return ServiceResultBuilder.success([]);
        }

        const result = await this.knowledgeGraphService.getObservations({
          entity_id,
        });
        if (!result.success) {
          return ServiceResultBuilder.success([]);
        }

        return result;
      },
      createErrorContext('getObservations', 'ContactObservationManager', {
        contactId,
      }),
      'Observation Retrieval'
    );
  }

  /**
   * Add initial observations when creating a contact entity
   */
  async addInitialObservations(
    entity_id: string,
    contact: Contact
  ): Promise<void> {
    const observations: CreateObservationRequest[] = [];

    // Add job information as observation
    if (contact.job_title && contact.company) {
      observations.push({
        entity_id,
        observation_type: 'identity' as const,
        content: `Works as ${contact.job_title} at ${contact.company}`,
      });
    }

    // Add contact methods as observations
    if (contact.email) {
      observations.push({
        entity_id,
        observation_type: 'identity' as const,
        content: `Email: ${contact.email}`,
      });
    }

    if (contact.phone) {
      observations.push({
        entity_id,
        observation_type: 'identity' as const,
        content: `Phone: ${contact.phone}`,
      });
    }

    // Add notes as observation
    if (contact.notes) {
      observations.push({
        entity_id,
        observation_type: 'fact' as const,
        content: contact.notes,
      });
    }

    // Create all observations
    for (const obs of observations) {
      try {
        await this.knowledgeGraphService.addObservation(obs);
      } catch (error) {
        logger.warn('Failed to create initial observation', {
          error,
          observation: obs,
        });
      }
    }
  }
}
