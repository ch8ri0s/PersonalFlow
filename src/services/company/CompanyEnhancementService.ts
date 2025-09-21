import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { ServiceResult } from '../../types/services';
import { ServiceError } from '../../utils/errors';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { parseCompanyProperties, parseLLMExtraction } from '../../utils/jsonValidation';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'enhancement_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyEnhancementService')
  );
};
import { Company } from './CompanyService';
import AIService from '../AIService';
import TransformersService from '../TransformersService';
import { PromptLoader } from '../../utils/promptLoader';
import { OpikService } from '../OpikService';

export interface EnhancementResult {
  company: Company;
  fieldsEnhanced: string[];
  confidence: number;
  sources: string[];
  aiInsights?: {
    marketPosition?: string;
    growthTrend?: 'growing' | 'stable' | 'declining';
    financialHealth?: 'strong' | 'moderate' | 'weak';
    competitors?: string[];
    recentNews?: string[];
  };
}

export interface IndustryClassification {
  industry: string;
  sector: string;
  subsector?: string;
  confidence: number;
  reasoning: string;
  alternativeClassifications?: Array<{
    industry: string;
    confidence: number;
  }>;
}

export interface ManualVerification {
  companyId: string;
  verifiedBy?: string;
  verifiedAt: string;
  originalClassification: {
    industry?: string;
    sector?: string;
  };
  verifiedClassification: {
    industry?: string;
    sector?: string;
  };
  feedback?: string;
  improvementSuggestions?: string[];
}

/**
 * CompanyEnhancementService - AI-powered company data enrichment and classification
 */
