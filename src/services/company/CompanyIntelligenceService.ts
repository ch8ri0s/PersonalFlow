import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { TaggingService } from '../tagging/TaggingService';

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
 * CompanyIntelligenceService - Handles duplicate detection and intelligent merging
 */
export class CompanyIntelligenceService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private knowledgeGraphService?: KnowledgeGraphService;
  private taggingService?: TaggingService;
  
  constructor(db: DatabaseService) {
    super(db);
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
    
    logger.info('CompanyIntelligenceService dependencies set', {
      hasKnowledgeGraph: !!this.knowledgeGraphService,
      hasTagging: !!this.taggingService
    });
  }

  async initialize(): Promise<void> {
    logger.info('CompanyIntelligenceService initialized');
    
    // Initialize portfolio analysis cache if KG is available
    if (this.knowledgeGraphService) {
      await this.initializePortfolioCache();
    }
  }

  /**
   * Initialize portfolio analysis cache for performance
   */
  private async initializePortfolioCache(): Promise<void> {
    try {
      // Pre-cache common industry relationships
      const companies = await this.db.dbAll(
        'SELECT DISTINCT industry, sector FROM entities WHERE type = "Company" AND industry IS NOT NULL LIMIT 100'
      );
      logger.info('Portfolio cache initialized', { uniqueIndustries: companies.length });
    } catch (error) {
      logger.warn('Failed to initialize portfolio cache', { error });
    }
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyIntelligenceService shut down');
  }


  /**
   * Find potential duplicate companies
   */
  async findDuplicates(targetCompany?: Partial<Company>): Promise<ServiceResult<DuplicateCompany[]>> {
    try {
      let duplicates: DuplicateCompany[] = [];

      if (targetCompany) {
        // Find duplicates for a specific company
        const companies = await this.getCompaniesExcept(targetCompany.id);
        duplicates = this.findDuplicatesForTarget(targetCompany, companies);
      } else {
        // Find all duplicates in the database
        const companies = await this.getAllCompanies();
        duplicates = this.findAllDuplicatePairs(companies);
      }

      logger.info('Duplicate detection completed', { duplicatesFound: duplicates.length });
      return ServiceResultBuilder.success(duplicates);
    } catch (error) {
      logger.error('Failed to find duplicates', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to find duplicates');
    }
  }

  /**
   * Get merge preview for two companies
   */
  async getMergePreview(primaryId: string, duplicateId: string): Promise<ServiceResult<CompanyMergePreview>> {
    try {
      const [primaryEntity, duplicateEntity] = await Promise.all([
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [primaryId]),
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId])
      ]);

      const primary = this.companyEntityHelper.entityToCompany(primaryEntity);
      const duplicate = this.companyEntityHelper.entityToCompany(duplicateEntity);

      if (!primary || !duplicate) {
        return ServiceResultBuilder.error('One or both companies not found');
      }

      const preview = this.generateMergePreview(primary, duplicate);
      return ServiceResultBuilder.success(preview);
    } catch (error) {
      logger.error('Failed to get merge preview', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to get merge preview');
    }
  }

  /**
   * Merge duplicate companies with intelligent conflict resolution
   */
  async mergeDuplicates(
    primaryId: string,
    duplicateId: string,
    options?: MergeOptions
  ): Promise<ServiceResult<Company>> {
    try {
      const [primaryEntity, duplicateEntity] = await Promise.all([
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [primaryId]),
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId])
      ]);

      const primary = this.companyEntityHelper.entityToCompany(primaryEntity);
      const duplicate = this.companyEntityHelper.entityToCompany(duplicateEntity);

      if (!primary || !duplicate) {
        return ServiceResultBuilder.error('One or both companies not found');
      }

      // Generate merge data based on options
      const mergeData = this.resolveMergeConflicts(primary, duplicate, options);

      // Update primary company with merged data
      const updateFields = Object.keys(mergeData)
        .filter(key => key !== 'id' && key !== 'created_at' && mergeData[key as keyof Company] !== undefined)
        .map(key => `${key} = ?`);

      if (updateFields.length > 0) {
        const updateValues = Object.keys(mergeData)
          .filter(key => key !== 'id' && key !== 'created_at' && mergeData[key as keyof Company] !== undefined)
          .map(key => mergeData[key as keyof Company]);

        // Update using the mixin helper
        await this.companyEntityHelper.updateCompanyEntity(this.db, primaryId, mergeData);
      }

      // Transfer all relationships from duplicate to primary
      await this.transferRelationships(duplicateId, primaryId);

      // Create audit trail
      await this.createMergeAuditTrail(primaryId, duplicateId, mergeData);

      // Delete the duplicate entity
      await this.db.dbRun('DELETE FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId]);

      // Get the updated company using the helper
      const updatedCompany = await this.companyEntityHelper.getCompanyById(this.db, primaryId);

      if (!updatedCompany) {
        return ServiceResultBuilder.error('Failed to retrieve merged company');
      }

      logger.info('Companies merged successfully', {
        primaryId,
        duplicateId,
        mergedFields: Object.keys(mergeData)
      });

      return ServiceResultBuilder.success(updatedCompany);
    } catch (error) {
      logger.error('Failed to merge duplicates', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to merge duplicates');
    }
  }

  /**
   * Auto-merge high confidence duplicates
   */
  async autoMergeHighConfidence(threshold = 0.92): Promise<ServiceResult<{
    merged: number;
    skipped: number;
    errors: string[];
  }>> {
    try {
      const duplicatesResult = await this.findDuplicates();
      if (!duplicatesResult.success || !duplicatesResult.data) {
        return ServiceResultBuilder.error('Failed to find duplicates');
      }

      const results = {
        merged: 0,
        skipped: 0,
        errors: [] as string[]
      };

      const highConfidenceDuplicates = duplicatesResult.data.filter(d => d.confidence >= threshold);

      for (const duplicate of highConfidenceDuplicates) {
        try {
          // Auto-merge with 'merge_all' strategy
          await this.mergeDuplicates(
            duplicate.primaryCompany.id,
            duplicate.duplicateCompany.id,
            { strategy: 'merge_all' }
          );
          results.merged++;
        } catch (error) {
          results.errors.push(`Failed to merge ${duplicate.primaryCompany.name} and ${duplicate.duplicateCompany.name}: ${error}`);
          results.skipped++;
        }
      }

      logger.info('Auto-merge completed', results);
      return ServiceResultBuilder.success(results);
    } catch (error) {
      logger.error('Failed to auto-merge duplicates', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to auto-merge duplicates');
    }
  }

  // ==================== Company Intelligence Features ====================

  /**
   * Get portfolio analysis for all companies with KnowledgeGraph insights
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
    try {
      const entities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = "Company" ORDER BY created_at DESC'
      );
      const companies = entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];

      const analysis = {
        totalCompanies: companies.length,
        byIndustry: this.groupCompaniesByIndustry(companies),
        bySector: this.groupCompaniesBySector(companies),
        bySize: this.groupCompaniesBySize(companies),
        networkInsights: undefined as any
      };

      // Add KnowledgeGraph network insights if available
      if (this.knowledgeGraphService) {
        analysis.networkInsights = await this.analyzeCompanyNetwork(companies);
      }

      logger.info('Portfolio analysis completed', {
        totalCompanies: analysis.totalCompanies,
        industries: Object.keys(analysis.byIndustry).length,
        sectors: Object.keys(analysis.bySector).length
      });

      return ServiceResultBuilder.success(analysis);
    } catch (error) {
      logger.error('Failed to get company portfolio analysis', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to get portfolio analysis');
    }
  }

  /**
   * Get professional context recommendations for a contact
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
    try {
      // Get contact's employment history
      const employments = await this.db.dbAll(
        `SELECT e.id, e.from_entity_id, e.to_entity_id, e.metadata 
         FROM relations e 
         WHERE e.from_entity_id = ? AND e.type = 'employment' 
         ORDER BY e.created_at DESC`,
        [contactId]
      );

      const companies: Company[] = [];
      let currentCompany: Company | undefined;

      for (const employment of employments) {
        const entity = await this.db.dbGet(
          'SELECT * FROM entities WHERE id = ? AND type = "Company"',
          [employment.to_entity_id]
        );
        
        if (entity) {
          const company = this.companyEntityHelper.entityToCompany(entity);
          if (company) {
            companies.push(company);
            const metadata = JSON.parse(employment.metadata || '{}');
            if (metadata.is_current && !currentCompany) {
              currentCompany = company;
            }
          }
        }
      }

      // Analyze industry context
      const industries = companies
        .map(c => c.industry)
        .filter(Boolean) as string[];
      
      const industryContext = {
        primaryIndustry: industries[0],
        relatedIndustries: [...new Set(industries.slice(1))],
        industryTrends: await this.getIndustryTrends(industries[0])
      };

      // Generate recommendations
      const recommendations = await this.generateContextRecommendations(
        contactId,
        currentCompany,
        companies,
        industryContext
      );

      return ServiceResultBuilder.success({
        currentCompany,
        previousCompanies: companies.filter(c => c.id !== currentCompany?.id),
        industryContext,
        recommendations
      });
    } catch (error) {
      logger.error('Failed to get contact company context', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to get contact company context');
    }
  }

  /**
   * Auto-tag contacts based on company affiliation
   */
  async autoTagContactsByCompany(companyId: string): Promise<ServiceResult<{
    contactsTagged: number;
    tagsApplied: string[];
    errors: string[];
  }>> {
    try {
      if (!this.taggingService) {
        return ServiceResultBuilder.error('Tagging service not available');
      }

      const results = {
        contactsTagged: 0,
        tagsApplied: [] as string[],
        errors: [] as string[]
      };

      // Get company details
      const companyEntity = await this.db.dbGet(
        'SELECT * FROM entities WHERE id = ? AND type = "Company"',
        [companyId]
      );
      
      if (!companyEntity) {
        throw new Error('Company not found');
      }

      const company = this.companyEntityHelper.entityToCompany(companyEntity);
      if (!company) {
        throw new Error('Invalid company entity');
      }

      // Get all contacts in this company
      const contactRelations = await this.db.dbAll(
        `SELECT from_entity_id FROM relations 
         WHERE to_entity_id = ? AND type = 'employment'`,
        [companyId]
      );

      // Create tags based on company attributes
      const companyTags: string[] = [];
      
      if (company.industry) {
        companyTags.push(company.industry);
      }
      if (company.sector) {
        companyTags.push(company.sector);
      }
      
      // Add size-based tag
      const sizeTag = this.categorizeCompanySize(company);
      if (sizeTag) {
        companyTags.push(sizeTag);
      }

      // Apply tags to each contact
      for (const relation of contactRelations) {
        try {
          const tagResult = await this.taggingService.autoTagContact(relation.from_entity_id);
          if (tagResult.success) {
            results.contactsTagged++;
          }
        } catch (error) {
          results.errors.push(`Failed to tag contact ${relation.from_entity_id}: ${error}`);
        }
      }

      results.tagsApplied = [...new Set(companyTags)];

      logger.info('Auto-tagging completed', {
        companyId,
        contactsTagged: results.contactsTagged,
        tagsApplied: results.tagsApplied.length
      });

      return ServiceResultBuilder.success(results);
    } catch (error) {
      logger.error('Failed to auto-tag contacts by company', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to auto-tag contacts');
    }
  }

  /**
   * Get comprehensive company intelligence with sector-based insights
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
    try {
      const whereClause = industry ? 'WHERE e.type = "Company" AND JSON_EXTRACT(e.properties, "$.industry") = ?' : 'WHERE e.type = "Company"';
      const params = industry ? [industry] : [];
      
      const entities = await this.db.dbAll(
        `SELECT * FROM entities ${whereClause} ORDER BY e.created_at DESC`,
        params
      );
      const companies = entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];

      if (companies.length === 0) {
        return ServiceResultBuilder.success({
          sectorOverview: {
            industry: industry || 'All Industries',
            totalCompanies: 0,
            averageSize: 'Unknown',
            dominantSectors: []
          },
          companyInsights: [],
          recommendations: []
        });
      }

      // Analyze sector patterns
      const sectorMap = new Map<string, Company[]>();
      const sizeCategories = new Map<string, number>();
      
      companies.forEach(company => {
        if (company.sector) {
          if (!sectorMap.has(company.sector)) {
            sectorMap.set(company.sector, []);
          }
          sectorMap.get(company.sector)!.push(company);
        }
        
        const size = this.categorizeCompanySize(company);
        sizeCategories.set(size, (sizeCategories.get(size) || 0) + 1);
      });

      // Get dominant sectors
      const dominantSectors = Array.from(sectorMap.entries())
        .sort(([, a], [, b]) => b.length - a.length)
        .slice(0, 5)
        .map(([sector]) => sector);

      // Calculate average size
      const averageSize = Array.from(sizeCategories.entries())
        .reduce((max, [size, count]) => count > max[1] ? [size, count] : max, ['Unknown', 0])[0];

      // Build company insights with TaggingService data
      const companyInsights = await Promise.all(companies.map(async (company, index) => {
        let tags: string[] = [];
        let keyContacts: Array<{ id: string; name: string; role?: string }> = [];
        
        // Get tags if TaggingService is available
        if (this.taggingService) {
          const tagsResult = await this.taggingService.getCompanyTags(company.id);
          if (tagsResult.success && tagsResult.data) {
            tags = tagsResult.data.map(tag => tag.name);
          }
          
          // Get key contacts for this company
          const contactRelations = await this.db.dbAll(
            `SELECT r.from_entity_id, e.name, r.metadata FROM relations r
             JOIN entities e ON r.from_entity_id = e.id
             WHERE r.to_entity_id = ? AND r.type = 'employment' AND e.type = 'Contact'
             ORDER BY r.created_at DESC LIMIT 3`,
            [company.id]
          );
          
          keyContacts = contactRelations.map(relation => ({
            id: relation.from_entity_id,
            name: relation.name,
            role: JSON.parse(relation.metadata || '{}').custom_title
          }));
        }
        
        return {
          company,
          sectorRank: index + 1,
          connectionStrength: keyContacts.length / 10, // Simple metric
          tags,
          keyContacts: keyContacts.length > 0 ? keyContacts : undefined
        };
      }));

      // Generate intelligent recommendations
      const recommendations = this.generateSectorRecommendations(companies, sectorMap);

      const result = {
        sectorOverview: {
          industry: industry || 'All Industries',
          totalCompanies: companies.length,
          averageSize,
          dominantSectors
        },
        companyInsights,
        recommendations
      };

      logger.info('Company sector analysis completed', {
        industry,
        totalCompanies: companies.length,
        sectors: dominantSectors.length,
        recommendations: recommendations.length
      });

      return ServiceResultBuilder.success(result);
    } catch (error) {
      logger.error('Failed to get company sector analysis', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to get sector analysis');
    }
  }

  /**
   * Generate professional recommendations based on company network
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
    try {
      // Get contact's current and past companies
      const contactContext = await this.getContactCompanyContext(contactId);
      if (!contactContext.success || !contactContext.data) {
        return ServiceResultBuilder.error('Failed to get contact context');
      }

      const { currentCompany, previousCompanies, industryContext } = contactContext.data;
      const knownCompanies = [currentCompany, ...previousCompanies].filter(Boolean) as Company[];
      
      // Get all companies for analysis
      const allEntities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = "Company"'
      );
      const allCompanies = allEntities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];
      
      const unknownCompanies = allCompanies.filter(
        company => !knownCompanies.some(known => known.id === company.id)
      );

      // Network expansion recommendations
      const networkExpansion = unknownCompanies
        .map(company => {
          let confidence = 0;
          let existingConnections = 0;
          let reason = '';
          
          // Industry match
          if (company.industry === industryContext.primaryIndustry) {
            confidence += 0.4;
            reason = `Same industry (${company.industry})`;
          } else if (industryContext.relatedIndustries.includes(company.industry || '')) {
            confidence += 0.3;
            reason = `Related industry (${company.industry})`;
          }
          
          // Size compatibility (prefer similar or larger)
          const contactCompanySize = currentCompany ? this.categorizeCompanySize(currentCompany) : 'Unknown';
          const targetSize = this.categorizeCompanySize(company);
          if (targetSize === contactCompanySize) {
            confidence += 0.2;
            reason += reason ? ', similar company size' : 'Similar company size';
          }
          
          // Location proximity (if available)
          if (currentCompany?.location && company.location === currentCompany.location) {
            confidence += 0.2;
            reason += reason ? ', same location' : 'Same location';
          }

          return {
            company,
            reason,
            confidence,
            existingConnections,
            potentialValue: confidence > 0.7 ? 'high' : confidence > 0.4 ? 'medium' : 'low' as 'high' | 'medium' | 'low'
          };
        })
        .filter(rec => rec.confidence > 0.3)
        .sort((a, b) => b.confidence - a.confidence)
        .slice(0, 10);

      // Career opportunities (simplified)
      const careerOpportunities = unknownCompanies
        .filter(company => company.industry === industryContext.primaryIndustry)
        .map(company => ({
          company,
          position: 'Senior Role', // Would be enhanced with job data
          matchReason: `Industry expertise in ${company.industry}`,
          industryFit: 0.9
        }))
        .slice(0, 5);

      // Introduction paths (simplified - would use knowledge graph in full implementation)
      const introductionPaths: Array<{
        targetCompany: Company;
        throughContact: string;
        pathLength: number;
        confidence: number;
      }> = [];

      const result = {
        networkExpansion,
        careerOpportunities,
        introductionPaths
      };

      return ServiceResultBuilder.success(result);
    } catch (error) {
      logger.error('Failed to get company network recommendations', { error });
      return ServiceResultBuilder.error(error instanceof Error ? error.message : 'Failed to get network recommendations');
    }
  }

  /**
   * Analyze company network using KnowledgeGraph
   */
  private async analyzeCompanyNetwork(companies: Company[]): Promise<{
    strongestConnections: Array<{ company1: Company; company2: Company; strength: number }>;
    industryClusters: Array<{ industry: string; companies: Company[]; centralCompany?: Company }>;
  }> {
    const connections: Array<{ company1: Company; company2: Company; strength: number }> = [];
    const industryClusters = new Map<string, Company[]>();

    // Group companies by industry
    companies.forEach(company => {
      if (company.industry) {
        if (!industryClusters.has(company.industry)) {
          industryClusters.set(company.industry, []);
        }
        industryClusters.get(company.industry)!.push(company);
      }
    });

    // Find connections through shared contacts
    for (let i = 0; i < companies.length; i++) {
      for (let j = i + 1; j < companies.length; j++) {
        const sharedContacts = await this.db.dbGet(
          `SELECT COUNT(*) as count FROM (
            SELECT DISTINCT from_entity_id 
            FROM relations 
            WHERE to_entity_id IN (?, ?) 
            AND type = 'employment'
            GROUP BY from_entity_id 
            HAVING COUNT(DISTINCT to_entity_id) = 2
          )`,
          [companies[i].id, companies[j].id]
        );

        if (sharedContacts?.count > 0) {
          connections.push({
            company1: companies[i],
            company2: companies[j],
            strength: Math.min(1, sharedContacts.count / 10) // Normalize strength
          });
        }
      }
    }

    // Sort connections by strength
    connections.sort((a, b) => b.strength - a.strength);

    // Find central company in each cluster
    const clusters = Array.from(industryClusters.entries()).map(([industry, clusterCompanies]) => {
      // Find company with most connections as central
      let centralCompany: Company | undefined;
      let maxConnections = 0;

      for (const company of clusterCompanies) {
        const connectionCount = connections.filter(
          c => c.company1.id === company.id || c.company2.id === company.id
        ).length;
        
        if (connectionCount > maxConnections) {
          maxConnections = connectionCount;
          centralCompany = company;
        }
      }

      return {
        industry,
        companies: clusterCompanies,
        centralCompany
      };
    });

    return {
      strongestConnections: connections.slice(0, 10), // Top 10 connections
      industryClusters: clusters
    };
  }

  /**
   * Generate context-aware recommendations
   */
  private async generateContextRecommendations(
    contactId: string,
    currentCompany: Company | undefined,
    companies: Company[],
    industryContext: any
  ): Promise<Array<{ type: 'connection' | 'opportunity' | 'insight'; message: string; relevance: number }>> {
    const recommendations: Array<{ type: 'connection' | 'opportunity' | 'insight'; message: string; relevance: number }> = [];

    // Connection recommendations based on company overlap
    if (currentCompany && this.knowledgeGraphService) {
      // Find other contacts in the same company
      const colleaguesCount = await this.db.dbGet(
        `SELECT COUNT(DISTINCT from_entity_id) as count 
         FROM relations 
         WHERE to_entity_id = ? AND type = 'employment' AND from_entity_id != ?`,
        [currentCompany.id, contactId]
      );

      if (colleaguesCount?.count > 0) {
        recommendations.push({
          type: 'connection',
          message: `${colleaguesCount.count} other contacts work at ${currentCompany.name}. Consider building your network there.`,
          relevance: 0.9
        });
      }
    }

    // Industry insights
    if (industryContext.primaryIndustry) {
      recommendations.push({
        type: 'insight',
        message: `Contact has experience in ${industryContext.primaryIndustry}. This sector shows strong growth potential.`,
        relevance: 0.7
      });
    }

    // Career progression opportunities
    if (companies.length > 2) {
      recommendations.push({
        type: 'opportunity',
        message: `Contact has worked at ${companies.length} companies, showing diverse experience. Great for advisory or consulting roles.`,
        relevance: 0.8
      });
    }

    return recommendations.sort((a, b) => b.relevance - a.relevance);
  }

  /**
   * Get industry trends (placeholder for future AI enhancement)
   */
  private async getIndustryTrends(industry?: string): Promise<string[]> {
    if (!industry) return [];
    
    // This would be enhanced with AI/external data sources
    const trendMap: Record<string, string[]> = {
      'Technology': ['AI adoption', 'Digital transformation', 'Remote work'],
      'Finance': ['Fintech disruption', 'Digital banking', 'Cryptocurrency'],
      'Healthcare': ['Telemedicine', 'AI diagnostics', 'Personalized medicine'],
      'Retail': ['E-commerce growth', 'Omnichannel', 'Sustainability']
    };

    return trendMap[industry] || ['Industry transformation', 'Digital innovation'];
  }

  /**
   * Generate sector-specific recommendations
   */
  private generateSectorRecommendations(
    companies: Company[], 
    sectorMap: Map<string, Company[]>
  ): Array<{
    type: 'expansion' | 'partnership' | 'talent';
    message: string;
    priority: 'high' | 'medium' | 'low';
    relatedCompanies: string[];
  }> {
    const recommendations: Array<{
      type: 'expansion' | 'partnership' | 'talent';
      message: string;
      priority: 'high' | 'medium' | 'low';
      relatedCompanies: string[];
    }> = [];

    // Expansion opportunities in dominant sectors
    const sortedSectors = Array.from(sectorMap.entries())
      .sort(([, a], [, b]) => b.length - a.length);
    
    if (sortedSectors.length > 0) {
      const [topSector, topCompanies] = sortedSectors[0];
      recommendations.push({
        type: 'expansion',
        message: `Consider expansion opportunities in ${topSector} sector with ${topCompanies.length} companies`,
        priority: 'high',
        relatedCompanies: topCompanies.slice(0, 3).map(c => c.id)
      });
    }

    // Partnership opportunities
    const techCompanies = companies.filter(c => c.industry?.toLowerCase().includes('tech'));
    if (techCompanies.length > 2) {
      recommendations.push({
        type: 'partnership',
        message: `Strong technology sector presence suggests partnership opportunities`,
        priority: 'medium',
        relatedCompanies: techCompanies.slice(0, 2).map(c => c.id)
      });
    }

    // Talent acquisition
    const largeCompanies = companies.filter(c => this.categorizeCompanySize(c) === 'Enterprise');
    if (largeCompanies.length > 0) {
      recommendations.push({
        type: 'talent',
        message: `Large enterprise companies may be sources for senior talent`,
        priority: 'medium',
        relatedCompanies: largeCompanies.slice(0, 2).map(c => c.id)
      });
    }

    return recommendations.slice(0, 5);
  }

  /**
   * Categorize company by size
   */
  private categorizeCompanySize(company: Company): string {
    const employees = company.employees || 0;
    
    if (employees <= 10) return 'Startup';
    if (employees <= 50) return 'Small Business';
    if (employees <= 200) return 'Mid-Market';
    if (employees <= 1000) return 'Enterprise';
    return 'Large Enterprise';
  }

  // ==================== Private Helper Methods ====================

  /**
   * Get all companies from the database
   */
  private async getAllCompanies(): Promise<Company[]> {
    const entities = await this.db.dbAll(
      'SELECT * FROM entities WHERE type = \'Company\' ORDER BY created_at DESC'
    );
    return entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];
  }

  /**
   * Get all companies except the target company
   */
  private async getCompaniesExcept(excludeId?: string): Promise<Company[]> {
    const entities = await this.db.dbAll(
      'SELECT * FROM entities WHERE type = \'Company\' AND id != ? ORDER BY created_at DESC',
      [excludeId || 'new']
    );
    return entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];
  }

  /**
   * Find duplicates for a specific target company
   */
  private findDuplicatesForTarget(targetCompany: Partial<Company>, companies: Company[]): DuplicateCompany[] {
    const duplicates: DuplicateCompany[] = [];

    for (const company of companies) {
      const similarity = this.calculateSimilarity(targetCompany, company);
      if (similarity.score >= 0.7) {
        duplicates.push(this.createDuplicateEntry(targetCompany as Company, company, similarity));
      }
    }

    return duplicates;
  }

  /**
   * Find all duplicate pairs in a list of companies
   */
  private findAllDuplicatePairs(companies: Company[]): DuplicateCompany[] {
    const duplicates: DuplicateCompany[] = [];
    const processedPairs = new Set<string>();

    for (let i = 0; i < companies.length; i++) {
      for (let j = i + 1; j < companies.length; j++) {
        const pairId = [companies[i].id, companies[j].id].sort().join('___');
        if (processedPairs.has(pairId)) continue;
        processedPairs.add(pairId);

        const similarity = this.calculateSimilarity(companies[i], companies[j]);
        if (similarity.score >= 0.7) {
          duplicates.push(this.createDuplicateEntry(companies[i], companies[j], similarity));
        }
      }
    }

    return duplicates;
  }

  /**
   * Group companies by industry
   */
  private groupCompaniesByIndustry(companies: Company[]): Record<string, { count: number; companies: Company[] }> {
    const grouped: Record<string, { count: number; companies: Company[] }> = {};

    companies.forEach(company => {
      if (company.industry) {
        if (!grouped[company.industry]) {
          grouped[company.industry] = { count: 0, companies: [] };
        }
        grouped[company.industry].count++;
        grouped[company.industry].companies.push(company);
      }
    });

    return grouped;
  }

  /**
   * Group companies by sector
   */
  private groupCompaniesBySector(companies: Company[]): Record<string, { count: number; companies: Company[] }> {
    const grouped: Record<string, { count: number; companies: Company[] }> = {};

    companies.forEach(company => {
      if (company.sector) {
        if (!grouped[company.sector]) {
          grouped[company.sector] = { count: 0, companies: [] };
        }
        grouped[company.sector].count++;
        grouped[company.sector].companies.push(company);
      }
    });

    return grouped;
  }

  /**
   * Group companies by size category
   */
  private groupCompaniesBySize(companies: Company[]): Record<string, { count: number; companies: Company[] }> {
    const grouped: Record<string, { count: number; companies: Company[] }> = {};

    companies.forEach(company => {
      const sizeCategory = this.categorizeCompanySize(company);
      if (!grouped[sizeCategory]) {
        grouped[sizeCategory] = { count: 0, companies: [] };
      }
      grouped[sizeCategory].count++;
      grouped[sizeCategory].companies.push(company);
    });

    return grouped;
  }

  private calculateSimilarity(company1: Partial<Company>, company2: Partial<Company>): {
    score: number;
    reasons: string[];
    conflicts: string[];
  } {
    const scores: Record<string, number> = {};
    const reasons: string[] = [];
    const conflicts: string[] = [];

    // Name similarity (40% weight)
    if (company1.name && company2.name) {
      const nameSimilarity = this.calculateStringSimilarity(
        company1.name.toLowerCase(),
        company2.name.toLowerCase()
      );
      scores.name = nameSimilarity * 0.4;

      if (nameSimilarity >= 0.8) {
        reasons.push(`Name similarity: ${Math.round(nameSimilarity * 100)}%`);
      }
      if (nameSimilarity < 0.8 && company1.name !== company2.name) {
        conflicts.push('name');
      }
    }

    // Domain similarity (30% weight)
    if (company1.domain && company2.domain) {
      if (company1.domain === company2.domain) {
        scores.domain = 0.3;
        reasons.push('Exact domain match');
      } else {
        const domainSimilarity = this.calculateStringSimilarity(company1.domain, company2.domain);
        scores.domain = domainSimilarity * 0.3;
        if (domainSimilarity >= 0.7) {
          reasons.push(`Domain similarity: ${Math.round(domainSimilarity * 100)}%`);
        }
        if (domainSimilarity < 0.9) {
          conflicts.push('domain');
        }
      }
    }

    // Website similarity (20% weight)
    if (company1.website && company2.website) {
      const websiteSimilarity = this.calculateStringSimilarity(company1.website, company2.website);
      scores.website = websiteSimilarity * 0.2;
      if (websiteSimilarity >= 0.8) {
        reasons.push('Similar website URLs');
      }
    }

    // Industry/sector match (10% weight)
    if (company1.industry && company2.industry) {
      if (company1.industry === company2.industry) {
        scores.industry = 0.05;
        if (company1.sector === company2.sector) {
          scores.industry = 0.1;
          reasons.push('Same industry and sector');
        } else {
          reasons.push('Same industry');
          if (company1.sector && company2.sector) {
            conflicts.push('sector');
          }
        }
      } else {
        conflicts.push('industry');
      }
    }

    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);

    return {
      score: Math.min(1, totalScore),
      reasons,
      conflicts
    };
  }

  private calculateStringSimilarity(str1: string, str2: string): number {
    if (str1 === str2) return 1;
    if (!str1 || !str2) return 0;

    const len1 = str1.length;
    const len2 = str2.length;
    const matrix: number[][] = [];

    // Initialize matrix
    for (let i = 0; i <= len1; i++) {
      matrix[i] = [i];
    }
    for (let j = 0; j <= len2; j++) {
      matrix[0][j] = j;
    }

    // Fill matrix using Levenshtein distance
    for (let i = 1; i <= len1; i++) {
      for (let j = 1; j <= len2; j++) {
        const cost = str1[i - 1] === str2[j - 1] ? 0 : 1;
        matrix[i][j] = Math.min(
          matrix[i - 1][j] + 1,      // deletion
          matrix[i][j - 1] + 1,      // insertion
          matrix[i - 1][j - 1] + cost // substitution
        );
      }
    }

    const maxLen = Math.max(len1, len2);
    const distance = matrix[len1][len2];
    return (maxLen - distance) / maxLen;
  }

  private createDuplicateEntry(
    primary: Company,
    duplicate: Company,
    similarity: { score: number; reasons: string[]; conflicts: string[] }
  ): DuplicateCompany {
    const preview = this.generateMergePreview(primary, duplicate);

    return {
      id: `dup-${primary.id}-${duplicate.id}`,
      primaryCompany: primary,
      duplicateCompany: duplicate,
      confidence: Math.round(similarity.score * 100),
      similarityScore: similarity.score,
      conflictFields: similarity.conflicts,
      reasons: similarity.reasons,
      mergePreview: preview
    };
  }

  private generateMergePreview(primary: Company, duplicate: Company): CompanyMergePreview {
    const conflictResolution: Record<string, any> = {};
    const suggestedMerge: Partial<Company> = {};

    // Process each field
    const fields = [
      'name', 'domain', 'industry', 'sector', 'size', 'location',
      'website', 'linkedin', 'description', 'ceo', 'revenue',
      'country', 'stock_symbol', 'employees', 'founded', 'confidence_score'
    ] as const;

    for (const field of fields) {
      const primaryValue = primary[field];
      const duplicateValue = duplicate[field];

      if (primaryValue !== duplicateValue) {
        // Determine suggested value
        let suggested = primaryValue;
        let reasoning = 'Keep primary company value';

        if (!primaryValue && duplicateValue) {
          suggested = duplicateValue;
          reasoning = 'Use available value from duplicate';
        } else if (primaryValue && duplicateValue) {
          // Apply field-specific logic
          if (field === 'name' || field === 'description') {
            // Prefer longer values for text fields
            suggested = (primaryValue as string).length >= (duplicateValue as string).length
              ? primaryValue
              : duplicateValue;
            reasoning = 'Longer value is usually more descriptive';
          } else if (field === 'confidence_score') {
            // Use higher confidence
            suggested = Math.max(primaryValue as number, duplicateValue as number);
            reasoning = 'Use higher confidence score';
          }
        }

        conflictResolution[field] = {
          primary: primaryValue,
          duplicate: duplicateValue,
          suggested,
          reasoning
        };

        suggestedMerge[field as keyof Company] = suggested as any;
      } else {
        // No conflict, use the value
        suggestedMerge[field as keyof Company] = primaryValue as any;
      }
    }

    // Always use higher confidence score
    suggestedMerge.confidence_score = Math.max(
      primary.confidence_score || 0,
      duplicate.confidence_score || 0
    );

    return {
      suggestedMerge,
      conflictResolution
    };
  }

  private resolveMergeConflicts(
    primary: Company,
    duplicate: Company,
    options?: MergeOptions
  ): Partial<Company> {
    if (!options || options.strategy === 'keep_primary') {
      return {}; // No changes to primary
    }

    if (options.strategy === 'keep_duplicate') {
      // Use all values from duplicate
      const { id, created_at, ...duplicateData } = duplicate;
      return duplicateData;
    }

    const preview = this.generateMergePreview(primary, duplicate);

    if (options.strategy === 'merge_all') {
      // Use all suggested values
      return preview.suggestedMerge;
    }

    // Custom strategy
    const result: Partial<Company> = {};

    for (const [field, resolution] of Object.entries(preview.conflictResolution)) {
      if (options.customResolutions?.[field] === 'primary') {
        result[field as keyof Company] = resolution.primary;
      } else if (options.customResolutions?.[field] === 'duplicate') {
        result[field as keyof Company] = resolution.duplicate;
      } else if (options.customResolutions?.[field] === 'custom' && options.customValues?.[field] !== undefined) {
        result[field as keyof Company] = options.customValues[field];
      } else {
        // Use suggested value
        result[field as keyof Company] = resolution.suggested;
      }
    }

    return result;
  }

  private async transferRelationships(fromCompanyId: string, toCompanyId: string): Promise<void> {
    // Transfer employment relationships in relations table
    await this.db.dbRun(
      'UPDATE relations SET to_entity_id = ? WHERE to_entity_id = ? AND type = \'employment\'',
      [toCompanyId, fromCompanyId]
    );

    // Handle duplicate employment relationships
    const duplicateEmployments = await this.db.dbAll(`
      SELECT from_entity_id, COUNT(*) as count
      FROM relations
      WHERE to_entity_id = ? AND type = 'employment'
      GROUP BY from_entity_id
      HAVING count > 1
    `, [toCompanyId]);

    // Keep only the most recent employment for each contact
    for (const dup of duplicateEmployments) {
      const employments = await this.db.dbAll(
        'SELECT id FROM relations WHERE to_entity_id = ? AND from_entity_id = ? AND type = \'employment\' ORDER BY created_at DESC',
        [toCompanyId, dup.from_entity_id]
      );

      // Delete all but the first (most recent)
      for (let i = 1; i < employments.length; i++) {
        await this.db.dbRun('DELETE FROM relations WHERE id = ?', [employments[i].id]);
      }
    }

    logger.info('Transferred relationships', { fromCompanyId, toCompanyId });
  }

  private async createMergeAuditTrail(
    primaryId: string,
    duplicateId: string,
    mergeData: any
  ): Promise<void> {
    // This could be stored in a separate audit table
    logger.info('Company merge audit trail', {
      primaryId,
      duplicateId,
      mergedFields: Object.keys(mergeData),
      timestamp: new Date().toISOString()
    });
  }
}