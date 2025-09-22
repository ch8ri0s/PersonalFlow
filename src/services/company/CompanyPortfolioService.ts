import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult, ServiceResultBuilder } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import KnowledgeGraphService from '../KnowledgeGraphService';
import { parseMetadata } from '../../utils/jsonValidation';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'portfolio_operation'
): Promise<ServiceResult<T>> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyPortfolioService')
  );
};

export interface CompanyPortfolioAnalysis {
  totalCompanies: number;
  byIndustry: Record<string, { count: number; companies: Company[] }>;
  bySector: Record<string, { count: number; companies: Company[] }>;
  bySize: Record<string, { count: number; companies: Company[] }>;
  networkInsights?: {
    strongestConnections: Array<{ company1: Company; company2: Company; strength: number }>;
    industryClusters: Array<{ industry: string; companies: Company[]; centralCompany?: Company }>;
  };
}

export interface CompanySectorAnalysis {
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
}

/**
 * CompanyPortfolioService - Handles portfolio analysis and insights
 * Extracted from CompanyIntelligenceService for better separation of concerns
 */
export class CompanyPortfolioService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private knowledgeGraphService?: KnowledgeGraphService;

  constructor(db: DatabaseService) {
    super(db);
  }

  /**
   * Set service dependencies for deep integration
   */
  setServices(services: {
    knowledgeGraphService?: KnowledgeGraphService;
  }): void {
    this.knowledgeGraphService = services.knowledgeGraphService;

    logger.info('CompanyPortfolioService dependencies set', {
      hasKnowledgeGraph: !!this.knowledgeGraphService
    });
  }

  async initialize(): Promise<void> {
    logger.info('CompanyPortfolioService initialized');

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
    logger.info('CompanyPortfolioService shut down');
  }

  /**
   * Get portfolio analysis for all companies with KnowledgeGraph insights
   */
  async getCompanyPortfolioAnalysis(): Promise<ServiceResult<CompanyPortfolioAnalysis>> {
    return withServiceErrorHandling(async () => {
      const entities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = "Company" ORDER BY created_at DESC'
      );
      const companies = entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];

      const analysis: CompanyPortfolioAnalysis = {
        totalCompanies: companies.length,
        byIndustry: this.groupCompaniesByIndustry(companies),
        bySector: this.groupCompaniesBySector(companies),
        bySize: this.groupCompaniesBySize(companies),
        networkInsights: undefined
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

      return analysis;
    });
  }

  /**
   * Get comprehensive company intelligence with sector-based insights
   */
  async getCompanySectorAnalysis(industry?: string): Promise<ServiceResult<CompanySectorAnalysis>> {
    return withServiceErrorHandling(async () => {
      const whereClause = industry ? 'WHERE e.type = "Company" AND JSON_EXTRACT(e.properties, "$.industry") = ?' : 'WHERE e.type = "Company"';
      const params = industry ? [industry] : [];

      const entities = await this.db.dbAll(
        `SELECT * FROM entities ${whereClause} ORDER BY e.created_at DESC`,
        params
      );
      const companies = entities.map(e => this.companyEntityHelper.entityToCompany(e)).filter(Boolean) as Company[];

      if (companies.length === 0) {
        return {
          sectorOverview: {
            industry: industry || 'All Industries',
            totalCompanies: 0,
            averageSize: 'Unknown',
            dominantSectors: []
          },
          companyInsights: [],
          recommendations: []
        };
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

      // Build company insights
      const companyInsights = await Promise.all(companies.map(async (company, index) => {
        let tags: string[] = [];
        let keyContacts: Array<{ id: string; name: string; role?: string }> = [];

        // Get key contacts for this company
        const contactRelations = await this.db.dbAll(
          `SELECT r.from_entity_id, e.name, r.metadata FROM relations r
           JOIN entities e ON r.from_entity_id = e.id
           WHERE r.to_entity_id = ? AND r.type = 'employment' AND e.type = 'Contact'
           ORDER BY r.created_at DESC LIMIT 3`,
          [company.id]
        );

        keyContacts = contactRelations.map(relation => {
          const metadata = parseMetadata(relation.metadata, {
            context: 'contact relation metadata'
          });
          return {
            id: relation.from_entity_id,
            name: relation.name,
            role: typeof metadata.custom_title === 'string' ? metadata.custom_title : undefined
          };
        });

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

      return result;
    });
  }

  // ==================== Private Helper Methods ====================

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
}