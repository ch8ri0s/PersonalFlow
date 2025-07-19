/**
 * Company Analysis Service
 * 
 * LLM-powered service for analyzing and enriching company data
 */

import { logger } from '../utils/logger';
import { BaseService } from '../types/services';
import { getServices } from '../electron/serviceManager';
import { PromptLoader } from '../utils/promptLoader';
import crypto from 'crypto';

export interface CompanyData {
  id: string;
  name: string;
  domain?: string;
  ceo?: string;
  revenue?: string;
  country?: string;
  stockSymbol?: string;
  industry?: string;
  sector?: string;
  employees?: number;
  founded?: number;
  description?: string;
  lastUpdated?: string;
  confidence?: number;
  sources?: string[];
}

export interface CompanyAnalysis {
  company: CompanyData;
  category: string;
  description?: string;
  marketCap?: string;
  competitors?: string[];
  recentNews?: string[];
  financialHealth?: 'strong' | 'moderate' | 'weak';
  growthTrend?: 'growing' | 'stable' | 'declining';
  enhancedCompanyData?: Partial<CompanyData>;
}

export interface DuplicateCompany {
  id: string;
  name: string;
  primaryCompany: CompanyData;
  duplicateCompany: CompanyData;
  confidence: number;
  conflictFields: string[];
  mergePreview: {
    suggestedMerge: Partial<CompanyData>;
    conflictResolution: Record<string, {
      primary: any;
      duplicate: any;
      suggested: any;
      reasoning: string;
    }>;
  };
}

class CompanyAnalysisService implements BaseService {
  private aiService: any;
  private knowledgeGraphService: any;
  private settingsService: any;
  private databaseService: any;
  private isInitialized = false;

  // Cache for analysis results (1 hour TTL)
  private analysisCache = new Map<string, { analysis: CompanyAnalysis; timestamp: number }>();
  private readonly CACHE_TTL = 60 * 60 * 1000; // 1 hour

  constructor(settingsService: any) {
    this.settingsService = settingsService;
  }

  async initialize(): Promise<boolean> {
    try {
      // Import AIService dynamically to avoid circular dependencies
      const { default: AIService } = await import('./AIService');
      this.aiService = new AIService(this.settingsService, null);
      
      if (!this.aiService || !this.aiService.isInitialized()) {
        logger.warn('AIService not available for company analysis');
        return false;
      }

      // Get other services
      try {
        const services = getServices();
        this.knowledgeGraphService = services.knowledgeGraphService;
        this.databaseService = services.db;
        
        if (this.knowledgeGraphService) {
          logger.info('Knowledge Graph service available for company analysis');
        } else {
          logger.warn('Knowledge Graph service not available for company analysis');
        }

        if (!this.databaseService) {
          logger.error('Database service not available for company analysis');
          return false;
        }
      } catch (error) {
        logger.warn('Failed to get services:', { error });
      }

      this.isInitialized = true;
      logger.info('CompanyAnalysisService initialized successfully');
      return true;
    } catch (error) {
      logger.error('Failed to initialize CompanyAnalysisService:', { error });
      return false;
    }
  }

  async shutdown(): Promise<void> {
    this.isInitialized = false;
    this.analysisCache.clear();
    logger.info('CompanyAnalysisService shut down');
  }

  isServiceInitialized(): boolean {
    return this.isInitialized;
  }

  /**
   * Analyze a company using LLM to extract and enrich data
   */
  async analyzeCompany(companyData: Partial<CompanyData>): Promise<CompanyAnalysis> {
    if (!this.isInitialized || !this.aiService) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    try {
      logger.info('Analyzing company with AI:', { companyName: companyData.name });

      const prompt = await this.buildAnalysisPrompt(companyData);
      const settings = await PromptLoader.getPromptSettings('company-analysis', 'basic_company_analysis');
      
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: settings.max_tokens,
        temperature: settings.temperature
      });

      const analysis = this.parseAnalysisResponse(response, companyData);
      
      // Try to create/update company entity in Knowledge Graph
      if (this.knowledgeGraphService && analysis.company) {
        try {
          // Check if company entity already exists
          const existingEntity = await this.knowledgeGraphService.getEntityByCompanyId(analysis.company.id);
          
          if (!existingEntity.success) {
            // Create new company entity
            const entityResult = await this.knowledgeGraphService.createCompanyFromData(analysis.company);
            if (entityResult.success) {
              logger.info('Created company entity in Knowledge Graph:', { 
                companyId: analysis.company.id,
                entityId: entityResult.data.entity.id
              });
            } else {
              logger.warn('Failed to create company entity:', { 
                companyId: analysis.company.id,
                error: entityResult.error
              });
            }
          } else {
            logger.info('Company entity already exists in Knowledge Graph:', { 
              companyId: analysis.company.id,
              entityId: existingEntity.data.id
            });
          }
        } catch (error) {
          logger.warn('Error working with company entity in Knowledge Graph:', { 
            companyId: analysis.company.id,
            error
          });
        }
      }
      
