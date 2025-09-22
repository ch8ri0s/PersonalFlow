import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import { TaggingService } from '../tagging/TaggingService';
import { CompanyRelationshipService } from './CompanyRelationshipService';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'context_operation'
): Promise<ServiceResult<T>> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyContextService')
  );
};

export interface ContactCompanyContext {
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
}

export interface AutoTaggingResult {
  contactsTagged: number;
  tagsApplied: string[];
  errors: string[];
}

/**
 * CompanyContextService - Handles context analysis and auto-tagging
 * Extracted from CompanyIntelligenceService for better separation of concerns
 */
export class CompanyContextService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private taggingService?: TaggingService;
  private relationshipService: CompanyRelationshipService;

  constructor(db: DatabaseService) {
    super(db);
    this.relationshipService = new CompanyRelationshipService(db);
  }

  /**
   * Set service dependencies for deep integration
   */
  setServices(services: {
    taggingService?: TaggingService;
  }): void {
    this.taggingService = services.taggingService;

    logger.info('CompanyContextService dependencies set', {
      hasTagging: !!this.taggingService
    });
  }

  async initialize(): Promise<void> {
    logger.info('CompanyContextService initialized');

    // Initialize relationship service
    await this.relationshipService.initialize();
  }

  async shutdown(): Promise<void> {
    await this.relationshipService.shutdown();
    logger.info('CompanyContextService shut down');
  }

  /**
   * Get professional context recommendations for a contact
   * Delegates to CompanyRelationshipService for relationship management
   */
  async getContactCompanyContext(contactId: string): Promise<ServiceResult<ContactCompanyContext>> {
    return withServiceErrorHandling(async () => {
      // Delegate to the relationship service
      const relationshipResult = await this.relationshipService.getContactCompanyContext(contactId);

      if (!relationshipResult.success || !relationshipResult.data) {
        throw new Error(relationshipResult.error || 'Failed to get contact context from relationship service');
      }

      // The relationship service already provides the full context we need
      return relationshipResult.data;
    });
  }

  /**
   * Auto-tag contacts based on company affiliation
   */
  async autoTagContactsByCompany(companyId: string): Promise<ServiceResult<AutoTaggingResult>> {
    return withServiceErrorHandling(async () => {
      if (!this.taggingService) {
        throw new Error('Tagging service not available');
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

      results.tagsApplied = Array.from(new Set(companyTags));

      logger.info('Auto-tagging completed', {
        companyId,
        contactsTagged: results.contactsTagged,
        tagsApplied: results.tagsApplied.length
      });

      return results;
    });
  }

  /**
   * Get comprehensive company context for decision making
   */
  async getCompanyIntelligenceContext(companyId: string): Promise<ServiceResult<{
    company: Company;
    employeeCount: number;
    recentActivity: Array<{
      type: 'contact_added' | 'relationship_updated' | 'data_updated';
      description: string;
      timestamp: string;
    }>;
    industryInsights: {
      industry: string;
      relatedCompanies: number;
      marketPosition: 'leader' | 'challenger' | 'follower' | 'niche';
      trends: string[];
    };
    networkValue: {
      directConnections: number;
      industryInfluence: number;
      connectionQuality: 'high' | 'medium' | 'low';
    };
  }>> {
    return withServiceErrorHandling(async () => {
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

      // Get employee count
      const employeeCountResult = await this.db.dbGet(
        'SELECT COUNT(*) as count FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
        [companyId]
      );
      const employeeCount = employeeCountResult?.count || 0;

      // Get recent activity
      const recentActivity = await this.getRecentCompanyActivity(companyId);

      // Get industry insights
      const industryInsights = await this.getIndustryInsights(company);

      // Calculate network value
      const networkValue = await this.calculateNetworkValue(companyId, company);

      const context = {
        company,
        employeeCount,
        recentActivity,
        industryInsights,
        networkValue
      };

      logger.info('Company intelligence context generated', {
        companyId,
        companyName: company.name,
        employeeCount,
        industryInsights: industryInsights.industry
      });

      return context;
    });
  }

  /**
   * Generate contextual recommendations for a company
   */
  async generateCompanyRecommendations(companyId: string): Promise<ServiceResult<Array<{
    type: 'engagement' | 'expansion' | 'intelligence' | 'networking';
    title: string;
    description: string;
    priority: 'high' | 'medium' | 'low';
    actionable: boolean;
    metadata?: Record<string, any>;
  }>>> {
    return withServiceErrorHandling(async () => {
      const contextResult = await this.getCompanyIntelligenceContext(companyId);
      if (!contextResult.success || !contextResult.data) {
        throw new Error('Failed to get company context');
      }

      const { company, employeeCount, industryInsights, networkValue } = contextResult.data;
      const recommendations: Array<{
        type: 'engagement' | 'expansion' | 'intelligence' | 'networking';
        title: string;
        description: string;
        priority: 'high' | 'medium' | 'low';
        actionable: boolean;
        metadata?: Record<string, any>;
      }> = [];

      // Engagement recommendations
      if (employeeCount === 0) {
        recommendations.push({
          type: 'engagement',
          title: 'Add Key Contacts',
          description: `No contacts found for ${company.name}. Consider adding key personnel to strengthen relationship.`,
          priority: 'high',
          actionable: true,
          metadata: { companyId, suggestedRoles: ['CEO', 'CTO', 'Head of Sales'] }
        });
      } else if (employeeCount < 3) {
        recommendations.push({
          type: 'engagement',
          title: 'Expand Contact Network',
          description: `Only ${employeeCount} contact(s) at ${company.name}. Consider expanding your network.`,
          priority: 'medium',
          actionable: true,
          metadata: { companyId, currentContactCount: employeeCount }
        });
      }

      // Intelligence recommendations
      if (!company.industry || !company.sector) {
        recommendations.push({
          type: 'intelligence',
          title: 'Complete Company Profile',
          description: 'Missing industry or sector information. Update to improve intelligence insights.',
          priority: 'medium',
          actionable: true,
          metadata: { companyId, missingFields: [!company.industry && 'industry', !company.sector && 'sector'].filter(Boolean) }
        });
      }

      // Networking recommendations
      if (networkValue.connectionQuality === 'low') {
        recommendations.push({
          type: 'networking',
          title: 'Strengthen Connections',
          description: 'Low connection quality detected. Focus on building stronger relationships.',
          priority: 'medium',
          actionable: true,
          metadata: { companyId, currentQuality: networkValue.connectionQuality }
        });
      }

      // Industry-specific recommendations
      if (industryInsights.relatedCompanies > 5) {
        recommendations.push({
          type: 'expansion',
          title: 'Industry Expansion Opportunity',
          description: `Strong presence in ${industryInsights.industry} with ${industryInsights.relatedCompanies} related companies.`,
          priority: 'high',
          actionable: true,
          metadata: { companyId, industry: industryInsights.industry, relatedCompanies: industryInsights.relatedCompanies }
        });
      }

      logger.info('Company recommendations generated', {
        companyId,
        recommendationCount: recommendations.length,
        highPriorityCount: recommendations.filter(r => r.priority === 'high').length
      });

      return recommendations;
    });
  }

  // ==================== Private Helper Methods ====================

  /**
   * Get recent activity for a company
   */
  private async getRecentCompanyActivity(companyId: string): Promise<Array<{
    type: 'contact_added' | 'relationship_updated' | 'data_updated';
    description: string;
    timestamp: string;
  }>> {
    const activities: Array<{
      type: 'contact_added' | 'relationship_updated' | 'data_updated';
      description: string;
      timestamp: string;
    }> = [];

    try {
      // Get recent relationships
      const recentRelations = await this.db.dbAll(
        `SELECT r.created_at, e.name as contact_name
         FROM relations r
         JOIN entities e ON r.from_entity_id = e.id
         WHERE r.to_entity_id = ? AND r.type = 'employment' AND e.type = 'Contact'
         ORDER BY r.created_at DESC
         LIMIT 5`,
        [companyId]
      );

      recentRelations.forEach(relation => {
        activities.push({
          type: 'contact_added',
          description: `Added contact: ${relation.contact_name}`,
          timestamp: relation.created_at
        });
      });

      // Get recent company updates
      const companyUpdates = await this.db.dbAll(
        `SELECT updated_at FROM entities
         WHERE id = ? AND type = 'Company' AND updated_at != created_at
         ORDER BY updated_at DESC
         LIMIT 3`,
        [companyId]
      );

      companyUpdates.forEach(update => {
        activities.push({
          type: 'data_updated',
          description: 'Company information updated',
          timestamp: update.updated_at
        });
      });

      // Sort by timestamp
      activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      return activities.slice(0, 10);
    } catch (error) {
      logger.warn('Failed to get recent company activity', { companyId, error });
      return [];
    }
  }

  /**
   * Get industry insights for a company
   */
  private async getIndustryInsights(company: Company): Promise<{
    industry: string;
    relatedCompanies: number;
    marketPosition: 'leader' | 'challenger' | 'follower' | 'niche';
    trends: string[];
  }> {
    const industry = company.industry || 'Unknown';

    // Get related companies in the same industry
    const relatedCompaniesResult = await this.db.dbGet(
      `SELECT COUNT(*) as count FROM entities
       WHERE type = 'Company'
       AND JSON_EXTRACT(properties, '$.industry') = ?
       AND id != ?`,
      [industry, company.id]
    );

    const relatedCompanies = relatedCompaniesResult?.count || 0;

    // Determine market position based on company size and industry presence
    let marketPosition: 'leader' | 'challenger' | 'follower' | 'niche' = 'niche';
    const companySize = this.categorizeCompanySize(company);

    if (companySize === 'Large Enterprise' && relatedCompanies > 10) {
      marketPosition = 'leader';
    } else if (companySize === 'Enterprise' && relatedCompanies > 5) {
      marketPosition = 'challenger';
    } else if (relatedCompanies > 2) {
      marketPosition = 'follower';
    }

    // Get industry trends
    const trends = await this.getIndustryTrends(industry);

    return {
      industry,
      relatedCompanies,
      marketPosition,
      trends
    };
  }

  /**
   * Calculate network value for a company
   */
  private async calculateNetworkValue(companyId: string, company: Company): Promise<{
    directConnections: number;
    industryInfluence: number;
    connectionQuality: 'high' | 'medium' | 'low';
  }> {
    // Get direct connections
    const directConnectionsResult = await this.db.dbGet(
      'SELECT COUNT(*) as count FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
      [companyId]
    );
    const directConnections = directConnectionsResult?.count || 0;

    // Calculate industry influence (simplified)
    const industryInfluence = Math.min(100, directConnections * this.getCompanySizeMultiplier(company));

    // Determine connection quality
    let connectionQuality: 'high' | 'medium' | 'low' = 'low';
    if (directConnections >= 10) {
      connectionQuality = 'high';
    } else if (directConnections >= 3) {
      connectionQuality = 'medium';
    }

    return {
      directConnections,
      industryInfluence,
      connectionQuality
    };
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

  /**
   * Get company size multiplier for influence calculation
   */
  private getCompanySizeMultiplier(company: Company): number {
    const size = this.categorizeCompanySize(company);
    const multipliers = {
      'Startup': 1,
      'Small Business': 2,
      'Mid-Market': 3,
      'Enterprise': 4,
      'Large Enterprise': 5
    };

    return multipliers[size as keyof typeof multipliers] || 1;
  }

  /**
   * Get industry trends (placeholder for future AI enhancement)
   */
  private async getIndustryTrends(industry?: string): Promise<string[]> {
    if (!industry || industry === 'Unknown') return [];

    // This would be enhanced with AI/external data sources
    const trendMap: Record<string, string[]> = {
      'Technology': ['AI adoption', 'Digital transformation', 'Remote work'],
      'Finance': ['Fintech disruption', 'Digital banking', 'Cryptocurrency'],
      'Healthcare': ['Telemedicine', 'AI diagnostics', 'Personalized medicine'],
      'Retail': ['E-commerce growth', 'Omnichannel', 'Sustainability'],
      'Manufacturing': ['Industry 4.0', 'Supply chain automation', 'Sustainability'],
      'Education': ['Online learning', 'EdTech innovation', 'Skills-based hiring']
    };

    return trendMap[industry] || ['Industry transformation', 'Digital innovation'];
  }
}