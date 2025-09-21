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

export function createCompanyServices(db: DatabaseService) {
  return {
    companyService: new CompanyService(db)
  };
}