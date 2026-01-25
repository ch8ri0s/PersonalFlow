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
      const scores = this.collectMatchScores(csvData, existingContact);
      const confidence = this.calculateAverageScore(scores);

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
   * Collect all match scores
   */
  private collectMatchScores(
    csvData: ContactImportData,
    existingContact: Entity
  ): Array<{ score: number; weight: number }> {
    const scores: Array<{ score: number; weight: number }> = [];

    this.addEmailScore(csvData, existingContact, scores);
    this.addFirstNameScore(csvData, existingContact, scores);
    this.addLastNameScore(csvData, existingContact, scores);
    this.addPhoneScore(csvData, existingContact, scores);
    this.addCompanyScore(csvData, existingContact, scores);

    return scores;
  }

  /**
   * Add email match score
   */
  private addEmailScore(
    csvData: ContactImportData,
    existingContact: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.email || !existingContact.properties?.email) {
      return;
    }

    const csvEmail = normalizeEmail(csvData.email);
    const existingEmail = normalizeEmail(existingContact.properties.email);

    if (csvEmail === existingEmail) {
      scores.push({ score: 100, weight: 1 });
    }
  }

  /**
   * Add first name match score
   */
  private addFirstNameScore(
    csvData: ContactImportData,
    existingContact: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.first_name || !existingContact.properties?.first_name) {
      return;
    }

    const score = fuzz.ratio(
      csvData.first_name.toLowerCase(),
      existingContact.properties.first_name.toLowerCase()
    );
    scores.push({ score, weight: 1 });
  }

  /**
   * Add last name match score
   */
  private addLastNameScore(
    csvData: ContactImportData,
    existingContact: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.last_name || !existingContact.properties?.last_name) {
      return;
    }

    const score = fuzz.ratio(
      csvData.last_name.toLowerCase(),
      existingContact.properties.last_name.toLowerCase()
    );
    scores.push({ score, weight: 1 });
  }

  /**
   * Add phone match score
   */
  private addPhoneScore(
    csvData: ContactImportData,
    existingContact: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.phone || !existingContact.properties?.phone) {
      return;
    }

    const csvPhone = csvData.phone.replace(/\D/g, '');
    const existingPhone = existingContact.properties.phone.replace(/\D/g, '');

    if (csvPhone === existingPhone) {
      scores.push({ score: 100, weight: 1 });
    }
  }

  /**
   * Add company match score
   */
  private addCompanyScore(
    csvData: ContactImportData,
    existingContact: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.company || !existingContact.properties?.company) {
      return;
    }

    const score = fuzz.ratio(
      csvData.company.toLowerCase(),
      existingContact.properties.company.toLowerCase()
    );
    scores.push({ score, weight: 0.5 }); // Half weight
  }

  /**
   * Calculate weighted average score
   */
  private calculateAverageScore(
    scores: Array<{ score: number; weight: number }>
  ): number {
    if (scores.length === 0) {
      return 0;
    }

    const totalScore = scores.reduce(
      (sum, item) => sum + item.score * item.weight,
      0
    );
    const totalWeight = scores.reduce((sum, item) => sum + item.weight, 0);

    return totalWeight > 0 ? totalScore / totalWeight : 0;
  }

  /**
   * Find best duplicate match for CSV row (T120)
   */
  async findBestMatch(
    csvData: ContactImportData
  ): Promise<ServiceResult<DuplicateMatch | null>> {
    return safeExecute(
      async () => {
        const candidates = await this.collectMatchCandidates(csvData);

        if (candidates.length === 0) {
          return null;
        }

        const bestMatch = this.selectBestCandidate(candidates);
        return this.createDuplicateMatch(csvData, bestMatch);
      },
      {
        service: this.serviceName,
        operation: 'findBestMatch',
        context: 'findBestMatch',
      }
    );
  }

  /**
   * Collect all match candidates from email and name searches
   */
  private async collectMatchCandidates(
    csvData: ContactImportData
  ): Promise<Array<{ entity: Entity; confidence: number }>> {
    const candidates: Array<{ entity: Entity; confidence: number }> = [];

    await this.addEmailMatchCandidates(csvData, candidates);

    if (candidates.length === 0) {
      await this.addNameMatchCandidates(csvData, candidates);
    }

    return candidates;
  }

  /**
   * Add candidates from email matching
   */
  private async addEmailMatchCandidates(
    csvData: ContactImportData,
    candidates: Array<{ entity: Entity; confidence: number }>
  ): Promise<void> {
    if (!csvData.email) {
      return;
    }

    const emailMatches = await this.findByEmail(csvData.email);
    if (!emailMatches.success || !emailMatches.data) {
      return;
    }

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

  /**
   * Add candidates from name matching
   */
  private async addNameMatchCandidates(
    csvData: ContactImportData,
    candidates: Array<{ entity: Entity; confidence: number }>
  ): Promise<void> {
    if (!csvData.first_name && !csvData.last_name) {
      return;
    }

    const nameMatches = await this.findByName(
      csvData.first_name,
      csvData.last_name || undefined,
      60 // Lower threshold for broader search
    );

    if (!nameMatches.success || !nameMatches.data) {
      return;
    }

    for (const match of nameMatches.data) {
      const confidenceResult = this.calculateConfidence(csvData, match.entity);
      if (confidenceResult.success && confidenceResult.data) {
        candidates.push({
          entity: match.entity,
          confidence: confidenceResult.data,
        });
      }
    }
  }

  /**
   * Select best candidate (highest confidence)
   */
  private selectBestCandidate(
    candidates: Array<{ entity: Entity; confidence: number }>
  ): { entity: Entity; confidence: number } {
    candidates.sort((a, b) => b.confidence - a.confidence);
    return candidates[0];
  }

  /**
   * Create duplicate match result
   */
  private createDuplicateMatch(
    csvData: ContactImportData,
    bestMatch: { entity: Entity; confidence: number }
  ): DuplicateMatch {
    const isEmailMatch = csvData.email === bestMatch.entity.properties?.email;

    return {
      existing_contact_id: bestMatch.entity.id,
      confidence: bestMatch.confidence,
      match_type: isEmailMatch ? 'email_exact' : 'name_fuzzy',
      existing_data: bestMatch.entity.properties || {},
    };
  }

  /**
   * Get list of matched fields between CSV data and existing contact
   */
  private getMatchedFields(
    csvData: ContactImportData,
    existingContact: Entity
  ): string[] {
    const matchedFields: string[] = [];

    this.checkEmailMatch(csvData, existingContact, matchedFields);
    this.checkFirstNameMatch(csvData, existingContact, matchedFields);
    this.checkLastNameMatch(csvData, existingContact, matchedFields);
    this.checkPhoneMatch(csvData, existingContact, matchedFields);

    return matchedFields;
  }

  /**
   * Check if email matches
   */
  private checkEmailMatch(
    csvData: ContactImportData,
    existingContact: Entity,
    matchedFields: string[]
  ): void {
    if (!csvData.email || !existingContact.properties?.email) {
      return;
    }

    const csvEmail = normalizeEmail(csvData.email);
    const existingEmail = normalizeEmail(existingContact.properties.email);

    if (csvEmail === existingEmail) {
      matchedFields.push('email');
    }
  }

  /**
   * Check if first name matches
   */
  private checkFirstNameMatch(
    csvData: ContactImportData,
    existingContact: Entity,
    matchedFields: string[]
  ): void {
    const csvName = csvData.first_name?.toLowerCase();
    const existingName = existingContact.properties?.first_name?.toLowerCase();

    if (csvName && existingName && csvName === existingName) {
      matchedFields.push('first_name');
    }
  }

  /**
   * Check if last name matches
   */
  private checkLastNameMatch(
    csvData: ContactImportData,
    existingContact: Entity,
    matchedFields: string[]
  ): void {
    const csvName = csvData.last_name?.toLowerCase();
    const existingName = existingContact.properties?.last_name?.toLowerCase();

    if (csvName && existingName && csvName === existingName) {
      matchedFields.push('last_name');
    }
  }

  /**
   * Check if phone matches
   */
  private checkPhoneMatch(
    csvData: ContactImportData,
    existingContact: Entity,
    matchedFields: string[]
  ): void {
    if (csvData.phone && csvData.phone === existingContact.properties?.phone) {
      matchedFields.push('phone');
    }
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
          const result = await this.detectRowDuplicate(rows[i], i + 1);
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
   * Detect duplicate for a single row
   */
  private async detectRowDuplicate(
    row: ContactImportData,
    rowNumber: number
  ): Promise<DuplicateDetectionResult> {
    const matchResult = await this.findBestMatch(row);
    const csvDataRecord = this.convertToRecord(row);
    const match =
      matchResult.success && matchResult.data ? matchResult.data : null;

    return {
      csv_row_number: rowNumber,
      csv_data: csvDataRecord,
      matches: match ? [match] : [],
      recommended_action: this.getRecommendedAction(match),
    };
  }

  /**
   * Convert ContactImportData to Record<string, string>
   */
  private convertToRecord(row: ContactImportData): Record<string, string> {
    const fieldMappings: Array<{
      key: Exclude<keyof ContactImportData, 'tags'>;
      field: string;
    }> = [
      { key: 'first_name', field: 'first_name' },
      { key: 'last_name', field: 'last_name' },
      { key: 'email', field: 'email' },
      { key: 'phone', field: 'phone' },
      { key: 'company', field: 'company' },
      { key: 'job_title', field: 'job_title' },
      { key: 'notes', field: 'notes' },
    ];

    const record: Record<string, string> = {};

    for (const { key, field } of fieldMappings) {
      const value = row[key];
      if (value) {
        record[field] = value;
      }
    }

    return record;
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
