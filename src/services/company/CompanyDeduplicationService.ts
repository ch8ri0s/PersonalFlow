import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import { DatabaseEncryptionService } from '../database/security/DatabaseEncryptionService';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { Company } from './CompanyService';
import TransformersService from '../ai/TransformersService';
import { getDeduplicationConfig } from '../../config/deduplication.config';
import { parseEmbedding } from '../../utils/jsonValidation';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'deduplication_operation'
): Promise<ServiceResult<T>> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyDeduplicationService')
  );
};

export interface DuplicateMatch {
  company: Company;
  confidence: number;
  matchReasons: string[];
  vectorSimilarity: number;
  fieldScores: Record<string, number>;
  mergeRecommendation: 'auto' | 'manual' | 'skip';
}

export interface FuzzyScore {
  totalScore: number;
  fieldScores: Record<string, number>;
  reasons: string[];
}

export interface MergePreview {
  primaryCompany: Company;
  duplicateCompany: Company;
  mergedData: Company;
  conflictingFields: string[];
  dataLoss: string[];
}

export interface MergeResult {
  mergedCompany: Company;
  preservedData: Record<string, any>;
  mergedEntities: string[];
  relationshipsTransferred: number;
}

export interface CompanyDuplicateCheckWithDecision {
  hasDuplicates: boolean;
  confidence: number;
  duplicateMatches: DuplicateMatch[];
  recommendedAction: 'proceed' | 'merge' | 'confirm';
  shouldShowMergeScreen: boolean;
  duplicatesForMerge: DuplicateMatch[];
  reasoning: string;
}

// Legacy interfaces for compatibility with CompanyIntelligenceService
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
 * CompanyDeduplicationService - Advanced fuzzy matching and deduplication
 */
export class CompanyDeduplicationService extends DatabaseTransactionMixin {
  private companyEntityHelper = new CompanyEntityMixin();
  private transformersService: TransformersService | null = null;
  private encryptionService: DatabaseEncryptionService | null = null;
  private initialized = false;

  // Business name suffixes for normalization
  private readonly BUSINESS_SUFFIXES = [
    'inc', 'incorporated', 'corp', 'corporation', 'company', 'co', 'ltd', 'limited',
    'llc', 'pllc', 'lp', 'llp', 'group', 'enterprises', 'industries', 'holdings',
    'solutions', 'services', 'technologies', 'tech', 'systems', 'consulting',
    'partners', 'associates', 'ventures', 'capital', 'investments'
  ];

  // Common abbreviations and variations
  private readonly ABBREVIATION_MAP = new Map([
    ['&', 'and'],
    ['+', 'plus'],
    ['co.', 'company'],
    ['corp.', 'corporation'],
    ['inc.', 'incorporated'],
    ['ltd.', 'limited'],
    ['llc.', 'llc'],
    ['tech.', 'technology'],
    ['sys.', 'systems'],
    ['intl', 'international'],
    ['mgmt', 'management'],
    ['dev', 'development'],
    ['mfg', 'manufacturing']
  ]);

  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    try {
      // Initialize TransformersService for vector embeddings
      this.transformersService = new TransformersService();
      await this.transformersService.initialize();
      
      // Initialize encryption service for secure embedding storage
      this.encryptionService = new DatabaseEncryptionService();
      await this.encryptionService.initialize();
      
      this.initialized = true;
      logger.info('CompanyDeduplicationService initialized with vector support and encryption');
    } catch (error) {
      logger.warn('CompanyDeduplicationService initialized with limited features', { error });
      this.initialized = true; // Still functional without embeddings/encryption
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('CompanyDeduplicationService shut down');
  }