      logger.info('Company analysis completed:', { 
        companyName: companyData.name,
        category: analysis.category,
        confidence: analysis.company.confidence
      });

      return analysis;

    } catch (error) {
      logger.error('Error analyzing company:', { 
        companyName: companyData.name,
        error 
      });
      
      // Return a basic analysis structure on error
      return {
        company: {
          id: companyData.id || '',
          name: companyData.name || '',
          ...companyData,
          confidence: 0.1,
          sources: []
        },
        category: 'Unknown',
        financialHealth: 'moderate',
        growthTrend: 'stable'
      };
    }
  }

  /**
   * Perform detailed analysis for a specific company
   */
  async analyzeCompanyDetailed(companyData: Partial<CompanyData>): Promise<CompanyAnalysis> {
    if (!this.isInitialized || !this.aiService) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    try {
      logger.info('Performing detailed company analysis:', { companyName: companyData.name });

      const prompt = await this.buildDetailedAnalysisPrompt(companyData);
      const settings = await PromptLoader.getPromptSettings('company-analysis', 'detailed_company_analysis');
      
      const response = await this.aiService.generateResponse(prompt, {
        maxTokens: settings.max_tokens,
        temperature: settings.temperature
      });

      const analysis = this.parseDetailedAnalysisResponse(response, companyData);
      
      logger.info('Detailed company analysis completed:', { 
        companyName: companyData.name,
        marketCap: analysis.marketCap,
        competitorsCount: analysis.competitors?.length || 0
      });

      return analysis;

    } catch (error) {
      logger.error('Error in detailed company analysis:', { 
        companyName: companyData.name,
        error 
      });
      throw error;
    }
  }

  /**
   * Build analysis prompt for company data extraction using YAML template
   */
  private async buildAnalysisPrompt(companyData: Partial<CompanyData>): Promise<string> {
    const knownInfo = Object.entries(companyData)
      .filter(([key, value]) => value && key !== 'id')
      .map(([key, value]) => `${key}: ${value}`)
      .join(', ');

    return await PromptLoader.getRenderedPrompt('company-analysis', 'basic_company_analysis', {
      companyName: companyData.name,
      knownInfo: knownInfo || 'Company name only'
    });
  }

  /**
   * Build detailed analysis prompt for comprehensive company analysis using YAML template
   */
  private async buildDetailedAnalysisPrompt(companyData: Partial<CompanyData>): Promise<string> {
    return await PromptLoader.getRenderedPrompt('company-analysis', 'detailed_company_analysis', {
      companyName: companyData.name,
      companyContext: JSON.stringify(companyData, null, 2)
    });
  }

  /**
   * Parse AI response for basic company analysis
   */
  private parseAnalysisResponse(response: string, originalData: Partial<CompanyData>): CompanyAnalysis {
    try {
      // Clean the response to extract JSON
      const cleanResponse = response.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanResponse);

      return {
        company: {
          id: originalData.id || '',
          name: originalData.name || '',
          domain: parsed.company?.domain || originalData.domain,
          ceo: parsed.company?.ceo || originalData.ceo,
          revenue: parsed.company?.revenue || originalData.revenue,
          country: parsed.company?.country || originalData.country,
          stockSymbol: parsed.company?.stockSymbol || originalData.stockSymbol,
          industry: parsed.company?.industry || originalData.industry,
          sector: parsed.company?.sector || originalData.sector,
          employees: parsed.company?.employees || originalData.employees,
          founded: parsed.company?.founded || originalData.founded,
          description: parsed.company?.description || originalData.description,
          confidence: parsed.company?.confidence || 0.5,
          sources: parsed.company?.sources || [],
          lastUpdated: new Date().toISOString()
        },
        category: parsed.category || 'Unknown',
        financialHealth: parsed.financialHealth || 'moderate',
        growthTrend: parsed.growthTrend || 'stable',
        enhancedCompanyData: parsed.company
      };

    } catch (error) {
      logger.error('Error parsing company analysis response:', { error, response });
      
      // Return fallback analysis
      return {
        company: {
          id: originalData.id || '',
          name: originalData.name || '',
          ...originalData,
          confidence: 0.1,
          sources: [],
          lastUpdated: new Date().toISOString()
        },
        category: 'Analysis Failed',
        financialHealth: 'moderate',
        growthTrend: 'stable'
      };
    }
  }

  /**
   * Parse AI response for detailed company analysis
   */
  private parseDetailedAnalysisResponse(response: string, originalData: Partial<CompanyData>): CompanyAnalysis {
    try {
      const cleanResponse = response.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = JSON.parse(cleanResponse);

      const basicAnalysis = this.parseAnalysisResponse(response, originalData);

      return {
        ...basicAnalysis,
        marketCap: parsed.marketCap,
        competitors: parsed.competitors || [],
        recentNews: parsed.recentNews || [],
        description: parsed.description || basicAnalysis.company.description
      };

    } catch (error) {
      logger.error('Error parsing detailed analysis response:', { error, response });
      // Fall back to basic analysis
      return this.parseAnalysisResponse(response, originalData);
    }
  }

  /**
   * Categorize companies by industry and size
   */
  async categorizeCompanies(companies: CompanyData[]): Promise<{ [category: string]: CompanyData[] }> {
    if (!this.isInitialized) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    const categories: { [category: string]: CompanyData[] } = {};

    for (const company of companies) {
      try {
        const analysis = await this.analyzeCompany(company);
        const category = analysis.category;
        
        if (!categories[category]) {
          categories[category] = [];
        }
        categories[category].push(company);
        
      } catch (error) {
        logger.error('Error categorizing company:', { 
          companyName: company.name, 
          error 
        });
        
        // Add to 'Uncategorized' if analysis fails
        if (!categories['Uncategorized']) {
          categories['Uncategorized'] = [];
        }
        categories['Uncategorized'].push(company);
      }
    }

    return categories;
  }

  /**
   * Find potential duplicate companies using AI-powered similarity detection
   */
  async findDuplicateCompanies(): Promise<DuplicateCompany[]> {
    if (!this.isInitialized || !this.databaseService) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    try {
      logger.info('Starting duplicate company detection');

      // Get all companies from database
      const companies = await this.databaseService.dbAll('SELECT * FROM companies ORDER BY created_at DESC');
      
      if (companies.length < 2) {
        logger.info('Less than 2 companies found, no duplicates possible');
        return [];
      }

      const duplicates: DuplicateCompany[] = [];
      const processedPairs = new Set<string>();

      logger.info(`Analyzing ${companies.length} companies for duplicates`);

      // Compare each company with every other company
      for (let i = 0; i < companies.length; i++) {
        for (let j = i + 1; j < companies.length; j++) {
          const company1 = companies[i];
          const company2 = companies[j];

          const pairId = [company1.id, company2.id].sort().join('___');
          if (processedPairs.has(pairId)) continue;
          processedPairs.add(pairId);

          const similarity = this.calculateCompanySimilarity(company1, company2);

          if (similarity.confidence >= 70) { // 70% threshold for potential duplicates
            const duplicate: DuplicateCompany = {
              id: `dup-company-${pairId}`,
              name: company1.name,
              primaryCompany: this.mapToCompanyData(company1),
              duplicateCompany: this.mapToCompanyData(company2),
              confidence: similarity.confidence,
              conflictFields: similarity.conflictFields,
              mergePreview: {
                suggestedMerge: this.generateCompanyMergeSuggestion(company1, company2),
                conflictResolution: similarity.conflictResolution
              }
            };

            duplicates.push(duplicate);
            
            logger.info('Duplicate companies detected:', {
              company1: company1.name,
              company2: company2.name,
              confidence: similarity.confidence
            });
          }
        }
      }

      logger.info('Duplicate detection completed:', { duplicatesFound: duplicates.length });
      return duplicates;

    } catch (error) {
      logger.error('Error in findDuplicateCompanies:', { error });
      throw error;
    }
  }

  /**
   * Merge duplicate companies intelligently
   */
  async mergeDuplicateCompanies(
    duplicateId: string,
    customMergeData?: Partial<CompanyData>
  ): Promise<{ success: boolean; mergedCompanyId?: string; error?: string }> {
    if (!this.isInitialized || !this.databaseService) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    try {
      logger.info('Starting company merge:', { duplicateId });

      // Parse duplicate ID to get company IDs
      const match = duplicateId.match(/^dup-company-(.+)$/);
      if (!match) {
        return { success: false, error: 'Invalid duplicate ID format' };
      }

      const pairId = match[1];
      const [primaryId, duplicateCompanyId] = pairId.split('___');

      // Get both companies
      const primary = await this.databaseService.dbGet('SELECT * FROM companies WHERE id = ?', [primaryId]);
      const duplicate = await this.databaseService.dbGet('SELECT * FROM companies WHERE id = ?', [duplicateCompanyId]);

      if (!primary || !duplicate) {
        return { success: false, error: 'One or both companies not found' };
      }

      // Generate merge data
      const suggestedMerge = this.generateCompanyMergeSuggestion(primary, duplicate);
      const finalMergeData = customMergeData || suggestedMerge;

      // Update primary company with merged data
      const updateFields = Object.keys(finalMergeData)
        .filter(key => key !== 'id' && finalMergeData[key as keyof CompanyData] !== undefined)
        .map(key => `${key} = ?`);

      if (updateFields.length > 0) {
        const updateValues = Object.keys(finalMergeData)
          .filter(key => key !== 'id' && finalMergeData[key as keyof CompanyData] !== undefined)
          .map(key => finalMergeData[key as keyof CompanyData]);

        await this.databaseService.dbRun(
          `UPDATE companies SET ${updateFields.join(', ')}, updated_at = ? WHERE id = ?`,
          [...updateValues, new Date().toISOString(), primaryId]
        );
      }

      // Transfer employment relationships from duplicate to primary (if table exists)
      try {
        await this.databaseService.dbRun(
          'UPDATE people_companies SET company_id = ? WHERE company_id = ?',
          [primaryId, duplicateCompanyId]
        );
      } catch (error) {
        logger.warn('Could not update employment relationships (table may not exist):', { error });
      }

      // Delete the duplicate company
      await this.databaseService.dbRun('DELETE FROM companies WHERE id = ?', [duplicateCompanyId]);

      logger.info('Companies merged successfully:', { 
        primaryId, 
        duplicateCompanyId, 
        mergedFields: Object.keys(finalMergeData) 
      });

      return { success: true, mergedCompanyId: primaryId };

    } catch (error) {
      logger.error('Error merging companies:', { error, duplicateId });
      return { success: false, error: (error as Error).message };
    }
  }

  /**
   * Get merge preview for a specific duplicate pair
   */
  async getMergePreview(duplicateId: string): Promise<DuplicateCompany | null> {
    if (!this.isInitialized || !this.databaseService) {
      throw new Error('CompanyAnalysisService not initialized');
    }

    try {
      // Parse duplicate ID to get company IDs
      const match = duplicateId.match(/^dup-company-(.+)$/);
      if (!match) {
        throw new Error('Invalid duplicate ID format');
      }

      const pairId = match[1];
      const [primaryId, duplicateCompanyId] = pairId.split('___');

      // Get both companies
      const primary = await this.databaseService.dbGet('SELECT * FROM companies WHERE id = ?', [primaryId]);
      const duplicate = await this.databaseService.dbGet('SELECT * FROM companies WHERE id = ?', [duplicateCompanyId]);

      if (!primary || !duplicate) {
        throw new Error('One or both companies not found');
      }

      const similarity = this.calculateCompanySimilarity(primary, duplicate);

      return {
        id: duplicateId,
        name: primary.name,
        primaryCompany: this.mapToCompanyData(primary),
        duplicateCompany: this.mapToCompanyData(duplicate),
        confidence: similarity.confidence,
        conflictFields: similarity.conflictFields,
        mergePreview: {
          suggestedMerge: this.generateCompanyMergeSuggestion(primary, duplicate),
          conflictResolution: similarity.conflictResolution
        }
      };

    } catch (error) {
      logger.error('Error getting merge preview:', { error, duplicateId });
      return null;
    }
  }

  // Private helper methods for duplicate detection

  private calculateCompanySimilarity(company1: any, company2: any): {
    confidence: number;
    conflictFields: string[];
    conflictResolution: Record<string, any>;
  } {
    const scores: Record<string, number> = {};
    const conflictFields: string[] = [];
    const conflictResolution: Record<string, any> = {};

    // Name similarity (40% weight)
    const nameSimilarity = this.calculateStringSimilarity(
      (company1.name || '').toLowerCase(),
      (company2.name || '').toLowerCase()
    );
    scores.name = nameSimilarity * 0.4;

    if (nameSimilarity < 0.8 && company1.name !== company2.name) {
      conflictFields.push('name');
      conflictResolution.name = {
        primary: company1.name,
        duplicate: company2.name,
        suggested: company1.name.length > company2.name.length ? company1.name : company2.name,
        reasoning: 'Longer name usually more descriptive'
      };
    }

    // Domain similarity (30% weight)
    if (company1.domain && company2.domain) {
      if (company1.domain === company2.domain) {
        scores.domain = 0.3;
      } else {
        const domainSimilarity = this.calculateStringSimilarity(company1.domain, company2.domain);
        scores.domain = domainSimilarity * 0.3;
        
        if (domainSimilarity < 0.9) {
          conflictFields.push('domain');
          conflictResolution.domain = {
            primary: company1.domain,
            duplicate: company2.domain,
            suggested: company1.domain,
            reasoning: 'Keep primary company domain'
          };
        }
      }
    } else if (company1.domain || company2.domain) {
      // One has domain, other doesn't - partial score
      scores.domain = 0.15;
      if (company1.domain !== company2.domain) {
        conflictFields.push('domain');
        conflictResolution.domain = {
          primary: company1.domain || 'None',
          duplicate: company2.domain || 'None',
          suggested: company1.domain || company2.domain,
          reasoning: 'Use the available domain'
        };
      }
    }

    // Website similarity (20% weight)
    if (company1.website && company2.website) {
      const websiteSimilarity = this.calculateStringSimilarity(company1.website, company2.website);
      scores.website = websiteSimilarity * 0.2;
    } else if (company1.website || company2.website) {
      scores.website = 0.1;
    }

    // Industry/sector similarity (10% weight)
    if (company1.industry && company2.industry) {
      if (company1.industry === company2.industry) {
        scores.industry = 0.1;
      } else {
        conflictFields.push('industry');
        conflictResolution.industry = {
          primary: company1.industry,
          duplicate: company2.industry,
          suggested: company1.industry,
          reasoning: 'Keep primary company industry classification'
        };
      }
    }

    const totalScore = Object.values(scores).reduce((sum, score) => sum + score, 0);
    const confidence = Math.min(100, Math.round(totalScore * 100));

    return {
      confidence,
      conflictFields,
      conflictResolution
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

    // Fill matrix using Levenshtein distance algorithm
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

  private generateCompanyMergeSuggestion(primary: any, duplicate: any): Partial<CompanyData> {
    const suggestion: Partial<CompanyData> = {};

    // Use longer/more detailed name
    suggestion.name = primary.name.length >= duplicate.name.length ? primary.name : duplicate.name;

    // Prefer non-empty values
    suggestion.domain = primary.domain || duplicate.domain;
    suggestion.ceo = primary.ceo || duplicate.ceo;
    suggestion.revenue = primary.revenue || duplicate.revenue;
    suggestion.country = primary.country || duplicate.country;
    suggestion.stockSymbol = primary.stockSymbol || duplicate.stockSymbol;
    suggestion.industry = primary.industry || duplicate.industry;
    suggestion.sector = primary.sector || duplicate.sector;
    suggestion.employees = primary.employees || duplicate.employees;
    suggestion.founded = primary.founded || duplicate.founded;

    // Merge descriptions
    if (primary.description && duplicate.description) {
      suggestion.description = primary.description.length >= duplicate.description.length 
        ? primary.description 
        : duplicate.description;
    } else {
      suggestion.description = primary.description || duplicate.description;
    }

    // Use higher confidence score
    suggestion.confidence = Math.max(
      primary.confidence || 0,
      duplicate.confidence || 0
    );

    // Merge sources
    const sources = [...(primary.sources || []), ...(duplicate.sources || [])];
    suggestion.sources = [...new Set(sources)]; // Remove duplicates

    return suggestion;
  }

  private mapToCompanyData(dbRow: any): CompanyData {
    return {
      id: dbRow.id,
      name: dbRow.name,
      domain: dbRow.domain,
      ceo: dbRow.ceo,
      revenue: dbRow.revenue,
      country: dbRow.country,
      stockSymbol: dbRow.stockSymbol,
      industry: dbRow.industry,
      sector: dbRow.sector,
      employees: dbRow.employees,
      founded: dbRow.founded,
      description: dbRow.description,
      lastUpdated: dbRow.updated_at,
      confidence: dbRow.confidence_score,
      sources: dbRow.sources ? JSON.parse(dbRow.sources) : []
    };
  }
}

export default CompanyAnalysisService;