export class CompanyEnhancementService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private aiService: AIService | null = null;
  private transformersService: TransformersService | null = null;
  private opikService: OpikService | null = null;
  private initialized = false;

  // Industry taxonomy for consistent classification
  private readonly INDUSTRY_TAXONOMY = {
    'Technology': {
      sectors: ['Software', 'Hardware', 'IT Services', 'Semiconductors', 'Internet'],
      keywords: ['software', 'platform', 'API', 'cloud', 'data', 'digital', 'tech', 'app']
    },
    'Healthcare': {
      sectors: ['Biotechnology', 'Medical Devices', 'Healthcare Services', 'Pharmaceuticals'],
      keywords: ['medical', 'health', 'clinical', 'patient', 'therapeutic', 'pharma', 'bio']
    },
    'Finance': {
      sectors: ['Banking', 'Insurance', 'Investment', 'Financial Services', 'FinTech'],
      keywords: ['bank', 'finance', 'invest', 'capital', 'fund', 'insurance', 'payment']
    },
    'Manufacturing': {
      sectors: ['Industrial', 'Automotive', 'Aerospace', 'Consumer Goods'],
      keywords: ['manufacturing', 'production', 'factory', 'industrial', 'automotive']
    },
    'Retail': {
      sectors: ['E-commerce', 'Physical Retail', 'Wholesale', 'Distribution'],
      keywords: ['retail', 'shop', 'store', 'commerce', 'sell', 'merchant']
    },
    'Professional Services': {
      sectors: ['Consulting', 'Legal', 'Accounting', 'Marketing', 'HR Services'],
      keywords: ['consulting', 'advisory', 'strategy', 'legal', 'accounting', 'marketing']
    }
  };

  constructor(db: DatabaseService, opikService?: OpikService) {
    super(db);
    this.opikService = opikService || null;
  }

  async initialize(): Promise<void> {
    try {
      // Initialize AI services
      const { default: AIServiceClass } = await import('../AIService');
      const { default: TransformersServiceClass } = await import('../TransformersService');

      this.aiService = new AIServiceClass();
      this.transformersService = new TransformersServiceClass();

      // Initialize services if available
      if (this.aiService) {
        await this.aiService.initialize();
      }
      if (this.transformersService) {
        await this.transformersService.initialize();
      }

      this.initialized = true;
      logger.info('CompanyEnhancementService initialized');
    } catch (error) {
      logger.warn('CompanyEnhancementService initialized without AI capabilities', { error });
      this.initialized = true;
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('CompanyEnhancementService shut down');
  }


  /**
   * Enhance company data using AI
   */
  async enhanceCompany(companyId: string): Promise<ServiceResult<EnhancementResult>> {
    const result = await withServiceErrorHandling(async () => {
      const entity = await this.db.dbGet(
        'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
        [companyId]
      );

      const company = this.companyEntityHelper.entityToCompany(entity);
      if (!company) {
        throw new ServiceError('Company not found', 'NOT_FOUND');
      }

      const fieldsEnhanced: string[] = [];
      const sources: string[] = [];
      let enhancedData: Partial<Company> = {};

      // Step 1: Extract additional info from existing data
      const extractedInfo = await this.extractFromExistingData(company);
      if (extractedInfo.fieldsEnhanced.length > 0) {
        enhancedData = { ...enhancedData, ...extractedInfo.data };
        fieldsEnhanced.push(...extractedInfo.fieldsEnhanced);
        sources.push('existing_data_analysis');
      }

      // Step 2: Classify industry if missing or low confidence
      if (!company.industry || company.industry === 'Other' || (company.confidence_score || 0) < 0.7) {
        const classification = await this.classifyIndustry(companyId);
        if (classification.success) {
          enhancedData.industry = classification.data.industry;
          enhancedData.sector = classification.data.sector;
          fieldsEnhanced.push('industry', 'sector');
          sources.push('ai_classification');
        }
      }

      // Step 3: AI-powered enrichment
      if (this.aiService && this.initialized) {
        const aiEnrichment = await this.enrichWithAI(company, enhancedData);
        if (aiEnrichment) {
          enhancedData = { ...enhancedData, ...aiEnrichment.data };
          fieldsEnhanced.push(...aiEnrichment.fieldsEnhanced);
          sources.push('ai_enrichment');
        }
      }

      // Step 4: Update company with enhanced data
      const updatedCompany = await this.withTransaction(async (db) => {
        if (fieldsEnhanced.length > 0) {
          const updateFields = Object.keys(enhancedData)
            .filter(key => enhancedData[key as keyof Company] !== undefined)
            .map(key => `${key} = ?`);

          const updateValues = Object.keys(enhancedData)
            .filter(key => enhancedData[key as keyof Company] !== undefined)
            .map(key => enhancedData[key as keyof Company]);

          // Update confidence score based on enhancement
          const newConfidence = Math.min(
            0.95,
            (company.confidence_score || 0.5) + (fieldsEnhanced.length * 0.1)
          );
          updateFields.push('confidence_score = ?');
          updateValues.push(newConfidence);

          // Update entity using helper
          const updatesWithConfidence = {
            ...enhancedData,
            confidence_score: newConfidence
          };
          await this.companyEntityHelper.updateCompanyEntity(db, companyId, updatesWithConfidence);
        }

        const updatedEntity = await db.dbGet(
          'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
          [companyId]
        );
        return this.companyEntityHelper.entityToCompany(updatedEntity);
      });

      const result: EnhancementResult = {
        company: updatedCompany!,
        fieldsEnhanced,
        confidence: updatedCompany!.confidence_score || 0.5,
        sources
      };

      logger.info('Company enhanced successfully', {
        companyId,
        fieldsEnhanced: fieldsEnhanced.length,
        newConfidence: result.confidence
      });

      return result;
    });

    return result.success ? { success: true, data: result.data! } : { success: false, error: result.error };
  }

  /**
   * Classify company industry using AI
   */
  async classifyIndustry(companyId: string): Promise<ServiceResult<IndustryClassification>> {
    const result = await withServiceErrorHandling(async () => {
      const entity = await this.db.dbGet(
        'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
        [companyId]
      );

      const company = this.companyEntityHelper.entityToCompany(entity);
      if (!company) {
        throw new ServiceError('Company not found', 'NOT_FOUND');
      }

      // Collect context for classification
      const context = await this.gatherCompanyContext(company);

      let classification: IndustryClassification | null = null;

      // Try AI classification first
      if (this.aiService && this.initialized) {
        classification = await this.classifyWithAI(company, context);
      } else if (this.transformersService) {
        classification = await this.classifyWithTransformers(company, context);
      }

      // Fallback to rule-based classification
      if (!classification || classification.confidence < 0.5) {
        classification = this.classifyWithRules(company, context);
      }

      // Update entity with classification
      const currentEntity = await this.db.dbGet(
        'SELECT properties FROM entities WHERE id = ? AND type = \'Company\'',
        [companyId]
      );
      
      if (currentEntity) {
        const properties = parseCompanyProperties(currentEntity.properties, {
          context: 'industry classification update'
        });
        properties.industry = classification.industry;
        properties.sector = classification.sector;
        properties.confidence_score = classification.confidence;
        
        await this.db.dbRun(
          'UPDATE entities SET properties = ?, updated_at = ? WHERE id = ?',
          [
            JSON.stringify(properties),
            new Date().toISOString(),
            companyId
          ]
        );
      }

      logger.info('Company industry classified', {
        companyId,
        industry: classification.industry,
        sector: classification.sector,
        confidence: classification.confidence
      });

      return classification;
    });

    return result.success ? { success: true, data: result.data! } : { success: false, error: result.error };
  }

  /**
   * Manually verify and correct AI classification
   */
  async verifyManually(
    companyId: string,
    verificationData: {
      industry?: string;
      sector?: string;
      feedback?: string;
    }
  ): Promise<ServiceResult<Company>> {
    const result = await withServiceErrorHandling(async () => {
      const entity = await this.db.dbGet(
        'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
        [companyId]
      );

      const company = this.companyEntityHelper.entityToCompany(entity);
      if (!company) {
        throw new ServiceError('Company not found', 'NOT_FOUND');
      }

      const verification: ManualVerification = {
        companyId,
        verifiedAt: new Date().toISOString(),
        originalClassification: {
          industry: company.industry,
          sector: company.sector
        },
        verifiedClassification: {
          industry: verificationData.industry || company.industry,
          sector: verificationData.sector || company.sector
        },
        feedback: verificationData.feedback
      };

      // Update entity with verified data
      const updatedCompany = await this.withTransaction(async (db) => {
        const currentEntity = await db.dbGet(
          'SELECT properties FROM entities WHERE id = ? AND type = \'Company\'',
          [companyId]
        );
        
        if (currentEntity) {
          const properties = parseCompanyProperties(currentEntity.properties, {
            context: 'industry verification update'
          });
          properties.industry = verification.verifiedClassification.industry;
          properties.sector = verification.verifiedClassification.sector;
          properties.confidence_score = 1.0; // Maximum confidence for manually verified data
          
          await db.dbRun(
            'UPDATE entities SET properties = ?, updated_at = ? WHERE id = ?',
            [
              JSON.stringify(properties),
              new Date().toISOString(),
              companyId
            ]
          );
        }

        // Store verification feedback for model improvement
        await this.storeVerificationFeedback(verification);

        const updatedEntity = await db.dbGet(
          'SELECT * FROM entities WHERE id = ? AND type = \'Company\'',
          [companyId]
        );
        return this.companyEntityHelper.entityToCompany(updatedEntity);
      });

      logger.info('Company manually verified', {
        companyId,
        originalIndustry: verification.originalClassification.industry,
        verifiedIndustry: verification.verifiedClassification.industry
      });

      return updatedCompany!;
    });

    return result.success ? { success: true, data: result.data! } : { success: false, error: result.error };
  }

  // ==================== Private Helper Methods ====================

  private async extractFromExistingData(company: Company): Promise<{
    data: Partial<Company>;
    fieldsEnhanced: string[];
  }> {
    const extracted: Partial<Company> = {};
    const fieldsEnhanced: string[] = [];

    // Extract size estimate from employee count
    if (company.employees && !company.size) {
      if (company.employees < 10) {
        extracted.size = 'startup';
      } else if (company.employees < 50) {
        extracted.size = 'small';
      } else if (company.employees < 250) {
        extracted.size = 'medium';
      } else if (company.employees < 1000) {
        extracted.size = 'large';
      } else {
        extracted.size = 'enterprise';
      }
      fieldsEnhanced.push('size');
    }

    // Ensure website has protocol
    if (company.domain && !company.website) {
      extracted.website = `https://${company.domain}`;
      fieldsEnhanced.push('website');
    }

    return { data: extracted, fieldsEnhanced };
  }

  private async gatherCompanyContext(company: Company): Promise<string> {
    const contextParts: string[] = [];

    // Add basic info
    contextParts.push(`Company: ${company.name}`);
    if (company.domain) contextParts.push(`Domain: ${company.domain}`);
    if (company.website) contextParts.push(`Website: ${company.website}`);
    if (company.description) contextParts.push(`Description: ${company.description}`);

    // Get employee titles from contacts using relations table
    const employees = await this.db.dbAll(`
      SELECT c.job_title
      FROM contacts c
      JOIN relations r ON c.id = r.from_entity_id
      WHERE r.to_entity_id = ?
      AND r.type = 'employment'
      AND c.job_title IS NOT NULL
    `, [company.id]);

    if (employees.length > 0) {
      const titles = employees.map(e => e.job_title).join(', ');
      contextParts.push(`Employee titles: ${titles}`);
    }

    return contextParts.join('\n');
  }

  private async classifyWithAI(company: Company, context: string): Promise<IndustryClassification | null> {
    if (!this.aiService) return null;

    let opikTrace = null;
    if (this.opikService) {
      opikTrace = await this.opikService.createTrace({
        name: 'company_industry_classification',
        tags: ['llm', 'company-enhancement', 'industry-classification'],
        metadata: {
          companyId: company.id,
          companyName: company.name,
          feature: 'company_enhancement',
          operation: 'classify_industry'
        }
      });
    }

    try {
      const prompt = await PromptLoader.getRenderedPrompt('company-analysis', 'industry_classification', {
        companyName: company.name,
        context
      });

      // Log LLM call to Opik
      if (opikTrace && this.opikService) {
        await this.opikService.logLLMCall(opikTrace.id, {
          model: 'unspecified',
          prompt,
          temperature: 0.3,
          maxTokens: 500,
          tags: ['industry-classification'],
          metadata: {
            contextLength: context.length,
            promptLength: prompt.length
          }
        });
      }

      const response = await this.aiService.generateResponse(prompt, {
        temperature: 0.3,
        maxTokens: 500,
        metadata: {
          companyId: company.id,
          feature: 'company_enhancement',
          operation: 'classify_industry'
        }
      });

      // Update Opik trace with response
      if (opikTrace && this.opikService && response) {
        await this.opikService.updateLLMCall(opikTrace.id, {
          response: response.data?.response || 'No response data',
          model: response.model || response.provider || 'unknown',
          usage: response.usage ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            totalTokens: response.usage.total_tokens,
            cost: response.usage.cost
          } : undefined,
          success: !!response.success
        });
      }

      if (!response.success || !response.data?.response) {
        if (opikTrace && this.opikService) {
          await this.opikService.updateTrace(opikTrace.id, {
            status: 'failed',
            metadata: {
              outcome: 'no_classification',
              responseSuccess: !!response?.success,
              hasResponseData: !!response?.data?.response
            }
          });
        }
        return null;
      }

      const parsed = this.parseClassificationResponse(response.data.response);
      
      // Log successful classification to Opik
      if (opikTrace && this.opikService && parsed) {
        await this.opikService.updateTrace(opikTrace.id, {
          status: 'completed',
          output: parsed,
          metadata: {
            outcome: 'classification_success',
            industry: parsed.industry,
            sector: parsed.sector,
            confidence: parsed.confidence
          }
        });
      }
      
      return parsed;
    } catch (error) {
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace(opikTrace.id, {
          status: 'error',
          error: {
            message: error instanceof Error ? error.message : String(error),
            type: error instanceof Error ? error.constructor.name : 'UnknownError',
            stack: error instanceof Error ? error.stack : undefined
          },
          metadata: {
            outcome: 'error',
            companyId: company.id
          }
        });
      }
      
      logger.warn('AI classification failed', { error, companyId: company.id });
      return null;
    }
  }

  private async classifyWithTransformers(company: Company, context: string): Promise<IndustryClassification | null> {
    if (!this.transformersService) return null;

    try {
      const prompt = `Classify company industry: ${company.name}
Context: ${context}
Industry options: Technology, Healthcare, Finance, Manufacturing, Retail, Professional Services, Other
Respond with industry name only.`;

      const response = await this.transformersService.generateText(prompt);
      const industry = response.trim();

      // Get default sector for industry
      const taxonomyEntry = this.INDUSTRY_TAXONOMY[industry as keyof typeof this.INDUSTRY_TAXONOMY];
      const sector = taxonomyEntry?.sectors[0] || 'General';

      return {
        industry,
        sector,
        confidence: 0.7,
        reasoning: 'Classified using local transformer model'
      };
    } catch (error) {
      logger.warn('Transformers classification failed', { error, companyId: company.id });
      return null;
    }
  }

  private classifyWithRules(company: Company, context: string): IndustryClassification {
    const contextLower = context.toLowerCase();
    let bestMatch = { industry: 'Other', sector: 'General', score: 0 };

    for (const [industry, config] of Object.entries(this.INDUSTRY_TAXONOMY)) {
      let score = 0;
      
      // Check keywords
      for (const keyword of config.keywords) {
        if (contextLower.includes(keyword)) {
          score += 1;
        }
      }

      if (score > bestMatch.score) {
        bestMatch = {
          industry,
          sector: config.sectors[0],
          score
        };
      }
    }

    return {
      industry: bestMatch.industry,
      sector: bestMatch.sector,
      confidence: Math.min(0.5, bestMatch.score * 0.1),
      reasoning: `Rule-based classification using keyword matching (${bestMatch.score} matches)`
    };
  }

  private async enrichWithAI(
    company: Company,
    currentEnhancements: Partial<Company>
  ): Promise<{ data: Partial<Company>; fieldsEnhanced: string[] } | null> {
    if (!this.aiService || !this.initialized) return null;

    let opikTrace = null;
    if (this.opikService) {
      opikTrace = await this.opikService.createTrace({
        name: 'company_ai_enrichment',
        tags: ['llm', 'company-enhancement', 'data-enrichment'],
        metadata: {
          companyId: company.id,
          companyName: company.name,
          feature: 'company_enhancement',
          operation: 'ai_enrichment',
          existingFields: Object.keys(company).filter(key => company[key as keyof Company] !== null && company[key as keyof Company] !== undefined),
          enhancementFields: Object.keys(currentEnhancements)
        }
      });
    }

    try {
      const prompt = await PromptLoader.getRenderedPrompt('company-analysis', 'detailed_company_analysis', {
        companyName: company.name,
        companyContext: JSON.stringify({ ...company, ...currentEnhancements }, null, 2)
      });

      // Log LLM call to Opik
      if (opikTrace && this.opikService) {
        await this.opikService.logLLMCall(opikTrace.id, {
          model: 'unspecified',
          prompt,
          temperature: 0.5,
          maxTokens: 1000,
          tags: ['company-enrichment'],
          metadata: {
            contextSize: JSON.stringify({ ...company, ...currentEnhancements }).length,
            promptLength: prompt.length
          }
        });
      }

      const response = await this.aiService.generateResponse(prompt, {
        temperature: 0.5,
        maxTokens: 1000,
        metadata: {
          companyId: company.id,
          feature: 'company_enhancement',
          operation: 'ai_enrichment'
        }
      });

      // Update Opik trace with response
      if (opikTrace && this.opikService && response) {
        await this.opikService.updateLLMCall(opikTrace.id, {
          response: response.data?.response || 'No response data',
          model: response.model || response.provider || 'unknown',
          usage: response.usage ? {
            inputTokens: response.usage.input_tokens,
            outputTokens: response.usage.output_tokens,
            totalTokens: response.usage.total_tokens,
            cost: response.usage.cost
          } : undefined,
          success: !!response.success
        });
      }

      if (!response.success || !response.data?.response) {
        if (opikTrace && this.opikService) {
          await this.opikService.updateTrace(opikTrace.id, {
            status: 'failed',
            metadata: {
              outcome: 'no_enrichment',
              responseSuccess: !!response?.success,
              hasResponseData: !!response?.data?.response
            }
          });
        }
        return null;
      }

      const enriched = this.parseEnrichmentResponse(response.data.response);
      const fieldsEnhanced: string[] = [];
      const data: Partial<Company> = {};

      // Extract new fields that weren't previously set
      if (enriched.description && !company.description) {
        data.description = enriched.description;
        fieldsEnhanced.push('description');
      }
      if (enriched.ceo && !company.ceo) {
        data.ceo = enriched.ceo;
        fieldsEnhanced.push('ceo');
      }
      if (enriched.revenue && !company.revenue) {
        data.revenue = enriched.revenue;
        fieldsEnhanced.push('revenue');
      }
      if (enriched.employees && !company.employees) {
        data.employees = enriched.employees;
        fieldsEnhanced.push('employees');
      }
      if (enriched.founded && !company.founded) {
        data.founded = enriched.founded;
        fieldsEnhanced.push('founded');
      }

      // Log successful enrichment to Opik
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace(opikTrace.id, {
          status: 'completed',
          output: { data, fieldsEnhanced },
          metadata: {
            outcome: fieldsEnhanced.length > 0 ? 'enrichment_success' : 'no_new_fields',
            fieldsEnhanced: fieldsEnhanced,
            fieldsEnhancedCount: fieldsEnhanced.length
          }
        });
      }

      return fieldsEnhanced.length > 0 ? { data, fieldsEnhanced } : null;
    } catch (error) {
      if (opikTrace && this.opikService) {
        await this.opikService.updateTrace(opikTrace.id, {
          status: 'error',
          error: {
            message: error instanceof Error ? error.message : String(error),
            type: error instanceof Error ? error.constructor.name : 'UnknownError',
            stack: error instanceof Error ? error.stack : undefined
          },
          metadata: {
            outcome: 'error',
            companyId: company.id
          }
        });
      }
      
      logger.warn('AI enrichment failed', { error, companyId: company.id });
      return null;
    }
  }

  private parseClassificationResponse(response: string): IndustryClassification | null {
    try {
      const cleanResponse = response.replace(/```json\n?|\n?```/g, '').trim();
      const parsed = parseLLMExtraction(cleanResponse, {
        context: 'industry classification response'
      });

      return {
        industry: parsed.industry || 'Other',
        sector: parsed.sector || 'General',
        subsector: parsed.subsector,
        confidence: parsed.confidence || 0.5,
        reasoning: parsed.reasoning || '',
        alternativeClassifications: parsed.alternatives
      };
    } catch (error) {
      logger.error('Failed to parse classification response', { error, response });
      return null;
    }
  }

  private parseEnrichmentResponse(response: string): any {
    try {
      const cleanResponse = response.replace(/```json\n?|\n?```/g, '').trim();
      return parseLLMExtraction(cleanResponse, {
        context: 'company enrichment response'
      });
    } catch (error) {
      logger.error('Failed to parse enrichment response', { error });
      return {};
    }
  }

  private async storeVerificationFeedback(verification: ManualVerification): Promise<void> {
    // This could be stored in a separate feedback table for future model training
    logger.info('Storing manual verification feedback', {
      companyId: verification.companyId,
      feedback: verification.feedback
    });
  }
}