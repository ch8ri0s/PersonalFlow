// @ts-nocheck
import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'analytics_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyAnalyticsService')
  );
};
import { Company } from './CompanyService';

export interface IndustryDistribution {
  industry: string;
  count: number;
  percentage: number;
  trend?: 'growing' | 'stable' | 'declining';
  companies: Array<{
    id: string;
    name: string;
    confidence_score?: number;
  }>;
}

export interface PortfolioAnalysis {
  totalCompanies: number;
  topIndustry: string;
  industryDiversity: {
    score: number; // 0-10 scale
    description: string;
  };
  growingSectors: Array<{
    sector: string;
    growthRate: number;
    companyCount: number;
  }>;
  missingClassifications: number;
  confidenceDistribution: {
    high: number; // > 0.8
    medium: number; // 0.5-0.8
    low: number; // < 0.5
  };
  recommendations: string[];
}

export interface CompanyInsights {
  companyId: string;
  insights: Array<{
    type: 'growth_signal' | 'risk_signal' | 'opportunity' | 'market_position';
    title: string;
    description: string;
    confidence: number;
    data?: any;
  }>;
  competitors: Array<{
    id: string;
    name: string;
    similarity: number;
    industry: string;
  }>;
  relatedCompanies: Array<{
    id: string;
    name: string;
    relationship: 'same_industry' | 'partner' | 'competitor' | 'supplier';
  }>;
}

export interface IndustryTrends {
  industry: string;
  totalCompanies: number;
  timeframe: string;
  trends: Array<{
    metric: string;
    value: number;
    change: number;
    period: string;
  }>;
  insights: Array<{
    type: 'trend' | 'anomaly' | 'forecast';
    message: string;
    confidence: number;
  }>;
}

/**
 * CompanyAnalyticsService - Provides industry analysis and company insights
 * Implements BDD scenarios for industry distribution analysis and portfolio insights
 */
