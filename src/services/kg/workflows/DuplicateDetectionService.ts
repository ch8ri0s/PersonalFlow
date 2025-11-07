/**
 * Duplicate Detection Service
 *
 * Handles duplicate detection for CSV import with confidence scoring
 * Feature: 001-csv-bulk-import
 */

import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../types/services';
import type { Entity } from '../../../types/kg';
import type {
  DuplicateMatch,
  DuplicateDetectionResult,
  ContactImportData,
  DuplicateHandlingMode,
} from '../../../types/bulkImport';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { normalizeEmail } from '../../../utils/validationUtils';
import * as fuzz from 'fuzzball';

export class DuplicateDetectionService extends BaseService {
  private searchService: any;

  constructor(
    db: DatabaseService,
    repositoryManager: RepositoryManager,
    searchService: any
  ) {
    super('DuplicateDetectionService', db, repositoryManager);
    this.searchService = searchService;
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Find duplicates by email (exact match) (T117)
   */
  async findByEmail(email: string): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        if (!email) {
          return [];
        }

        const normalized = normalizeEmail(email);

        // Use SearchService to find contacts with this email
        const result = await this.searchService.findByEmail(normalized);
        if (!result.success || !result.data) {
          return [];
        }

        return result.data;
      },
      {
        service: this.serviceName,
        operation: 'findByEmail',
        context: 'findByEmail',
      }
    );
  }

  /**
   * Find duplicates by name (fuzzy match) (T118)
   */
  async findByName(
    firstName: string,
    lastName?: string,
    threshold: number = 80
  ): Promise<ServiceResult<Array<{ entity: Entity; confidence: number }>>> {
    return safeExecute(
      async () => {
        if (!firstName && !lastName) {
          return [];
        }

        // Use SearchService to find contacts by name
        const searchQuery = [firstName, lastName].filter(Boolean).join(' ');
        const result = await this.searchService.searchByName(searchQuery);

        if (!result.success || !result.data) {
          return [];
        }

        // Calculate fuzzy match confidence for each result
        const matches: Array<{ entity: Entity; confidence: number }> = [];

        for (const entity of result.data) {
          const confidence = this.calculateNameSimilarity(
            firstName,
            lastName,
            entity.properties?.first_name,
            entity.properties?.last_name
          );

          if (confidence >= threshold) {
            matches.push({ entity, confidence });
          }
        }

        // Sort by confidence (highest first)
        matches.sort((a, b) => b.confidence - a.confidence);

        return matches;
      },
      {
        service: this.serviceName,
        operation: 'findByName',
        context: 'findByName',
      }
    );
  }

  /**
   * Calculate name similarity using fuzzy matching
   */
  private calculateNameSimilarity(
    firstName1: string,
    lastName1: string | undefined,
    firstName2: string,
    lastName2: string | undefined
  ): number {
    const scores: number[] = [];

    // Compare first names
    if (firstName1 && firstName2) {
      const firstNameScore = fuzz.ratio(
        firstName1.toLowerCase(),
        firstName2.toLowerCase()
      );
      scores.push(firstNameScore);
    }

    // Compare last names
    if (lastName1 && lastName2) {
      const lastNameScore = fuzz.ratio(
        lastName1.toLowerCase(),
        lastName2.toLowerCase()
      );
      scores.push(lastNameScore);
    }

    // Return average of all scores
    if (scores.length === 0) return 0;
    return scores.reduce((sum, score) => sum + score, 0) / scores.length;
  }

  /**
   * Calculate duplicate confidence score (T119)
   */
  calculateConfidence(
    csvData: ContactImportData,
    existingContact: Entity
  ): ServiceResult<number> {
    try {
      let totalScore = 0;
      let factorsCount = 0;

      // Email match (highest weight: 100 points if exact match)
      if (csvData.email && existingContact.properties?.email) {
        const csvEmail = normalizeEmail(csvData.email);
        const existingEmail = normalizeEmail(existingContact.properties.email);
        if (csvEmail === existingEmail) {
          totalScore += 100;
          factorsCount += 1;
        }
      }

      // First name match (fuzzy, 0-100 points)
      if (csvData.first_name && existingContact.properties?.first_name) {
        const firstNameScore = fuzz.ratio(
          csvData.first_name.toLowerCase(),
          existingContact.properties.first_name.toLowerCase()
        );
        totalScore += firstNameScore;
        factorsCount += 1;
      }

      // Last name match (fuzzy, 0-100 points)
      if (csvData.last_name && existingContact.properties?.last_name) {
        const lastNameScore = fuzz.ratio(
          csvData.last_name.toLowerCase(),
          existingContact.properties.last_name.toLowerCase()
        );
        totalScore += lastNameScore;
        factorsCount += 1;
      }

      // Phone match (exact, 100 points)
      if (csvData.phone && existingContact.properties?.phone) {
        // Compare normalized phone numbers
        const csvPhone = csvData.phone.replace(/\D/g, '');
        const existingPhone = existingContact.properties.phone.replace(/\D/g, '');
        if (csvPhone === existingPhone) {
          totalScore += 100;
          factorsCount += 1;
        }
      }

      // Company match (fuzzy, 0-100 points, lower weight)
      if (csvData.company && existingContact.properties?.company) {
        const companyScore = fuzz.ratio(
          csvData.company.toLowerCase(),
          existingContact.properties.company.toLowerCase()
        );
        totalScore += companyScore * 0.5; // Half weight
        factorsCount += 0.5;
      }

      // Calculate average confidence
      const confidence = factorsCount > 0 ? totalScore / factorsCount : 0;

      return {
        success: true,
        data: Math.round(confidence),
      };
    } catch (error) {
      return {
        success: false,
        error: (error as Error).message,
        data: 0,
      };
    }
  }

  /**
   * Find best duplicate match for CSV row (T120)
   */
  async findBestMatch(
    csvData: ContactImportData
  ): Promise<ServiceResult<DuplicateMatch | null>> {
    return safeExecute(
      async () => {
        const candidates: Array<{ entity: Entity; confidence: number }> = [];

        // 1. Try email match first (highest confidence)
        if (csvData.email) {
          const emailMatches = await this.findByEmail(csvData.email);
          if (emailMatches.success && emailMatches.data) {
            for (const entity of emailMatches.data) {
              const confidenceResult = this.calculateConfidence(csvData, entity);
              if (confidenceResult.success && confidenceResult.data) {
                candidates.push({
                  entity,
                  confidence: confidenceResult.data,
                });
              }
            }
          }
        }

        // 2. Try name match if no email matches
        if (candidates.length === 0 && (csvData.first_name || csvData.last_name)) {
          const nameMatches = await this.findByName(
            csvData.first_name,
            csvData.last_name || undefined,
            60 // Lower threshold for broader search
          );
          if (nameMatches.success && nameMatches.data) {
            for (const match of nameMatches.data) {
              const confidenceResult = this.calculateConfidence(
                csvData,
                match.entity
              );
              if (confidenceResult.success && confidenceResult.data) {
                candidates.push({
                  entity: match.entity,
                  confidence: confidenceResult.data,
                });
              }
            }
          }
        }

        // 3. Find best match (highest confidence)
        if (candidates.length === 0) {
          return null;
        }

        candidates.sort((a, b) => b.confidence - a.confidence);
        const bestMatch = candidates[0];

        const duplicateMatch: DuplicateMatch = {
          existing_contact_id: bestMatch.entity.id,
          confidence: bestMatch.confidence,
          match_type:
            csvData.email && csvData.email === bestMatch.entity.properties?.email
              ? 'email_exact'
              : 'name_fuzzy',
          existing_data: bestMatch.entity.properties || {},
        };

        return duplicateMatch;
      },
      {
        service: this.serviceName,
        operation: 'findBestMatch',
        context: 'findBestMatch',
      }
    );
  }

  /**
   * Get list of matched fields between CSV data and existing contact
   */
  private getMatchedFields(
    csvData: ContactImportData,
    existingContact: Entity
  ): string[] {
    const matchedFields: string[] = [];

    if (
      csvData.email &&
      normalizeEmail(csvData.email) ===
        normalizeEmail(existingContact.properties?.email)
    ) {
      matchedFields.push('email');
    }

    if (
      csvData.first_name &&
      csvData.first_name.toLowerCase() ===
        existingContact.properties?.first_name?.toLowerCase()
    ) {
      matchedFields.push('first_name');
    }

    if (
      csvData.last_name &&
      csvData.last_name.toLowerCase() ===
        existingContact.properties?.last_name?.toLowerCase()
    ) {
      matchedFields.push('last_name');
    }

    if (csvData.phone && csvData.phone === existingContact.properties?.phone) {
      matchedFields.push('phone');
    }

    return matchedFields;
  }

  /**
   * Batch duplicate detection for multiple CSV rows (T121)
   */
  async batchDetectDuplicates(
    rows: ContactImportData[]
  ): Promise<ServiceResult<DuplicateDetectionResult[]>> {
    return safeExecute(
      async () => {
        const results: DuplicateDetectionResult[] = [];

        for (let i = 0; i < rows.length; i++) {
          const row = rows[i];
          const matchResult = await this.findBestMatch(row);

          // Convert ContactImportData to Record<string, string>
          const csvDataRecord: Record<string, string> = {};
          if (row.first_name) csvDataRecord.first_name = row.first_name;
          if (row.last_name) csvDataRecord.last_name = row.last_name || '';
          if (row.email) csvDataRecord.email = row.email || '';
          if (row.phone) csvDataRecord.phone = row.phone || '';
          if (row.company) csvDataRecord.company = row.company || '';
          if (row.job_title) csvDataRecord.job_title = row.job_title || '';
          if (row.notes) csvDataRecord.notes = row.notes || '';

          const result: DuplicateDetectionResult = {
            csv_row_number: i + 1,
            csv_data: csvDataRecord,
            matches: matchResult.success && matchResult.data ? [matchResult.data] : [],
            recommended_action: this.getRecommendedAction(
              matchResult.success && matchResult.data ? matchResult.data : null
            ),
          };

          results.push(result);
        }

        return results;
      },
      {
        service: this.serviceName,
        operation: 'batchDetectDuplicates',
        context: 'batchDetectDuplicates',
      }
    );
  }

  /**
   * Get recommended action based on duplicate match confidence
   */
  private getRecommendedAction(
    match: DuplicateMatch | null
  ): DuplicateHandlingMode {
    if (!match) {
      return 'create_anyway'; // No duplicate found, create new
    }

    // High confidence (>=90): recommend update
    if (match.confidence >= 90) {
      return 'update';
    }

    // Medium confidence (70-89): recommend skip (let user decide)
    if (match.confidence >= 70) {
      return 'skip';
    }

    // Low confidence (<70): create new
    return 'create_anyway';
  }
}
