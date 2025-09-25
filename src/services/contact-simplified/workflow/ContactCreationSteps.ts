/**
 * ContactCreationSteps - Concrete workflow steps for contact creation
 *
 * Implements the 6-step streamlined contact creation workflow
 * using the Chain of Responsibility pattern.
 */

import { WorkflowStep, WorkflowContext } from './WorkflowStep';
import { ServiceResult } from '../../../types/services';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import { logger } from '../../../utils/logger';
import { EntityService } from '../../kg/EntityService';
import { SearchService } from '../../kg/SearchService';
import { ContactIntelligenceService } from '../ContactIntelligenceService';
import { TransactionManager } from '../../kg/TransactionManager';

/**
 * Step 1: Validate contact information
 */
export class ValidationStep extends WorkflowStep {
  constructor(private entityService: EntityService) {
    super('validation');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const { information } = context.data;

    if (!information?.firstName || !information?.lastName) {
      return ServiceResultBuilder.error('First and last name are required');
    }

    // Validate email format if provided
    if (information.emails?.length) {
      for (const email of information.emails) {
        if (!this.isValidEmail(email.value)) {
          return ServiceResultBuilder.error(`Invalid email: ${email.value}`);
        }
      }
    }

    // Validate phone format if provided
    if (information.phones?.length) {
      for (const phone of information.phones) {
        if (!this.isValidPhone(phone.value)) {
          return ServiceResultBuilder.error(`Invalid phone: ${phone.value}`);
        }
      }
    }

    logger.debug('Contact information validated', { information });
    return ServiceResultBuilder.success(context);
  }

  private isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  private isValidPhone(phone: string): boolean {
    const phoneRegex = /^[\d\s\-\+\(\)]+$/;
    return phoneRegex.test(phone) && phone.replace(/\D/g, '').length >= 10;
  }
}

/**
 * Step 2: Check for duplicates
 */
export class DeduplicationStep extends WorkflowStep {
  constructor(private searchService: SearchService) {
    super('deduplication');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const { information, deduplication } = context.data;

    // Skip if explicitly requested
    if (deduplication?.skipDuplicateCheck) {
      return ServiceResultBuilder.success(context);
    }

    // Search for duplicates using semantic search
    const searchResult = await this.searchService.semanticSearch({
      query: `${information.firstName} ${information.lastName} ${information.emails?.[0]?.value || ''}`,
      entity_types: ['Contact'],
      limit: 5,
      similarity_threshold: 0.8,
    });

    if (
      searchResult.success &&
      searchResult.data &&
      searchResult.data.length > 0
    ) {
      context.data.deduplication = {
        hasDuplicates: true,
        confidence: searchResult.data[0].score || 0.9,
        possibleDuplicates: searchResult.data.map((r) => r.entity),
        action: deduplication?.action || 'create_new',
      };

      // Check if we should merge
      if (deduplication?.action === 'merge') {
        context.data.deduplication.contactId = searchResult.data[0].entity.id;
      }
    } else {
      context.data.deduplication = {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
      };
    }

    logger.debug('Deduplication check completed', {
      hasDuplicates: context.data.deduplication.hasDuplicates,
    });

    return ServiceResultBuilder.success(context);
  }
}

/**
 * Step 3: Create or update contact entity
 */
export class ContactEntityStep extends WorkflowStep {
  constructor(
    private entityService: EntityService,
    private transactionManager: TransactionManager
  ) {
    super('contactEntity');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const { information, deduplication } = context.data;

    // Use executeWithRetry instead of executeTransaction
    const txResult = await this.transactionManager.executeWithRetry(
      async () => {
        let contactEntity;

        if (deduplication?.contactId && deduplication?.action === 'merge') {
          // Update existing contact
          const updateResult = await this.entityService.updateEntity({
            id: deduplication.contactId,
            data: {
              first_name: information.firstName,
              last_name: information.lastName,
              job_title: information.jobTitle,
              notes: information.notes,
            },
            userId: 'system',
          });

          if (!updateResult.success) {
            throw new Error('Failed to update contact');
          }

          contactEntity = updateResult.data;
        } else {
          // Create new contact
          const createResult = await this.entityService.createEntity({
            type: 'Contact',
            data: {
              first_name: information.firstName,
              last_name: information.lastName,
              job_title: information.jobTitle,
              notes: information.notes,
            },
          });

          if (!createResult.success) {
            throw new Error('Failed to create contact');
          }

          contactEntity = createResult.data;
        }

        context.data.contactEntity = contactEntity;
        context.data.contactId = contactEntity.id;

        logger.debug('Contact entity processed', {
          contactId: contactEntity.id,
        });
        return context;
      }
    );

    return txResult;
  }
}

