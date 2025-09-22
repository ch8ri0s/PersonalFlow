import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import { CompanyRelationshipService } from './CompanyRelationshipService';
import { parseMetadata } from '../../utils/jsonValidation';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'network_operation'
): Promise<ServiceResult<T>> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyNetworkService')
  );
};

export interface NetworkExpansionRecommendation {
  company: Company;
  reason: string;
  confidence: number;
  existingConnections: number;
  potentialValue: 'high' | 'medium' | 'low';
}

export interface CareerOpportunity {
  company: Company;
  position: string;
  matchReason: string;
  industryFit: number;
}

export interface IntroductionPath {
  targetCompany: Company;
  throughContact: string;
  pathLength: number;
  confidence: number;
}

export interface CompanyNetworkRecommendations {
  networkExpansion: NetworkExpansionRecommendation[];
  careerOpportunities: CareerOpportunity[];
  introductionPaths: IntroductionPath[];
}

export interface CompanyNetworkAnalysis {
  strongestConnections: Array<{ company1: Company; company2: Company; strength: number }>;
  industryClusters: Array<{ industry: string; companies: Company[]; centralCompany?: Company }>;
}

/**
 * CompanyNetworkService - Handles network analysis and professional recommendations
 * Extracted from CompanyIntelligenceService for better separation of concerns
 */
export class CompanyNetworkService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private relationshipService: CompanyRelationshipService;

  constructor(db: DatabaseService) {
    super(db);
    this.relationshipService = new CompanyRelationshipService(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyNetworkService initialized');

    // Initialize relationship service
    await this.relationshipService.initialize();
  }

  async shutdown(): Promise<void> {
    await this.relationshipService.shutdown();
    logger.info('CompanyNetworkService shut down');
  }

  /**
   * Generate professional recommendations based on company network
   */
  async getCompanyNetworkRecommendations(contactId: string): Promise<ServiceResult<CompanyNetworkRecommendations>> {
    return withServiceErrorHandling(async () => {
      // Get contact's current and past companies
      const contactContext = await this.relationshipService.getContactCompanyContext(contactId);
      if (!contactContext.success || !contactContext.data) {
        throw new Error('Failed to get contact context');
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
      const introductionPaths: IntroductionPath[] = [];

      const result = {
        networkExpansion,
        careerOpportunities,
        introductionPaths
      };

      logger.info('Network recommendations generated', {
        contactId,
        networkExpansionCount: networkExpansion.length,
        careerOpportunitiesCount: careerOpportunities.length
      });

      return result;
    });
  }

  /**
   * Analyze company network to find connections and clusters
   */
  async analyzeCompanyNetwork(companies: Company[]): Promise<ServiceResult<CompanyNetworkAnalysis>> {
    return withServiceErrorHandling(async () => {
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

      const result = {
        strongestConnections: connections.slice(0, 10), // Top 10 connections
        industryClusters: clusters
      };

      logger.info('Company network analysis completed', {
        totalCompanies: companies.length,
        connectionsFound: connections.length,
        industryClusterCount: clusters.length
      });

      return result;
    });
  }

  /**
   * Find mutual connections between companies
   */
  async findMutualConnections(companyId1: string, companyId2: string): Promise<ServiceResult<Array<{
    contactId: string;
    contactName: string;
    role1?: string;
    role2?: string;
    connectionStrength: number;
  }>>> {
    return withServiceErrorHandling(async () => {
      const sharedContacts = await this.db.dbAll(
        `SELECT
          r1.from_entity_id as contact_id,
          e.name as contact_name,
          r1.metadata as metadata1,
          r2.metadata as metadata2
        FROM relations r1
        JOIN relations r2 ON r1.from_entity_id = r2.from_entity_id
        JOIN entities e ON r1.from_entity_id = e.id
        WHERE r1.to_entity_id = ?
          AND r2.to_entity_id = ?
          AND r1.type = 'employment'
          AND r2.type = 'employment'
          AND e.type = 'Contact'`,
        [companyId1, companyId2]
      );

      const mutualConnections = sharedContacts.map(contact => {
        const metadata1 = parseMetadata(contact.metadata1, {
          context: 'company1 connection metadata'
        });
        const metadata2 = parseMetadata(contact.metadata2, {
          context: 'company2 connection metadata'
        });

        return {
          contactId: contact.contact_id,
          contactName: contact.contact_name,
          role1: typeof metadata1.custom_title === 'string' ? metadata1.custom_title : undefined,
          role2: typeof metadata2.custom_title === 'string' ? metadata2.custom_title : undefined,
          connectionStrength: 0.8 // Base strength, could be enhanced with more data
        };
      });

      logger.info('Mutual connections found', {
        companyId1,
        companyId2,
        mutualConnectionsCount: mutualConnections.length
      });

      return mutualConnections;
    });
  }

  /**
   * Get network statistics for a company
   */
  async getCompanyNetworkStats(companyId: string): Promise<ServiceResult<{
    directConnections: number;
    industryConnections: number;
    networkReach: number;
    influenceScore: number;
    keyConnectors: Array<{
      contactId: string;
      contactName: string;
      connectionsCount: number;
    }>;
  }>> {
    return withServiceErrorHandling(async () => {
      // Get direct connections (employees)
      const directConnections = await this.db.dbGet(
        'SELECT COUNT(*) as count FROM relations WHERE to_entity_id = ? AND type = \'employment\'',
        [companyId]
      );

      // Get company info for industry analysis
      const companyEntity = await this.db.dbGet(
        'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
        [companyId]
      );
      const company = this.companyEntityHelper.entityToCompany(companyEntity);

      let industryConnections = 0;
      if (company?.industry) {
        const industryConnectionsResult = await this.db.dbGet(
          `SELECT COUNT(DISTINCT r.from_entity_id) as count
           FROM relations r
           JOIN entities e ON r.to_entity_id = e.id
           WHERE e.type = 'Company'
             AND JSON_EXTRACT(e.properties, '$.industry') = ?
             AND r.type = 'employment'
             AND r.to_entity_id != ?`,
          [company.industry, companyId]
        );
        industryConnections = industryConnectionsResult?.count || 0;
      }

      // Calculate network reach (simplified)
      const networkReach = (directConnections?.count || 0) + Math.floor(industryConnections * 0.1);

      // Calculate influence score based on connections and company size
      const influenceScore = Math.min(100,
        ((directConnections?.count || 0) * 2) +
        (this.getCompanySizeMultiplier(company || undefined) * 10)
      );

      // Find key connectors (top employees by potential network value)
      const keyConnectors = await this.db.dbAll(
        `SELECT
          r.from_entity_id as contact_id,
          e.name as contact_name,
          1 as connections_count
        FROM relations r
        JOIN entities e ON r.from_entity_id = e.id
        WHERE r.to_entity_id = ?
          AND r.type = 'employment'
          AND e.type = 'Contact'
        ORDER BY e.created_at DESC
        LIMIT 5`,
        [companyId]
      );

      const stats = {
        directConnections: directConnections?.count || 0,
        industryConnections,
        networkReach,
        influenceScore,
        keyConnectors: keyConnectors.map(connector => ({
          contactId: connector.contact_id,
          contactName: connector.contact_name,
          connectionsCount: connector.connections_count
        }))
      };

      logger.info('Company network stats calculated', {
        companyId,
        stats
      });

      return stats;
    });
  }

  // ==================== Private Helper Methods ====================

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
  private getCompanySizeMultiplier(company?: Company): number {
    if (!company) return 1;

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
}