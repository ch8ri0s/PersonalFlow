import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { CompanyService } from '../company/CompanyService';
// WorkflowStepData type - was in deleted ContactWorkflowOrchestrator
interface WorkflowStepData {
  contact: any;
  companyData?: any;
  [key: string]: any;
}
import { logger } from '../../utils/logger';

/**
 * Service for resolving company information in contact workflows
 * Extracted from ContactWorkflowOrchestrator to follow Single Responsibility Principle
 */
export class CompanyResolver {
  constructor(private companyService: CompanyService) {}

  /**
   * Resolve company information (create or find existing)
   */
  async resolveCompany(
    companyData: NonNullable<WorkflowStepData['company']>
  ): Promise<ServiceResult<{ companyId: string; isNewCompany: boolean }>> {
    if (!companyData.company) {
      return ServiceResultBuilder.error('Company data is required');
    }

    try {
      if (companyData.company.id) {
        // Existing company
        logger.debug('CompanyResolver: Using existing company', { 
          companyId: companyData.company.id,
          companyName: companyData.company.name 
        });
        
        return ServiceResultBuilder.success({
          companyId: companyData.company.id,
          isNewCompany: false
        });
      } else {
        // Create new company
        logger.info('CompanyResolver: Creating new company', { 
          companyName: companyData.company.name 
        });
        
        const createResult = await this.companyService.create({
          name: companyData.company.name,
          domain: companyData.company.domain,
          industry: companyData.company.industry,
          size: companyData.company.size,
          location: companyData.company.location
        });

        if (!createResult.success) {
          return ServiceResultBuilder.error(createResult.error || 'Failed to create company');
        }

        logger.info('CompanyResolver: Company created successfully', { 
          companyId: createResult.data!.id,
          companyName: companyData.company.name 
        });

        return ServiceResultBuilder.success({
          companyId: createResult.data!.id,
          isNewCompany: true
        });
      }
    } catch (error) {
      logger.error('CompanyResolver: Company resolution failed', { error });
      return ServiceResultBuilder.fromError(error, 'Company resolution failed');
    }
  }

  /**
   * Search for existing companies by name or domain
   */
  async searchCompanies(query: string, limit = 10): Promise<ServiceResult<any[]>> {
    logger.debug('CompanyResolver: Searching companies', { query, limit });

    try {
      // For now, return all companies and filter client-side
      // TODO: Implement proper search functionality in CompanyService
      const result = await this.companyService.getAll();
      if (!result.success) {
        return result;
      }
      
      const companies = result.data || [];
      const filtered = companies
        .filter(company => 
          company.name.toLowerCase().includes(query.toLowerCase()) ||
          (company.domain && company.domain.toLowerCase().includes(query.toLowerCase()))
        )
        .slice(0, limit);
      
      logger.debug('CompanyResolver: Search completed', { 
        query,
        totalCompanies: companies.length,
        filteredCount: filtered.length 
      });
      
      return ServiceResultBuilder.success(filtered);
    } catch (error) {
      logger.error('CompanyResolver: Company search failed', { error });
      return ServiceResultBuilder.fromError(error, 'Company search failed');
    }
  }

  /**
   * Find companies by domain
   */
  async findCompaniesByDomain(domain: string): Promise<ServiceResult<any[]>> {
    logger.debug('CompanyResolver: Finding companies by domain', { domain });

    try {
      const result = await this.companyService.getAll();
      if (!result.success) {
        return result;
      }
      
      const companies = result.data || [];
      const matches = companies.filter(company => 
        company.domain?.toLowerCase() === domain.toLowerCase()
      );
      
      logger.debug('CompanyResolver: Domain search completed', { 
        domain,
        matchCount: matches.length 
      });
      
      return ServiceResultBuilder.success(matches);
    } catch (error) {
      logger.error('CompanyResolver: Domain search failed', { error });
      return ServiceResultBuilder.fromError(error, 'Domain search failed');
    }
  }

  /**
   * Suggest companies based on email domain
   */
  async suggestCompanyFromEmail(email: string): Promise<ServiceResult<any | null>> {
    if (!email || !email.includes('@')) {
      return ServiceResultBuilder.success(null);
    }

    const domain = email.split('@')[1];
    logger.debug('CompanyResolver: Suggesting company from email', { email, domain });

    try {
      const domainResult = await this.findCompaniesByDomain(domain);
      if (!domainResult.success) {
        return domainResult;
      }

      const matches = domainResult.data || [];
      if (matches.length === 0) {
        logger.debug('CompanyResolver: No company found for domain', { domain });
        return ServiceResultBuilder.success(null);
      }

      // Return the first match (could be enhanced with better ranking)
      const suggestion = matches[0];
      logger.debug('CompanyResolver: Company suggested from email', { 
        email,
        suggestedCompany: suggestion.name 
      });

      return ServiceResultBuilder.success(suggestion);
    } catch (error) {
      logger.error('CompanyResolver: Email suggestion failed', { error });
      return ServiceResultBuilder.fromError(error, 'Email suggestion failed');
    }
  }

  /**
   * Create company from basic information
   */
  async createCompanyFromInfo(companyInfo: {
    name: string;
    domain?: string;
    industry?: string;
    size?: string;
    location?: string;
  }): Promise<ServiceResult<{ id: string; name: string }>> {
    logger.info('CompanyResolver: Creating company from info', { 
      companyName: companyInfo.name 
    });

    try {
      const createResult = await this.companyService.create(companyInfo);

      if (!createResult.success) {
        return ServiceResultBuilder.error(createResult.error || 'Failed to create company');
      }

      logger.info('CompanyResolver: Company created from info', { 
        companyId: createResult.data!.id,
        companyName: companyInfo.name 
      });

      return ServiceResultBuilder.success({
        id: createResult.data!.id,
        name: createResult.data!.name
      });
    } catch (error) {
      logger.error('CompanyResolver: Company creation from info failed', { error });
      return ServiceResultBuilder.fromError(error, 'Company creation failed');
    }
  }
}