  /**
   * Find potential duplicates for a company using advanced matching
   */
  async findPotentialDuplicates(
    targetCompany: Company,
    options: {
      threshold?: number;
      maxResults?: number;
      includeVectorSimilarity?: boolean;
    } = {}
  ): Promise<ServiceResult<DuplicateMatch[]>> {
    return withServiceErrorHandling(async () => {
      const { threshold = 0.7, maxResults = 20, includeVectorSimilarity = true } = options;
      
      // Get all companies except the target
      const companies = await this.getAllCompaniesExcept(targetCompany.id);
      const matches: DuplicateMatch[] = [];

      // Stage 1: Vector similarity (if available)
      let vectorCandidates: Company[] = companies;
      let vectorSimilarities = new Map<string, number>();

      if (includeVectorSimilarity && this.transformersService) {
        try {
          const targetEmbedding = await this.generateCompanyEmbedding(targetCompany);
          const similarities = await this.calculateVectorSimilarities(targetEmbedding, companies);
          
          // Filter by vector similarity threshold
          vectorCandidates = companies.filter(company => 
            company.id && (similarities.get(company.id) ?? 0) >= 0.6 // Lower threshold for vector pre-filtering
          );
          vectorSimilarities = similarities;

          logger.info('Vector similarity filtering', {
            totalCompanies: companies.length,
            vectorCandidates: vectorCandidates.length,
            avgSimilarity: Array.from(similarities.values()).reduce((a, b) => a + b, 0) / similarities.size
          });
        } catch (error) {
          logger.warn('Vector similarity failed, falling back to fuzzy matching only', { error });
        }
      }

      // Stage 2: Multi-field fuzzy scoring
      for (const candidate of vectorCandidates) {
        const fuzzyScore = this.calculateFuzzyScore(targetCompany, candidate);
        const vectorSimilarity = vectorSimilarities.get(candidate.id!) || 0;

        if (fuzzyScore.totalScore >= threshold) {
          const match: DuplicateMatch = {
            company: candidate,
            confidence: fuzzyScore.totalScore,
            matchReasons: fuzzyScore.reasons,
            vectorSimilarity,
            fieldScores: fuzzyScore.fieldScores,
            mergeRecommendation: this.getMergeRecommendation(fuzzyScore.totalScore, vectorSimilarity)
          };
          
          matches.push(match);
        }
      }

      // Sort by confidence and limit results
      matches.sort((a, b) => b.confidence - a.confidence);
      const limitedMatches = matches.slice(0, maxResults);

      logger.info('Duplicate detection completed', {
        targetCompany: targetCompany.name,
        potentialMatches: limitedMatches.length,
        highConfidenceMatches: limitedMatches.filter(m => m.confidence >= 0.9).length
      });

      return limitedMatches;
    });
  }

  /**
   * Find duplicates and return backend-driven merge decision for companies
   * Frontend should use this method to get both duplicates and merge decisions
   */
  async findDuplicatesWithDecision(
    targetCompany: Company,
    options: {
      threshold?: number;
      maxResults?: number;
      includeVectorSimilarity?: boolean;
      backgroundMode?: boolean;
    } = {}
  ): Promise<ServiceResult<CompanyDuplicateCheckWithDecision>> {
    return withServiceErrorHandling(async () => {
      // Get potential duplicates using existing logic
      const duplicatesResult = await this.findPotentialDuplicates(targetCompany, options);

      if (!duplicatesResult.success || !duplicatesResult.data) {
        return {
          hasDuplicates: false,
          confidence: 0,
          duplicateMatches: [],
          recommendedAction: 'proceed',
          shouldShowMergeScreen: false,
          duplicatesForMerge: [],
          reasoning: 'No duplicates found or error occurred during detection'
        };
      }

      const duplicateMatches = duplicatesResult.data;
      const hasDuplicates = duplicateMatches.length > 0;
      const highestConfidence = hasDuplicates ? duplicateMatches[0].confidence : 0;

      // Use deduplication config for decision logic
      const config = getDeduplicationConfig();
      let recommendedAction: 'proceed' | 'merge' | 'confirm' = 'proceed';
      let shouldShowMergeScreen = false;
      let duplicatesForMerge: DuplicateMatch[] = [];

      if (hasDuplicates) {
        // Convert company confidence (0-1) to percentage (0-100) for consistency with contact logic
        const confidencePercentage = highestConfidence * 100;

        // Auto-merge disabled for companies (too risky)
        if (confidencePercentage >= config.autoMergeThreshold) {
          logger.info('CompanyDeduplicationService: Auto-merge disabled for companies - requesting confirmation', {
            confidence: confidencePercentage
          });
          recommendedAction = 'confirm';
        } else if (confidencePercentage >= config.duplicateThreshold) {
          recommendedAction = 'confirm';
        } else {
          recommendedAction = 'proceed';
        }

        // Background mode override
        if (options.backgroundMode && recommendedAction === 'confirm') {
          logger.info('CompanyDeduplicationService: Background mode - proceeding despite duplicates', {
            confidence: confidencePercentage
          });
          recommendedAction = 'proceed';
        }

        // Prepare duplicates for merge screen
        if (recommendedAction === 'confirm') {
          shouldShowMergeScreen = true;
          duplicatesForMerge = duplicateMatches;
        }
      }

      const reasoning = hasDuplicates
        ? `Found ${duplicateMatches.length} potential duplicate(s). Highest confidence: ${(highestConfidence * 100).toFixed(1)}%`
        : 'No duplicate companies found';

      logger.info('CompanyDeduplicationService: Decision computed', {
        targetCompany: targetCompany.name,
        hasDuplicates,
        confidence: highestConfidence,
        recommendedAction,
        shouldShowMergeScreen,
        duplicatesForMergeCount: duplicatesForMerge.length
      });

      return {
        hasDuplicates,
        confidence: highestConfidence,
        duplicateMatches,
        recommendedAction,
        shouldShowMergeScreen,
        duplicatesForMerge,
        reasoning
      };
    });
  }

