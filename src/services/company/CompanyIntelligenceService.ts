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
  operationName = 'intelligence_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyIntelligenceService')
  );
};
import { Company } from './CompanyService';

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
  constructor(db: DatabaseService) {
    super(db);
  }

  async initialize(): Promise<void> {
    logger.info('CompanyIntelligenceService initialized');
  }

  async shutdown(): Promise<void> {
    logger.info('CompanyIntelligenceService shut down');
  }


  /**
   * Find potential duplicate companies
   */
  async findDuplicates(targetCompany?: Partial<Company>): Promise<ServiceResult<DuplicateCompany[]>> {
    return withServiceErrorHandling(async () => {
      const duplicates: DuplicateCompany[] = [];
      
      if (targetCompany) {
        // Find duplicates for a specific company
        const entities = await this.db.dbAll(
          'SELECT * FROM entities WHERE type = \'Company\' AND id != ? ORDER BY created_at DESC',
          [targetCompany.id || 'new']
        );
        const companies = entities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

        for (const company of companies) {
          const similarity = this.calculateSimilarity(targetCompany, company);
          if (similarity.score >= 0.7) {
            duplicates.push(this.createDuplicateEntry(targetCompany as Company, company, similarity));
          }
        }
      } else {
        // Find all duplicates in the database
        const entities = await this.db.dbAll(
          'SELECT * FROM entities WHERE type = \'Company\' ORDER BY created_at DESC'
        );
        const companies = entities.map(e => this.companyEntityHelper['entityToCompany'](e)).filter(Boolean) as Company[];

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
      }

      logger.info('Duplicate detection completed', { duplicatesFound: duplicates.length });
      return { success: true, data: duplicates };
    });
  }

  /**
   * Get merge preview for two companies
   */
  async getMergePreview(primaryId: string, duplicateId: string): Promise<ServiceResult<CompanyMergePreview>> {
    return withServiceErrorHandling(async () => {
      const [primaryEntity, duplicateEntity] = await Promise.all([
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [primaryId]),
        this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId])
      ]);
      
      const primary = this.companyEntityHelper['entityToCompany'](primaryEntity);
      const duplicate = this.companyEntityHelper['entityToCompany'](duplicateEntity);

      if (!primary || !duplicate) {
        throw new Error('One or both companies not found');
      }

      const preview = this.generateMergePreview(primary, duplicate);
      return { success: true, data: preview };
    });
  }

  /**
   * Merge duplicate companies with intelligent conflict resolution
   */
  async mergeDuplicates(
    primaryId: string,
    duplicateId: string,
    options?: MergeOptions
  ): Promise<ServiceResult<Company>> {
    return withServiceErrorHandling(async () => {
      const mergedCompany = await this.executeInTransaction(async () => {
        const [primaryEntity, duplicateEntity] = await Promise.all([
          this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [primaryId]),
          this.db.dbGet('SELECT * FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId])
        ]);
        
        const primary = this.entityToCompany(primaryEntity);
        const duplicate = this.entityToCompany(duplicateEntity);

        if (!primary || !duplicate) {
          throw new Error('One or both companies not found');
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
          await this.companyEntityHelper['updateCompanyEntity'](this.db, primaryId, mergeData);
        }

        // Transfer all relationships from duplicate to primary
        await this.transferRelationships(duplicateId, primaryId);

        // Create audit trail
        await this.createMergeAuditTrail(primaryId, duplicateId, mergeData);

        // Delete the duplicate entity
        await this.db.dbRun('DELETE FROM entities WHERE id = ? AND type = \'Company\'', [duplicateId]);

        // Get the updated company using the helper
        const updatedCompany = await this.companyEntityHelper['getCompanyById'](this.db, primaryId);

        logger.info('Companies merged successfully', {
          primaryId,
          duplicateId,
          mergedFields: Object.keys(mergeData)
        });

        return updatedCompany!;
      });

      return { success: true, data: mergedCompany };
    });
  }

  /**
   * Auto-merge high confidence duplicates
   */
  async autoMergeHighConfidence(threshold = 0.92): Promise<ServiceResult<{
    merged: number;
    skipped: number;
    errors: string[];
  }>> {
    return withServiceErrorHandling(async () => {
      const duplicatesResult = await this.findDuplicates();
      if (!duplicatesResult.success) {
        throw new Error('Failed to find duplicates');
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
      return { success: true, data: results };
    });
  }

  // ==================== Private Helper Methods ====================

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
      'country', 'stock_symbol', 'employees', 'founded'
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

        suggestedMerge[field] = suggested;
      } else {
        // No conflict, use the value
        suggestedMerge[field] = primaryValue;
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