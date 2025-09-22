/**
 * Contact Services Registration
 *
 * This file contains the registration logic for the simplified contact services.
 * It should be integrated into ServiceRegistry.ts to replace the existing
 * contact service registrations.
 */

import { ServiceLifecycle, ServiceCategory } from './DIContainer';
import { ContactCoreService } from '../contact-simplified/ContactCoreService';
import { ContactDeduplicationService } from '../contact-simplified/ContactDeduplicationService';
import { ContactIntelligenceService } from '../contact-simplified/ContactIntelligenceService';
import { ContactKnowledgeGraphAdapter } from '../contact-simplified/ContactKnowledgeGraphAdapter';
import { ContactWorkflowOrchestrator as SimplifiedContactWorkflowOrchestrator } from '../contact-simplified/ContactWorkflowOrchestrator';
import { ContactService } from '../contact-simplified/ContactServiceFacade';

/**
 * Register simplified contact services
 * This should replace the existing contact service registrations in ServiceRegistry
 */
export function registerSimplifiedContactServices(registry: any): void {
  // ============================================
  // Core Contact Services (Always Available)
  // ============================================

  // 1. ContactCoreService - Foundation layer
  registry.register(
    {
      id: 'contactCoreService',
      factory: (db: any) => {
        return new ContactCoreService(db);
      },
      dependencies: ['db'],
      description: 'Core contact CRUD operations and basic management',
      tags: ['contact', 'core', 'crud'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // 2. ContactDeduplicationService - Always available with graceful degradation
  registry.register(
    {
      id: 'contactDeduplicationService',
      factory: (contactCoreService: any, embeddingsService?: any, vectorStoreService?: any, aiService?: any) => {
        return new ContactDeduplicationService(
          contactCoreService,
          embeddingsService,
          vectorStoreService,
          aiService
        );
      },
      dependencies: ['contactCoreService'],
      optionalDependencies: ['embeddingsService', 'vectorStoreService', 'aiService'],
      optional: false, // Always available
      backgroundInit: false, // Initialize immediately
      description: 'Contact deduplication with fuzzy matching and optional vector similarity',
      tags: ['contact', 'deduplication', 'fuzzy-matching'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // 3. ContactIntelligenceService - AI enhancement with graceful degradation
  registry.register(
    {
      id: 'contactIntelligenceService',
      factory: (contactCoreService: any, aiService?: any, companyService?: any) => {
        return new ContactIntelligenceService(
          contactCoreService,
          aiService,
          companyService
        );
      },
      dependencies: ['contactCoreService'],
      optionalDependencies: ['aiService', 'companyService'],
      optional: false, // Always available with degraded functionality
      backgroundInit: false,
      description: 'AI-powered contact enhancement and intelligence',
      tags: ['contact', 'intelligence', 'ai', 'enhancement'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // 4. ContactKnowledgeGraphAdapter - Clean KG integration
  registry.register(
    {
      id: 'contactKnowledgeGraphAdapter',
      factory: (contactCoreService: any, knowledgeGraphService: any) => {
        return new ContactKnowledgeGraphAdapter(
          contactCoreService,
          knowledgeGraphService
        );
      },
      dependencies: ['contactCoreService', 'knowledgeGraphService'],
      description: 'Knowledge Graph integration adapter for contacts',
      tags: ['contact', 'knowledge-graph', 'adapter'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // 5. SimplifiedContactWorkflowOrchestrator - Business workflows
  registry.register(
    {
      id: 'simplifiedContactWorkflowOrchestrator',
      factory: (
        contactCoreService: any,
        contactDeduplicationService: any,
        contactIntelligenceService: any,
        contactKnowledgeGraphAdapter: any,
        companyService: any
      ) => {
        return new SimplifiedContactWorkflowOrchestrator(
          contactCoreService,
          contactDeduplicationService,
          contactIntelligenceService,
          contactKnowledgeGraphAdapter,
          companyService
        );
      },
      dependencies: [
        'contactCoreService',
        'contactDeduplicationService',
        'contactIntelligenceService',
        'contactKnowledgeGraphAdapter',
        'companyService'
      ],
      description: 'Simplified contact workflow orchestration',
      tags: ['contact', 'workflow', 'orchestration'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // ============================================
  // Facade for Backward Compatibility
  // ============================================

  // ContactService Facade - Replaces the old ContactService
  // This registration should replace both 'baseContactService' and 'contactService'
  registry.register(
    {
      id: 'contactService',
      factory: (
        contactCoreService: any,
        contactDeduplicationService: any,
        contactIntelligenceService: any,
        contactKnowledgeGraphAdapter: any,
        simplifiedContactWorkflowOrchestrator: any
      ) => {
        return new ContactService(
          contactCoreService,
          contactDeduplicationService,
          contactIntelligenceService,
          contactKnowledgeGraphAdapter,
          simplifiedContactWorkflowOrchestrator
        );
      },
      dependencies: [
        'contactCoreService',
        'contactDeduplicationService',
        'contactIntelligenceService',
        'contactKnowledgeGraphAdapter',
        'simplifiedContactWorkflowOrchestrator'
      ],
      description: 'Contact service facade for backward compatibility',
      tags: ['contact', 'facade', 'legacy-api'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );

  // Keep the original contactWorkflowOrchestrator ID for backward compatibility
  // but use the new simplified implementation
  registry.register(
    {
      id: 'contactWorkflowOrchestrator',
      factory: (simplifiedContactWorkflowOrchestrator: any) => {
        // Just return the simplified version
        return simplifiedContactWorkflowOrchestrator;
      },
      dependencies: ['simplifiedContactWorkflowOrchestrator'],
      description: 'Contact workflow orchestrator (alias for simplified version)',
      tags: ['contact', 'workflow', 'alias'],
      lifecycle: ServiceLifecycle.SINGLETON,
    },
    ServiceCategory.BUSINESS
  );
}

/**
 * Services to remove from ServiceRegistry:
 *
 * The following registrations should be removed when integrating this:
 *
 * 1. baseContactService - replaced by contactCoreService + facade
 * 2. Old contactService registration that uses EnhancedContactService
 * 3. contactDeduplicationService (old version) - replaced by new one
 * 4. contactVectorDeduplicationService - merged into new deduplication service
 * 5. contactIntelligenceService (old version) - replaced by new one
 * 6. contactEnhancementService - merged into intelligence service
 * 7. contactWorkflowOrchestrator (old version) - replaced by simplified version
 *
 * The following services are no longer needed and their files can be deleted:
 * - ContactOrchestratorService
 * - ContactCoreService (old version in /contact folder)
 * - ContactQueryService
 * - ContactOperationsService
 * - ContactValidationService
 * - ContactMethodService
 * - ContactSearchService
 * - ContactTagService
 * - ContactExportService
 * - ContactEnhancementService
 * - ContactCreateOrchestrator
 * - ContactMergeProcessor
 * - ContactValidator
 * - ContactVectorDeduplicationService
 */