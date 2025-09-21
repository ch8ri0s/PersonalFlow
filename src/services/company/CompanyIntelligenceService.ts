import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { TaggingService } from '../tagging/TaggingService';
import { CompanyRelationshipService } from './CompanyRelationshipService';
import { CompanyDeduplicationService } from './CompanyDeduplicationService';
import { CompanyPortfolioService } from './CompanyPortfolioService';
import { CompanyNetworkService } from './CompanyNetworkService';
import { CompanyContextService } from './CompanyContextService';

export interface DuplicateCompany {
  id: string;
  primaryCompany: Company;
  duplicateCompany: Company;
  confidence: number;
  similarityScore: number;
  conflictFields: string[];
  reasons: string[];
  mergePreview: CompanyMergePreview;
}

export interface CompanyMergePreview {
  suggestedMerge: Partial<Company>;
  conflictResolution: Record<string, {
    primary: any;
    duplicate: any;
    suggested: any;
    reasoning: string;
  }>;
}

export interface MergeOptions {
  strategy: 'keep_primary' | 'keep_duplicate' | 'merge_all' | 'custom';
  customResolutions?: Record<string, 'primary' | 'duplicate' | 'custom'>;
  customValues?: Record<string, any>;
}

/**
 * CompanyIntelligenceService - Coordinator for company intelligence operations
 * Delegates to specialized services for better separation of concerns
 */
