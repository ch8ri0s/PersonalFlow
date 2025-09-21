// Main service exports
export { CompanyService } from './CompanyService';
export { CompanyIntelligenceService } from './CompanyIntelligenceService';
export { CompanyEnhancementService } from './CompanyEnhancementService';
export { CompanyExtractionService } from './CompanyExtractionService';
export { CompanyValidationService } from './CompanyValidationService';
export { CompanyAnalyticsService } from './CompanyAnalyticsService';
export { CompanyRelationshipService } from './CompanyRelationshipService';

// Specialized intelligence services (extracted from CompanyIntelligenceService)
export { CompanyDeduplicationService } from './CompanyDeduplicationService';
export { CompanyPortfolioService } from './CompanyPortfolioService';
export { CompanyNetworkService } from './CompanyNetworkService';
export { CompanyContextService } from './CompanyContextService';

// Type exports
export * from './types';

// Convenience factory function to create all services
import DatabaseService from '../database';
import { CompanyService } from './CompanyService';
import { CompanyIntelligenceService } from './CompanyIntelligenceService';
import { CompanyEnhancementService } from './CompanyEnhancementService';
import { CompanyExtractionService } from './CompanyExtractionService';
import { CompanyValidationService } from './CompanyValidationService';
import { CompanyAnalyticsService } from './CompanyAnalyticsService';
import { CompanyRelationshipService } from './CompanyRelationshipService';
import { CompanyDeduplicationService } from './CompanyDeduplicationService';
import { CompanyPortfolioService } from './CompanyPortfolioService';
import { CompanyNetworkService } from './CompanyNetworkService';
import { CompanyContextService } from './CompanyContextService';

export function createCompanyServices(db: DatabaseService) {
  // Create base services
  const companyService = new CompanyService(db);
  const companyRelationshipService = new CompanyRelationshipService(db);
  const companyDeduplicationService = new CompanyDeduplicationService(db);
  const companyPortfolioService = new CompanyPortfolioService(db);
  const companyNetworkService = new CompanyNetworkService(db);
  const companyContextService = new CompanyContextService(db);

  // Create services that depend on other services
  const companyIntelligenceService = new CompanyIntelligenceService(db);
  const companyEnhancementService = new CompanyEnhancementService(db);
  const companyExtractionService = new CompanyExtractionService(db);
  const companyValidationService = new CompanyValidationService(db);
  const companyAnalyticsService = new CompanyAnalyticsService(db);

  // Set service dependencies
  companyIntelligenceService.setServices({
    relationshipService: companyRelationshipService,
    deduplicationService: companyDeduplicationService,
    portfolioService: companyPortfolioService,
    networkService: companyNetworkService,
    contextService: companyContextService
  });

  companyExtractionService.setRelationshipService(companyRelationshipService);

  return {
    companyService,
    companyIntelligenceService,
    companyEnhancementService,
    companyExtractionService,
    companyValidationService,
    companyAnalyticsService,
    companyRelationshipService,
    companyDeduplicationService,
    companyPortfolioService,
    companyNetworkService,
    companyContextService
  };
}