export class CompanyAnalyticsService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyAnalyticsService initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyAnalyticsService shut down');
  }

  /**
   * Get industry distribution analysis (BDD Scenario: Industry distribution analysis)
   */
  async getIndustryDistribution(): Promise<ServiceResult<{
    distribution: IndustryDistribution[];
    summary: {
      topIndustry: string;
      concentration: number;
      diversityScore: number;
      totalCompanies: number;
    };
  }>> {
    return withServiceErrorHandling(async () => {
      // Get industry counts
      const industryData = await this.db.dbAll(`
        SELECT 
          COALESCE(JSON_EXTRACT(properties, '$.industry'), 'Unclassified') as industry,
          COUNT(*) as count,
          AVG(COALESCE(JSON_EXTRACT(properties, '$.confidence_score'), 1.0)) as avg_confidence
        FROM entities 
        WHERE type = 'company'
        GROUP BY JSON_EXTRACT(properties, '$.industry')
        ORDER BY count DESC
      `);

      const totalCompanies = industryData.reduce((sum, item) => sum + item.count, 0);
      const distribution: IndustryDistribution[] = [];

      for (const item of industryData) {
        // Get companies in this industry
        const companyEntities = await this.db.dbAll(`
          SELECT id, name, properties
          FROM entities 
          WHERE type = 'company' AND COALESCE(JSON_EXTRACT(properties, '$.industry'), 'Unclassified') = ? 
          ORDER BY COALESCE(JSON_EXTRACT(properties, '$.confidence_score'), 1.0) DESC, name ASC
        `, [item.industry]);
        
        const companies = companyEntities.map(entity => ({
          id: entity.id,
          name: entity.name,
          confidence_score: JSON.parse(entity.properties || '{}').confidence_score
        }));

        // Calculate trend (placeholder - would need historical data)
        const trend = this.calculateIndustryTrend(item.industry, item.count);

        distribution.push({
          industry: item.industry,
          count: item.count,
          percentage: Math.round((item.count / totalCompanies) * 100),
          trend,
          companies: companies.slice(0, 10) // Limit to top 10 companies
        });
      }

      // Calculate summary metrics
      const topIndustry = distribution[0]?.industry || 'None';
      const concentration = distribution[0] ? (distribution[0].count / totalCompanies) : 0;
      const diversityScore = this.calculateDiversityScore(distribution);

      const result = {
        distribution,
        summary: {
          topIndustry,
          concentration: Math.round(concentration * 100),
          diversityScore: Math.round(diversityScore * 10) / 10,
          totalCompanies
        }
      };

      logger.info('Generated industry distribution analysis', {
        topIndustry,
        totalIndustries: distribution.length,
        totalCompanies
      });

      return { success: true, data: result };
    });
  }

  /**
   * Get comprehensive portfolio analysis
   */
  async getPortfolioAnalysis(): Promise<ServiceResult<PortfolioAnalysis>> {
    return withServiceErrorHandling(async () => {
      const companies = await this.companyEntityHelper['getAllCompanies'](this.db);
      
      // Industry analysis
      const industryMap = new Map<string, number>();
      let missingClassifications = 0;
      let confidenceHigh = 0, confidenceMedium = 0, confidenceLow = 0;

      for (const company of companies) {
        const industry = company.industry || 'Unclassified';
        industryMap.set(industry, (industryMap.get(industry) || 0) + 1);

        if (!company.industry || company.industry === 'Other') {
          missingClassifications++;
        }

        const confidence = company.confidence_score || 0;
        if (confidence > 0.8) confidenceHigh++;
        else if (confidence >= 0.5) confidenceMedium++;
        else confidenceLow++;
      }

      // Find top industry
      const topIndustryEntry = Array.from(industryMap.entries())
        .sort((a, b) => b[1] - a[1])[0];
      const topIndustry = topIndustryEntry?.[0] || 'None';

      // Calculate diversity score
      const diversityScore = this.calculateDiversityScore(
        Array.from(industryMap.entries()).map(([industry, count]) => ({
          industry,
          count,
          percentage: (count / companies.length) * 100,
          companies: []
        }))
      );

      // Generate growing sectors (placeholder - would need historical data)
      const growingSectors = await this.identifyGrowingSectors();

      // Generate recommendations
      const recommendations = this.generatePortfolioRecommendations({
        totalCompanies: companies.length,
        topIndustry,
        diversityScore,
        missingClassifications,
        confidenceDistribution: { high: confidenceHigh, medium: confidenceMedium, low: confidenceLow }
      });

      const analysis: PortfolioAnalysis = {
        totalCompanies: companies.length,
        topIndustry,
        industryDiversity: {
          score: diversityScore,
          description: this.getDiversityDescription(diversityScore)
        },
        growingSectors,
        missingClassifications,
        confidenceDistribution: {
          high: confidenceHigh,
          medium: confidenceMedium,
          low: confidenceLow
        },
        recommendations
      };

      logger.info('Generated portfolio analysis', {
        totalCompanies: companies.length,
        topIndustry,
        diversityScore: diversityScore.toFixed(1),
        missingClassifications
      });

      return { success: true, data: analysis };
    });
  }

  /**
   * Get insights for a specific company
   */
  async getCompanyInsights(companyId: string): Promise<ServiceResult<CompanyInsights>> {
    return withServiceErrorHandling(async () => {
      const company = await this.companyEntityHelper['getCompanyById'](this.db, companyId);

      if (!company) {
        throw new Error('Company not found');
      }

      // Generate insights
      const insights = await this.generateCompanyInsights(company);

      // Find competitors (same industry)
      const competitors = await this.findCompetitors(company);

      // Find related companies
      const relatedCompanies = await this.findRelatedCompanies(company);

      const result: CompanyInsights = {
        companyId,
        insights,
        competitors,
        relatedCompanies
      };

      logger.info('Generated company insights', {
        companyId,
        insightCount: insights.length,
        competitorCount: competitors.length
      });

      return { success: true, data: result };
    });
  }

  /**
   * Get industry trends analysis
   */
  async getIndustryTrends(industry: string, timeframe = '6months'): Promise<ServiceResult<IndustryTrends>> {
    return withServiceErrorHandling(async () => {
      const companyEntities = await this.db.dbAll(
        'SELECT * FROM entities WHERE type = \'Company\' AND JSON_EXTRACT(properties, \'$.industry\') = ? ORDER BY created_at DESC LIMIT 100',
        [industry]
      );
      const companies = companyEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

      // Calculate trends (placeholder - would need historical data)
      const trends = [
        {
          metric: 'Company Growth',
          value: companies.length,
          change: Math.round(Math.random() * 20 - 10), // Placeholder
          period: timeframe
        },
        {
          metric: 'Average Confidence',
          value: Math.round((companies.reduce((sum, c) => sum + (c.confidence_score || 0), 0) / companies.length) * 100),
          change: Math.round(Math.random() * 10 - 5), // Placeholder
          period: timeframe
        }
      ];

      // Generate insights
      const insights = this.generateIndustryInsights(industry, companies, trends);

      const result: IndustryTrends = {
        industry,
        totalCompanies: companies.length,
        timeframe,
        trends,
        insights
      };

      return { success: true, data: result };
    });
  }

  /**
   * Generate AI-powered company intelligence alerts
   */
  async generateIntelligenceAlerts(): Promise<ServiceResult<Array<{
    type: 'new_company' | 'industry_shift' | 'growth_signal' | 'risk_signal';
    title: string;
    description: string;
    companyId?: string;
    companyName?: string;
    confidence: number;
    actionItems: string[];
    priority: 'high' | 'medium' | 'low';
  }>>> {
    return withServiceErrorHandling(async () => {
      const alerts = [];

      // Find recently added companies
      const recentCompanyEntities = await this.db.dbAll(`
        SELECT * FROM entities 
        WHERE type = 'company' AND created_at > datetime('now', '-7 days')
        ORDER BY created_at DESC
        LIMIT 100
      `);
      const recentCompanies = recentCompanyEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

      for (const company of recentCompanies) {
        alerts.push({
          type: 'new_company' as const,
          title: 'New Company Detected',
          description: `${company.name} was recently added to your portfolio`,
          companyId: company.id,
          companyName: company.name,
          confidence: 95,
          actionItems: [
            'Review company classification',
            'Enhance company profile',
            'Check for duplicates'
          ],
          priority: 'medium' as const
        });
      }

      // Find companies with low confidence scores
      const lowConfidenceEntities = await this.db.dbAll(`
        SELECT * FROM entities 
        WHERE type = 'company' AND COALESCE(JSON_EXTRACT(properties, '$.confidence_score'), 1.0) < 0.5 
        ORDER BY COALESCE(JSON_EXTRACT(properties, '$.confidence_score'), 1.0) ASC
        LIMIT 50
        LIMIT 5
      `);
      const lowConfidenceCompanies = lowConfidenceEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

      for (const company of lowConfidenceCompanies) {
        alerts.push({
          type: 'risk_signal' as const,
          title: 'Low Confidence Company Data',
          description: `${company.name} has low data confidence (${Math.round((company.confidence_score || 0) * 100)}%)`,
          companyId: company.id,
          companyName: company.name,
          confidence: 85,
          actionItems: [
            'Verify company information',
            'Update missing fields',
            'Enhance with AI'
          ],
          priority: 'high' as const
        });
      }

      logger.info('Generated intelligence alerts', { alertCount: alerts.length });
      return { success: true, data: alerts };
    });
  }

  // ==================== Private Helper Methods ====================

  private calculateDiversityScore(distribution: IndustryDistribution[]): number {
    if (distribution.length <= 1) return 0;

    // Calculate Herfindahl-Hirschman Index (HHI) for diversity
    const hhi = distribution.reduce((sum, item) => {
      const marketShare = item.percentage / 100;
      return sum + (marketShare * marketShare);
    }, 0);

    // Convert to diversity score (1 - HHI) * 10
    return Math.max(0, (1 - hhi) * 10);
  }

  private getDiversityDescription(score: number): string {
    if (score >= 8) return 'Highly diversified portfolio across multiple industries';
    if (score >= 6) return 'Well diversified with good industry spread';
    if (score >= 4) return 'Moderately diversified with some concentration';
    if (score >= 2) return 'Low diversity with significant industry concentration';
    return 'Highly concentrated in single industry';
  }

  private calculateIndustryTrend(industry: string, count: number): 'growing' | 'stable' | 'declining' {
    // Placeholder logic - would need historical data for real trend calculation
    if (industry === 'Technology' || industry === 'Healthcare') return 'growing';
    if (industry === 'Manufacturing' || industry === 'Energy') return 'stable';
    return Math.random() > 0.6 ? 'growing' : 'stable';
  }

  private async identifyGrowingSectors(): Promise<Array<{
    sector: string;
    growthRate: number;
    companyCount: number;
  }>> {
    // Get sector distribution
    const sectorData = await this.db.dbAll(`
      SELECT 
        COALESCE(JSON_EXTRACT(properties, '$.sector'), 'Unclassified') as sector,
        COUNT(*) as count
      FROM entities 
      WHERE type = 'company'
      GROUP BY JSON_EXTRACT(properties, '$.sector')
      ORDER BY count DESC
      LIMIT 5
    `);

    return sectorData.map(item => ({
      sector: item.sector,
      growthRate: Math.round(Math.random() * 30 + 5), // Placeholder
      companyCount: item.count
    }));
  }

  private generatePortfolioRecommendations(data: {
    totalCompanies: number;
    topIndustry: string;
    diversityScore: number;
    missingClassifications: number;
    confidenceDistribution: { high: number; medium: number; low: number };
  }): string[] {
    const recommendations: string[] = [];

    if (data.diversityScore < 4) {
      recommendations.push('Consider diversifying your portfolio across more industries');
    }

    if (data.missingClassifications > data.totalCompanies * 0.2) {
      recommendations.push('Classify unclassified companies to improve portfolio analysis');
    }

    if (data.confidenceDistribution.low > data.totalCompanies * 0.3) {
      recommendations.push('Enhance data quality by verifying low-confidence company information');
    }

    if (data.totalCompanies < 50) {
      recommendations.push('Expand company tracking to build more comprehensive business intelligence');
    }

    return recommendations;
  }

  private async generateCompanyInsights(company: Company): Promise<Array<{
    type: 'growth_signal' | 'risk_signal' | 'opportunity' | 'market_position';
    title: string;
    description: string;
    confidence: number;
    data?: any;
  }>> {
    const insights = [];

    // Industry position insight
    const industryCount = await this.db.dbGet(
      'SELECT COUNT(*) as count FROM entities WHERE type = \'Company\' AND JSON_EXTRACT(properties, \'$.industry\') = ?',
      [company.industry || '']
    );

    if (industryCount && industryCount.count > 1) {
      insights.push({
        type: 'market_position' as const,
        title: 'Industry Presence',
        description: `One of ${industryCount.count} companies in ${company.industry} industry in your portfolio`,
        confidence: 90,
        data: { industryCount: industryCount.count }
      });
    }

    // Confidence insight
    const confidence = company.confidence_score || 0;
    if (confidence < 0.5) {
      insights.push({
        type: 'risk_signal' as const,
        title: 'Low Data Confidence',
        description: `Company data has ${Math.round(confidence * 100)}% confidence - may need verification`,
        confidence: 85
      });
    }

    // Completeness insight
    const completedFields = [
      company.description, company.industry, company.sector,
      company.website, company.location
    ].filter(field => field && field.trim() !== '').length;

    if (completedFields < 3) {
      insights.push({
        type: 'opportunity' as const,
        title: 'Profile Enhancement Opportunity',
        description: `Company profile is ${Math.round((completedFields / 5) * 100)}% complete - enhance for better insights`,
        confidence: 80,
        data: { completedFields, totalFields: 5 }
      });
    }

    return insights;
  }

  private async findCompetitors(company: Company): Promise<Array<{
    id: string;
    name: string;
    similarity: number;
    industry: string;
  }>> {
    if (!company.industry) return [];

    const competitorEntities = await this.db.dbAll(
      'SELECT * FROM entities WHERE type = \'Company\' AND JSON_EXTRACT(properties, \'$.industry\') = ? AND id != ? LIMIT 5',
      [company.industry, company.id]
    );
    const competitors = competitorEntities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

    return competitors.map(competitor => ({
      id: competitor.id,
      name: competitor.name,
      similarity: this.calculateCompanySimilarity(company, competitor),
      industry: competitor.industry || 'Unknown'
    }));
  }

  private async findRelatedCompanies(company: Company): Promise<Array<{
    id: string;
    name: string;
    relationship: 'same_industry' | 'partner' | 'competitor' | 'supplier';
  }>> {
    const related = [];

    // Find companies in same industry
    if (company.industry) {
      const sameIndustryEntities = await this.db.dbAll(
        'SELECT id, name FROM entities WHERE type = \'Company\' AND JSON_EXTRACT(properties, \'$.industry\') = ? AND id != ? LIMIT 3',
        [company.industry, company.id]
      );
      const sameIndustry = sameIndustryEntities;

      for (const comp of sameIndustry) {
        related.push({
          id: comp.id,
          name: comp.name,
          relationship: 'same_industry' as const
        });
      }
    }

    return related;
  }

  private calculateCompanySimilarity(company1: Company, company2: Company): number {
    let similarity = 0;

    // Industry match
    if (company1.industry === company2.industry) similarity += 0.4;

    // Sector match
    if (company1.sector === company2.sector) similarity += 0.3;

    // Size similarity
    if (company1.size === company2.size) similarity += 0.2;

    // Location similarity
    if (company1.location && company2.location && 
        company1.location.toLowerCase().includes(company2.location.toLowerCase())) {
      similarity += 0.1;
    }

    return Math.round(similarity * 100);
  }

  private generateIndustryInsights(
    industry: string,
    companies: Company[],
    trends: any[]
  ): Array<{
    type: 'trend' | 'anomaly' | 'forecast';
    message: string;
    confidence: number;
  }> {
    const insights = [];

    // Growth trend insight
    const growthTrend = trends.find(t => t.metric === 'Company Growth');
    if (growthTrend) {
      if (growthTrend.change > 10) {
        insights.push({
          type: 'trend' as const,
          message: `${industry} industry showing strong growth with ${growthTrend.change}% increase`,
          confidence: 85
        });
      } else if (growthTrend.change < -5) {
        insights.push({
          type: 'trend' as const,
          message: `${industry} industry declining with ${Math.abs(growthTrend.change)}% decrease`,
          confidence: 80
        });
      }
    }

    // Confidence insight
    const avgConfidence = companies.reduce((sum, c) => sum + (c.confidence_score || 0), 0) / companies.length;
    if (avgConfidence < 0.6) {
      insights.push({
        type: 'anomaly' as const,
        message: `${industry} companies have below-average data confidence (${Math.round(avgConfidence * 100)}%)`,
        confidence: 75
      });
    }

    return insights;
  }
}