/**
 * Step 4: Process company relationship
 */
export class CompanyRelationshipStep extends WorkflowStep {
  constructor(
    private entityService: EntityService,
    private relationshipService: any // RelationshipService
  ) {
    super('companyRelationship');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const { company, contactId } = context.data;

    if (!company?.company || company?.skipCompany) {
      return ServiceResultBuilder.success(context);
    }

    try {
      let companyEntity;

      if (company.company.id) {
        // Use existing company
        const result = await this.entityService.getEntity(company.company.id);
        if (result.success) {
          companyEntity = result.data;
        }
      }

      if (!companyEntity) {
        // Create new company
        const createResult = await this.entityService.createEntity({
          type: 'Company',
          data: {
            name: company.company.name,
            domain: company.company.domain,
            industry: company.company.industry,
            size: company.company.size,
            location: company.company.location,
          },
        });

        if (createResult.success) {
          companyEntity = createResult.data;
          context.data.isNewCompany = true;
        }
      }

      if (companyEntity) {
        // Create employment relationship
        const relationResult = await this.relationshipService.createRelation(
          contactId,
          companyEntity.id,
          'works_at',
          {
            title: company.employment?.title,
            startDate: company.employment?.startDate,
            isCurrent: company.employment?.isCurrent,
          }
        );

        if (relationResult.success) {
          context.data.companyId = companyEntity.id;
          context.data.relationshipIds = [
            ...(context.data.relationshipIds || []),
            relationResult.data.id,
          ];
        }
      }

      logger.debug('Company relationship processed', {
        companyId: context.data.companyId,
      });

      return ServiceResultBuilder.success(context);
    } catch (error) {
      logger.warn('Failed to process company relationship', { error });
      // Continue even if company processing fails
      return ServiceResultBuilder.success(context);
    }
  }

  protected shouldContinueOnError(): boolean {
    return true; // Company processing is optional
  }
}

/**
 * Step 5: Apply AI enhancements
 */
export class AIEnhancementStep extends WorkflowStep {
  constructor(private intelligenceService: ContactIntelligenceService) {
    super('aiEnhancement');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const { contactId } = context.data;

    try {
      // Generate insights
      const insightsResult =
        await this.intelligenceService.generateInsights(contactId);

      if (insightsResult.success && insightsResult.data) {
        context.data.insights = insightsResult.data;
      }

      // Skip enrichment for now as the method doesn't exist
      // TODO: Implement enrichContactData method
      const enrichResult = { success: false, data: null };

      if (enrichResult.success && enrichResult.data) {
        context.data.enrichments = enrichResult.data;
      }

      logger.debug('AI enhancements applied', { contactId });
      return ServiceResultBuilder.success(context);
    } catch (error) {
      logger.warn('AI enhancement failed', { error });
      // Continue even if AI fails
      return ServiceResultBuilder.success(context);
    }
  }

  protected shouldContinueOnError(): boolean {
    return true; // AI enhancement is optional
  }
}

/**
 * Step 6: Finalize and return result
 */
export class FinalizationStep extends WorkflowStep {
  constructor() {
    super('finalization');
  }

  protected async process(
    context: WorkflowContext
  ): Promise<ServiceResult<WorkflowContext>> {
    const {
      contactId,
      contactEntity,
      companyId,
      isNewCompany,
      relationshipIds = [],
    } = context.data;

    const result = {
      contactId,
      isNewContact: !context.data.deduplication?.contactId,
      companyId,
      isNewCompany,
      relationshipIds,
      contact: contactEntity,
    };

    context.data.result = result;

    logger.info('Contact workflow completed', {
      contactId,
      isNewContact: result.isNewContact,
    });

    return ServiceResultBuilder.success(context);
  }
}