  /**
   * Preview merge operation before execution
   */
  async previewMerge(
    primaryCompanyId: string,
    duplicateCompanyId: string
  ): Promise<ServiceResult<MergePreview>> {
    return withServiceErrorHandling(async () => {
      const [primaryEntity, duplicateEntity] = await Promise.all([
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'company\'', [primaryCompanyId]),
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'company\'', [duplicateCompanyId])
      ]);

      const primaryCompany = this.companyEntityHelper['entityToCompany'](primaryEntity);
      const duplicateCompany = this.companyEntityHelper['entityToCompany'](duplicateEntity);

      if (!primaryCompany || !duplicateCompany) {
        throw new Error('One or both companies not found');
      }

      const mergedData = this.createMergedCompanyData(primaryCompany, duplicateCompany);
      const conflictingFields = this.identifyConflictingFields(primaryCompany, duplicateCompany);
      const dataLoss = this.identifyPotentialDataLoss(primaryCompany, duplicateCompany, mergedData);

      const preview: MergePreview = {
        primaryCompany,
        duplicateCompany,
        mergedData,
        conflictingFields,
        dataLoss
      };

      return preview;
    });
  }

  /**
   * Execute company merge operation with audit trail
   */
  async mergeDuplicates(
    primaryCompanyId: string,
    duplicateCompanyId: string,
    userDecisions?: Record<string, any>
  ): Promise<ServiceResult<MergeResult>> {
    return withServiceErrorHandling(async () => {
      const transactionResult = await this.withTransaction(async (db) => {
        const preview = await this.previewMerge(primaryCompanyId, duplicateCompanyId);
        if (!preview.success || !preview.data) {
          throw new Error('Failed to preview merge');
        }

        const { primaryCompany, duplicateCompany, mergedData } = preview.data;

        // Apply user decisions to merged data
        if (userDecisions) {
          Object.assign(mergedData, userDecisions);
        }

        // Update primary company with merged data
        await this.companyEntityHelper['updateCompanyEntity'](this.db, primaryCompanyId, {
          ...mergedData,
          updated_at: new Date().toISOString()
        });

        // Transfer all relationships from duplicate to primary
        const relationshipsTransferred = await this.transferRelationships(duplicateCompanyId, primaryCompanyId);

        // Store merge audit trail
        await this.storeMergeAudit(primaryCompanyId, duplicateCompanyId, mergedData, userDecisions);

        // Delete duplicate company
        await this.db.dbRun('DELETE FROM entities WHERE id = ?', [duplicateCompanyId]);

        // Get updated primary company
        const updatedEntity = await this.db.dbGet(
          'SELECT * FROM entities WHERE id = ? AND type = \'company\'',
          [primaryCompanyId]
        );
        const updatedCompany = this.companyEntityHelper['entityToCompany'](updatedEntity);

        const result: MergeResult = {
          mergedCompany: updatedCompany!,
          preservedData: userDecisions || {},
          mergedEntities: [primaryCompanyId, duplicateCompanyId],
          relationshipsTransferred
        };

        logger.info('Companies merged successfully', {
          primaryCompany: primaryCompany.name,
          duplicateCompany: duplicateCompany.name,
          relationshipsTransferred
        });

        return result;
      });

      if (!transactionResult.success) {
        throw new Error(transactionResult.error || 'Transaction failed');
      }

      return transactionResult.data!;
    });
  }

  /**
   * Legacy method for CompanyIntelligenceService compatibility
   * Find potential duplicate companies (mapped to new implementation)
   */
  async findDuplicates(targetCompany?: Partial<Company>): Promise<ServiceResult<DuplicateCompany[]>> {
    return withServiceErrorHandling(async () => {
      let duplicates: DuplicateCompany[] = [];

      if (targetCompany) {
        // Find duplicates for a specific company
        const duplicatesResult = await this.findPotentialDuplicates(targetCompany as Company);
        if (!duplicatesResult.success || !duplicatesResult.data) {
          throw new Error(duplicatesResult.error || 'Failed to find duplicates');
        }
        duplicates = duplicatesResult.data.map(match => this.convertToLegacyFormat(targetCompany as Company, match));
      } else {
        // Find all duplicates in the database
        const companies = await this.getAllCompaniesExcept();
        duplicates = await this.findAllDuplicatePairs(companies);
      }

      logger.info('Legacy duplicate detection completed', { duplicatesFound: duplicates.length });
      return duplicates;
    });
  }

  /**
   * Legacy method for CompanyIntelligenceService compatibility
   * Get merge preview for two companies
   */
  async getMergePreview(primaryId: string, duplicateId: string): Promise<ServiceResult<CompanyMergePreview>> {
    return withServiceErrorHandling(async () => {
      const previewResult = await this.previewMerge(primaryId, duplicateId);
      if (!previewResult.success || !previewResult.data) {
        throw new Error(previewResult.error || 'Failed to get merge preview');
      }

      const { primaryCompany, duplicateCompany } = previewResult.data;
      return this.generateLegacyMergePreview(primaryCompany, duplicateCompany);
    });
  }

  /**
   * Auto-merge high confidence duplicates (legacy compatibility)
   */
  async autoMergeHighConfidence(threshold = 0.92): Promise<ServiceResult<{
    merged: number;
    skipped: number;
    errors: string[];
  }>> {
    return withServiceErrorHandling(async () => {
      const duplicatesResult = await this.findDuplicates();
      if (!duplicatesResult.success || !duplicatesResult.data) {
        throw new Error('Failed to find duplicates');
      }

      const results = {
        merged: 0,
        skipped: 0,
        errors: [] as string[]
      };

      const highConfidenceDuplicates = duplicatesResult.data.filter(d => (d.confidence / 100) >= threshold);

      for (const duplicate of highConfidenceDuplicates) {
        try {
          // Auto-merge with intelligent merge strategy
          await this.mergeDuplicates(
            duplicate.primaryCompany.id,
            duplicate.duplicateCompany.id
          );
          results.merged++;
        } catch (error) {
          results.errors.push(`Failed to merge ${duplicate.primaryCompany.name} and ${duplicate.duplicateCompany.name}: ${error}`);
          results.skipped++;
        }
      }

      logger.info('Auto-merge completed', results);
      return results;
    });
  }

  // ==================== Private Helper Methods ====================

  private async getAllCompaniesExcept(excludeId?: string): Promise<Company[]> {
    const query = excludeId 
      ? 'SELECT * FROM entities WHERE type = \'company\' AND id != ?'
      : 'SELECT * FROM entities WHERE type = \'company\'';
    
    const entities = excludeId 
      ? await this.db.dbAll(query, [excludeId])
      : await this.db.dbAll(query);

    return entities
      .map(entity => this.companyEntityHelper['entityToCompany'](entity))
      .filter(Boolean) as Company[];
  }

  private async generateCompanyEmbedding(company: Company): Promise<Float32Array> {
    if (!this.transformersService) {
      throw new Error('TransformersService not available');
    }

    // Combine company features for embedding
    const features = [
      company.name,
      company.domain || '',
      company.industry || '',
      company.description || '',
      company.location || ''
    ].filter(Boolean).join(' ');

    const modelName = 'Xenova/all-MiniLM-L6-v2';

    // Check cache first
    try {
      const cached = await this.db.dbGet(
        'SELECT embedding_vector, vector_dimension FROM company_embeddings WHERE company_id = ? AND model_name = ? AND features_text = ?',
        [company.id, modelName, features]
      );

      if (cached) {
        // Update access statistics
        await this.db.dbRun(
          'UPDATE company_embeddings SET last_accessed = CURRENT_TIMESTAMP, access_count = access_count + 1 WHERE company_id = ? AND model_name = ?',
          [company.id, modelName]
        );

        // Decrypt and reconstruct Float32Array from encrypted JSON
        let vectorData;
        if (this.encryptionService) {
          try {
            const decrypted = await this.encryptionService.decrypt(cached.embedding_vector);
            vectorData = parseEmbedding(decrypted, {
              context: 'decrypted embedding vector'
            });
          } catch (decryptError) {
            // Fallback to unencrypted if decryption fails (for backward compatibility)
            logger.warn('Failed to decrypt embedding, trying unencrypted', { companyId: company.id });
            vectorData = parseEmbedding(cached.embedding_vector, {
              context: 'fallback embedding vector'
            });
          }
        } else {
          vectorData = parseEmbedding(cached.embedding_vector, {
            context: 'unencrypted embedding vector'
          });
        }
        logger.debug('Using cached embedding', { companyId: company.id, dimension: cached.vector_dimension });
        return new Float32Array(vectorData);
      }
    } catch (error) {
      logger.warn('Failed to retrieve cached embedding, generating new one', { companyId: company.id, error });
    }

    if (!this.transformersService) {
      logger.warn('TransformersService not available, returning zero embedding');
      return new Float32Array(384); // Fallback for when service is unavailable
    }

    try {
      // Generate new embedding
      const embedding = await this.transformersService.generateEmbedding(features);
      
      // Cache the embedding with encryption
      try {
        // Encrypt the embedding vector if encryption service is available
        let embeddingToStore = JSON.stringify(Array.from(embedding));
        if (this.encryptionService) {
          try {
            embeddingToStore = await this.encryptionService.encrypt(embeddingToStore);
          } catch (encryptError) {
            logger.warn('Failed to encrypt embedding, storing unencrypted', { companyId: company.id, encryptError });
          }
        }
        
        await this.db.dbRun(
          `INSERT OR REPLACE INTO company_embeddings 
           (id, company_id, features_text, embedding_vector, vector_dimension, model_name, created_at, last_accessed, access_count) 
           VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, 1)`,
          [
            `${company.id}-${modelName}`,
            company.id,
            features,
            embeddingToStore,
            embedding.length,
            modelName
          ]
        );
        logger.debug('Cached new embedding', { companyId: company.id, dimension: embedding.length });
      } catch (cacheError) {
        logger.warn('Failed to cache embedding, continuing without cache', { companyId: company.id, cacheError });
      }

      return embedding;
    } catch (error) {
      logger.error('Failed to generate embedding, using fallback', { error });
      return new Float32Array(384); // Fallback embedding
    }
  }

  private async calculateVectorSimilarities(
    targetEmbedding: Float32Array,
    companies: Company[]
  ): Promise<Map<string, number>> {
    const similarities = new Map<string, number>();

    for (const company of companies) {
      try {
        const companyEmbedding = await this.generateCompanyEmbedding(company);
        // Use TransformersService cosine similarity calculation
        const similarity = TransformersService.calculateCosineSimilarity(targetEmbedding, companyEmbedding);
        similarities.set(company.id!, similarity);
      } catch (error) {
        logger.warn('Failed to calculate vector similarity', { companyId: company.id, error });
        similarities.set(company.id!, 0);
      }
    }

    return similarities;
  }

  // Note: cosineSimilarity method removed - using TransformersService.calculateCosineSimilarity instead

  private calculateFuzzyScore(company1: Company, company2: Company): FuzzyScore {
    const scores: Record<string, number> = {};
    const reasons: string[] = [];

    // Advanced name matching with variations
    scores.name = this.advancedNameSimilarity(company1.name, company2.name);
    if (scores.name >= 0.8) {
      reasons.push(`Name similarity: ${(scores.name * 100).toFixed(1)}%`);
    }

    // Domain-based matching with subdomain handling
    if (company1.domain && company2.domain) {
      scores.domain = this.domainSimilarity(company1.domain, company2.domain);
      if (scores.domain >= 0.9) {
        reasons.push(`Domain match: ${company1.domain} ≈ ${company2.domain}`);
      }
    }

    // Geographic location matching
    if (company1.location && company2.location) {
      scores.location = this.locationSimilarity(company1.location, company2.location);
      if (scores.location >= 0.8) {
        reasons.push(`Location similarity: ${company1.location} ≈ ${company2.location}`);
      }
    }

    // Industry/sector correlation
    if (company1.industry && company2.industry) {
      scores.industry = this.industrySimilarity(company1.industry, company2.industry);
      if (scores.industry >= 0.9) {
        reasons.push(`Same industry: ${company1.industry}`);
      }
    }

    // Website/domain cross-validation
    if (company1.website && company2.website) {
      scores.website = this.websiteSimilarity(company1.website, company2.website);
      if (scores.website >= 0.9) {
        reasons.push('Website domains match');
      }
    }

    return {
      totalScore: this.weightedScore(scores),
      fieldScores: scores,
      reasons
    };
  }

  private advancedNameSimilarity(name1: string, name2: string): number {
    // Handle business name variations
    const variations = [
      (name: string) => this.removeBusinessSuffixes(name),
      (name: string) => this.normalizeSpacing(name),
      (name: string) => this.handleAbbreviations(name),
      (name: string) => this.removeCommonWords(name)
    ];

    let maxSimilarity = 0;
    for (const variation1 of variations) {
      for (const variation2 of variations) {
        const normalized1 = variation1(name1);
        const normalized2 = variation2(name2);
        const similarity = this.levenshteinSimilarity(normalized1, normalized2);
        maxSimilarity = Math.max(maxSimilarity, similarity);
      }
    }

    return maxSimilarity;
  }

  private removeBusinessSuffixes(name: string): string {
    const pattern = new RegExp(`\\b(${this.BUSINESS_SUFFIXES.join('|')})\\b\\.?$`, 'gi');
    return name.replace(pattern, '').trim();
  }

  private normalizeSpacing(name: string): string {
    return name.replace(/\s+/g, ' ').trim().toLowerCase();
  }

  private handleAbbreviations(name: string): string {
    let normalized = name;
    for (const [abbrev, full] of Array.from(this.ABBREVIATION_MAP)) {
      // Escape special regex characters in abbreviation
      const escapedAbbrev = abbrev.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      normalized = normalized.replace(new RegExp(`\\b${escapedAbbrev}\\b`, 'gi'), full);
    }
    return normalized;
  }

  private removeCommonWords(name: string): string {
    const commonWords = ['the', 'a', 'an', 'of', 'for', 'and', 'or', 'but'];
    const words = name.toLowerCase().split(' ');
    const filtered = words.filter(word => !commonWords.includes(word));
    return filtered.join(' ');
  }

  private levenshteinSimilarity(str1: string, str2: string): number {
    const maxLength = Math.max(str1.length, str2.length);
    if (maxLength === 0) return 1;

    const distance = this.levenshteinDistance(str1.toLowerCase(), str2.toLowerCase());
    return (maxLength - distance) / maxLength;
  }

  private levenshteinDistance(str1: string, str2: string): number {
    const matrix: number[][] = [];
    const len1 = str1.length;
    const len2 = str2.length;

    for (let i = 0; i <= len2; i++) {
      matrix[i] = [i];
    }

    for (let j = 0; j <= len1; j++) {
      matrix[0][j] = j;
    }

    for (let i = 1; i <= len2; i++) {
      for (let j = 1; j <= len1; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }

    return matrix[len2][len1];
  }

  private domainSimilarity(domain1: string, domain2: string): number {
    const clean1 = domain1.replace(/^www\./, '').toLowerCase();
    const clean2 = domain2.replace(/^www\./, '').toLowerCase();
    
    if (clean1 === clean2) return 1.0;
    
    // Check if one is a subdomain of the other
    if (clean1.endsWith(clean2) || clean2.endsWith(clean1)) return 0.8;
    
    return this.levenshteinSimilarity(clean1, clean2);
  }

  private locationSimilarity(location1: string, location2: string): number {
    return this.levenshteinSimilarity(location1.toLowerCase(), location2.toLowerCase());
  }

  private industrySimilarity(industry1: string, industry2: string): number {
    return industry1.toLowerCase() === industry2.toLowerCase() ? 1.0 : 0.0;
  }

  private websiteSimilarity(website1: string, website2: string): number {
    const domain1 = this.extractDomainFromUrl(website1);
    const domain2 = this.extractDomainFromUrl(website2);
    return this.domainSimilarity(domain1, domain2);
  }

  private extractDomainFromUrl(url: string): string {
    try {
      const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
      return urlObj.hostname.replace(/^www\./, '');
    } catch {
      return url.replace(/^(https?:\/\/)?(www\.)?/, '').split('/')[0];
    }
  }

  private weightedScore(scores: Record<string, number>): number {
    const weights = {
      name: 0.4,
      domain: 0.3,
      website: 0.1,
      location: 0.1,
      industry: 0.1
    };

    let weightedSum = 0;
    let totalWeight = 0;

    for (const [field, score] of Object.entries(scores)) {
      const weight = weights[field as keyof typeof weights] || 0.1;
      weightedSum += score * weight;
      totalWeight += weight;
    }

    return totalWeight > 0 ? weightedSum / totalWeight : 0;
  }

  private getMergeRecommendation(fuzzyScore: number, vectorSimilarity: number): 'auto' | 'manual' | 'skip' {
    const combinedScore = (fuzzyScore + vectorSimilarity) / 2;
    
    if (combinedScore >= 0.95) return 'auto';
    if (combinedScore >= 0.7) return 'manual';
    return 'skip';
  }

  private createMergedCompanyData(primary: Company, duplicate: Company): Company {
    return {
      ...primary,
      // Merge logic: prefer primary, fallback to duplicate for missing fields
      name: primary.name, // Always keep primary name
      domain: primary.domain || duplicate.domain,
      website: primary.website || duplicate.website,
      industry: primary.industry || duplicate.industry,
      sector: primary.sector || duplicate.sector,
      description: this.mergeDescriptions(primary.description, duplicate.description),
      location: primary.location || duplicate.location,
      ceo: primary.ceo || duplicate.ceo,
      employees: Math.max(primary.employees || 0, duplicate.employees || 0),
      revenue: primary.revenue || duplicate.revenue,
      founded: Math.min(primary.founded || 9999, duplicate.founded || 9999),
      confidence_score: Math.max(primary.confidence_score || 0, duplicate.confidence_score || 0),
      updated_at: new Date().toISOString()
    };
  }

  private mergeDescriptions(primary?: string, duplicate?: string): string | undefined {
    if (!primary && !duplicate) return undefined;
    if (!primary) return duplicate;
    if (!duplicate) return primary;
    
    // Simple merge: longer description wins, or combine if very different
    return primary.length >= duplicate.length ? primary : duplicate;
  }

  private identifyConflictingFields(primary: Company, duplicate: Company): string[] {
    const conflicts: string[] = [];
    const fieldsToCheck = ['name', 'domain', 'industry', 'ceo', 'founded', 'revenue'];

    for (const field of fieldsToCheck) {
      const primaryValue = primary[field as keyof Company];
      const duplicateValue = duplicate[field as keyof Company];
      
      if (primaryValue && duplicateValue && primaryValue !== duplicateValue) {
        conflicts.push(field);
      }
    }

    return conflicts;
  }

  private identifyPotentialDataLoss(primary: Company, duplicate: Company, merged: Company): string[] {
    const dataLoss: string[] = [];
    
    // Check if any duplicate data would be lost
    for (const [key, value] of Object.entries(duplicate)) {
      if (value && !merged[key as keyof Company] && !primary[key as keyof Company]) {
        dataLoss.push(`${key}: ${value}`);
      }
    }

    return dataLoss;
  }

  private async transferRelationships(fromCompanyId: string, toCompanyId: string): Promise<number> {
    // Transfer all employment relationships
    const result = await this.db.dbRun(
      'UPDATE relations SET to_entity_id = ? WHERE to_entity_id = ? AND type = \'employment\'',
      [toCompanyId, fromCompanyId]
    );

    return result.changes || 0;
  }

  private async storeMergeAudit(
    primaryId: string,
    duplicateId: string,
    mergedData: Company,
    userDecisions?: Record<string, any>
  ): Promise<void> {
    const auditRecord = {
      operation: 'company_merge',
      primary_company_id: primaryId,
      duplicate_company_id: duplicateId,
      merged_data: mergedData,
      user_decisions: userDecisions,
      created_at: new Date().toISOString()
    };

    logger.info('Company merge audit', auditRecord);

    // This could be stored in a dedicated audit table if needed
    // For now, we log it for debugging and compliance
  }

  // ==================== Legacy Compatibility Methods ====================

  /**
   * Convert new DuplicateMatch format to legacy DuplicateCompany format
   */
  private convertToLegacyFormat(targetCompany: Company, match: DuplicateMatch): DuplicateCompany {
    const preview = this.generateLegacyMergePreview(targetCompany, match.company);

    return {
      id: `dup-${targetCompany.id}-${match.company.id}`,
      primaryCompany: targetCompany,
      duplicateCompany: match.company,
      confidence: Math.round(match.confidence * 100),
      similarityScore: match.confidence,
      conflictFields: this.identifyConflictingFields(targetCompany, match.company),
      reasons: match.matchReasons,
      mergePreview: preview
    };
  }

  /**
   * Generate legacy merge preview format
   */
  private generateLegacyMergePreview(primary: Company, duplicate: Company): CompanyMergePreview {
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

        if (suggested !== undefined) {
          (suggestedMerge as any)[field] = suggested;
        }
      } else if (primaryValue !== undefined) {
        // No conflict, use the value
        (suggestedMerge as any)[field] = primaryValue;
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

  /**
   * Find all duplicate pairs in a list of companies (legacy method)
   */
  private async findAllDuplicatePairs(companies: Company[]): Promise<DuplicateCompany[]> {
    const duplicates: DuplicateCompany[] = [];
    const processedPairs = new Set<string>();

    for (let i = 0; i < companies.length; i++) {
      for (let j = i + 1; j < companies.length; j++) {
        const pairId = [companies[i].id, companies[j].id].sort().join('___');
        if (processedPairs.has(pairId)) continue;
        processedPairs.add(pairId);

        const similarity = this.calculateLegacySimilarity(companies[i], companies[j]);
        if (similarity.score >= 0.7) {
          duplicates.push(this.createLegacyDuplicateEntry(companies[i], companies[j], similarity));
        }
      }
    }

    return duplicates;
  }

  /**
   * Calculate similarity using legacy algorithm for compatibility
   */
  private calculateLegacySimilarity(company1: Partial<Company>, company2: Partial<Company>): {
    score: number;
    reasons: string[];
    conflicts: string[];
  } {
    const scores: Record<string, number> = {};
    const reasons: string[] = [];
    const conflicts: string[] = [];

    // Name similarity (40% weight)
    if (company1.name && company2.name) {
      const nameSimilarity = this.levenshteinSimilarity(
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
        const domainSimilarity = this.levenshteinSimilarity(company1.domain, company2.domain);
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
      const websiteSimilarity = this.levenshteinSimilarity(company1.website, company2.website);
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

  /**
   * Create legacy duplicate entry format
   */
  private createLegacyDuplicateEntry(
    primary: Company,
    duplicate: Company,
    similarity: { score: number; reasons: string[]; conflicts: string[] }
  ): DuplicateCompany {
    const preview = this.generateLegacyMergePreview(primary, duplicate);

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
}