export class CompanyIntelligenceService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private knowledgeGraphService?: KnowledgeGraphService;
  private taggingService?: TaggingService;
  private relationshipService: CompanyRelationshipService;
  private deduplicationService: CompanyDeduplicationService;
  private portfolioService: CompanyPortfolioService;
  private networkService: CompanyNetworkService;
  private contextService: CompanyContextService;

  constructor(db: DatabaseService) {
    super(db);
    this.relationshipService = new CompanyRelationshipService(db);
    this.deduplicationService = new CompanyDeduplicationService(db);
    this.portfolioService = new CompanyPortfolioService(db);
    this.networkService = new CompanyNetworkService(db);
    this.contextService = new CompanyContextService(db);
  }

  /**
   * Set service dependencies for deep integration
   */
  setServices(services: {
    knowledgeGraphService?: KnowledgeGraphService;
    taggingService?: TaggingService;
  }): void {
    this.knowledgeGraphService = services.knowledgeGraphService;
    this.taggingService = services.taggingService;

    // Propagate services to specialized services
    this.portfolioService.setServices({ knowledgeGraphService: services.knowledgeGraphService });
    this.contextService.setServices({ taggingService: services.taggingService });

    logger.info('CompanyIntelligenceService dependencies set', {
      hasKnowledgeGraph: !!this.knowledgeGraphService,
      hasTagging: !!this.taggingService
    });
  }

  async initialize(): Promise<void> {
    logger.info('CompanyIntelligenceService initialized');

    // Initialize all specialized services
    await Promise.all([
      this.relationshipService.initialize(),
      this.deduplicationService.initialize(),
      this.portfolioService.initialize(),
      this.networkService.initialize(),
      this.contextService.initialize()
    ]);
  }


  async shutdown(): Promise<void> {
    // Shutdown all specialized services
    await Promise.all([
      this.relationshipService.shutdown(),
      this.deduplicationService.shutdown(),
      this.portfolioService.shutdown(),
      this.networkService.shutdown(),
      this.contextService.shutdown()
    ]);
    logger.info('CompanyIntelligenceService shut down');
  }


  /**
   * Find potential duplicate companies (delegated to CompanyDeduplicationService)
   */
  async findDuplicates(targetCompany?: Partial<Company>): Promise<ServiceResult<DuplicateCompany[]>> {
    return await this.deduplicationService.findDuplicates(targetCompany);
  }

  /**
   * Get merge preview for two companies (delegated to CompanyDeduplicationService)
   */
  async getMergePreview(primaryId: string, duplicateId: string): Promise<ServiceResult<CompanyMergePreview>> {
    return await this.deduplicationService.getMergePreview(primaryId, duplicateId);
  }

  /**
   * Merge duplicate companies with intelligent conflict resolution (delegated to CompanyDeduplicationService)
   */
  async mergeDuplicates(
    primaryId: string,
    duplicateId: string,
    options?: MergeOptions
  ): Promise<ServiceResult<Company>> {
    // Convert legacy options to new format if needed
    const userDecisions: Record<string, any> = {};
    if (options?.customValues) {
      Object.assign(userDecisions, options.customValues);
    }

    const mergeResult = await this.deduplicationService.mergeDuplicates(primaryId, duplicateId, userDecisions);

    if (mergeResult.success && mergeResult.data) {
      // Return the merged company for backward compatibility
      return ServiceResultBuilder.success(mergeResult.data.mergedCompany);
    }

    return ServiceResultBuilder.error(mergeResult.error || 'Failed to merge duplicates');
  }

  /**
   * Auto-merge high confidence duplicates (delegated to CompanyDeduplicationService)
   */
  async autoMergeHighConfidence(threshold = 0.92): Promise<ServiceResult<{
    merged: number;
    skipped: number;
    errors: string[];
  }>> {
    return await this.deduplicationService.autoMergeHighConfidence(threshold);
  }

  // ==================== Company Intelligence Features ====================
  // All intelligence features now delegated to specialized services

  /**
   * Get portfolio analysis for all companies with KnowledgeGraph insights (delegated to CompanyPortfolioService)
   */
  async getCompanyPortfolioAnalysis(): Promise<ServiceResult<{
    totalCompanies: number;
    byIndustry: Record<string, { count: number; companies: Company[] }>;
    bySector: Record<string, { count: number; companies: Company[] }>;
    bySize: Record<string, { count: number; companies: Company[] }>;
    networkInsights?: {
      strongestConnections: Array<{ company1: Company; company2: Company; strength: number }>;
      industryClusters: Array<{ industry: string; companies: Company[]; centralCompany?: Company }>;
    };
  }>> {
    return await this.portfolioService.getCompanyPortfolioAnalysis();
  }

  /**
   * Get professional context recommendations for a contact (delegated to CompanyContextService)
   */
  async getContactCompanyContext(contactId: string): Promise<ServiceResult<{
    currentCompany?: Company;
    previousCompanies: Company[];
    industryContext: {
      primaryIndustry?: string;
      relatedIndustries: string[];
      industryTrends: string[];
    };
    recommendations: Array<{
      type: 'connection' | 'opportunity' | 'insight';
      message: string;
      relevance: number;
    }>;
  }>> {
    return await this.contextService.getContactCompanyContext(contactId);
  }

  /**
   * Auto-tag contacts based on company affiliation (delegated to CompanyContextService)
   */
  async autoTagContactsByCompany(companyId: string): Promise<ServiceResult<{
    contactsTagged: number;
    tagsApplied: string[];
    errors: string[];
  }>> {
    return await this.contextService.autoTagContactsByCompany(companyId);
  }

  /**
   * Get comprehensive company intelligence with sector-based insights (delegated to CompanyPortfolioService)
   */
  async getCompanySectorAnalysis(industry?: string): Promise<ServiceResult<{
    sectorOverview: {
      industry: string;
      totalCompanies: number;
      averageSize: string;
      dominantSectors: string[];
    };
    companyInsights: Array<{
      company: Company;
      sectorRank: number;
      connectionStrength: number;
      tags: string[];
      keyContacts?: Array<{
        id: string;
        name: string;
        role?: string;
      }>;
    }>;
    recommendations: Array<{
      type: 'expansion' | 'partnership' | 'talent';
      message: string;
      priority: 'high' | 'medium' | 'low';
      relatedCompanies: string[];
    }>;
  }>> {
    return await this.portfolioService.getCompanySectorAnalysis(industry);
  }

  /**
   * Generate professional recommendations based on company network (delegated to CompanyNetworkService)
   */
  async getCompanyNetworkRecommendations(contactId: string): Promise<ServiceResult<{
    networkExpansion: Array<{
      company: Company;
      reason: string;
      confidence: number;
      existingConnections: number;
      potentialValue: 'high' | 'medium' | 'low';
    }>;
    careerOpportunities: Array<{
      company: Company;
      position: string;
      matchReason: string;
      industryFit: number;
    }>;
    introductionPaths: Array<{
      targetCompany: Company;
      throughContact: string;
      pathLength: number;
      confidence: number;
    }>;
  }>> {
    return await this.networkService.getCompanyNetworkRecommendations(contactId);
  }

  // ==================== Backward Compatibility Methods ====================

  /**
   * Legacy helper methods maintained for backward compatibility
   * These delegate to specialized services or provide simple implementations
   */

  // Note: All core functionality has been moved to specialized services:
  // - CompanyDeduplicationService: Duplicate detection and merging
  // - CompanyPortfolioService: Portfolio analysis and sector insights
  // - CompanyNetworkService: Network analysis and recommendations
  // - CompanyContextService: Context analysis and auto-tagging
  // - CompanyRelationshipService: Relationship management
}