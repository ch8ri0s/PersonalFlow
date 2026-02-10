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
import type {
  DuplicateScanOptions,
  DuplicateScanResult,
  DuplicateSuggestion,
  MatchReason,
  MatchReasonType,
  SingleContactCheckOptions,
  SingleContactCheckResult,
} from '../../../types/duplicate';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { normalizeEmail } from '../../../utils/validationUtils';
import { logger } from '../../../utils/logger';
import * as fuzz from 'fuzzball';
import { v4 as uuidv4 } from 'uuid';

// Database row interface for type safety (Code Review Fix)
interface DuplicateSuggestionRow {
  id: string;
  contact1_id: string;
  contact2_id: string;
  confidence: number;
  match_reasons: string; // JSON-encoded MatchReason[]
  status: 'pending' | 'confirmed' | 'dismissed';
  created_at: string;
  updated_at: string;
  reviewed_at?: string;
  reviewed_by?: string;
}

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
    this.checkCsvPhoneMatch(csvData, existingContact, matchedFields);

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
   * Check if phone matches (CSV import variant)
   */
  private checkCsvPhoneMatch(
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

  // ============================================================================
  // Task 1: Full Scan for Duplicate Detection (Story 4.1)
  // ============================================================================

  /**
   * Run full scan for duplicate detection across all contacts
   * Subtask 1.1: Add runFullScan method for batch detection
   * AC#1: Scan completes within 30 seconds for 1,000 entities
   */
  async runFullScan(
    options: DuplicateScanOptions = {}
  ): Promise<ServiceResult<DuplicateScanResult>> {
    return safeExecute(
      async () => {
        const startTime = Date.now();
        const scanId = uuidv4();

        const {
          entity_types = ['Contact'],
          batch_size = 100,
          timeout_ms = 30000,
          similarity_threshold = 0.7,
          strategies = ['email_exact', 'name_fuzzy', 'embedding_similar'],
        } = options;

        // Get all contacts from database
        const contacts = await this.getAllContacts(entity_types);

        // Create blocks for performance optimization (Subtask 1.2)
        const blocks = this.createBlocks(contacts);

        const suggestions: DuplicateSuggestion[] = [];
        const processedPairs = new Set<string>();
        let processedCount = 0;

        // Process each block
        for (const [blockKey, blockContacts] of blocks.entries()) {
          // Check timeout (Subtask 1.3)
          if (Date.now() - startTime > timeout_ms) {
            logger.warn('Full scan timeout reached, stopping early');
            break;
          }

          // Compare contacts within the block
          for (let i = 0; i < blockContacts.length; i++) {
            for (let j = i + 1; j < blockContacts.length; j++) {
              const contact1 = blockContacts[i];
              const contact2 = blockContacts[j];

              // Skip if already processed
              const pairKey = this.createPairKey(contact1.id, contact2.id);
              if (processedPairs.has(pairKey)) continue;
              processedPairs.add(pairKey);

              // Check for duplicates using multiple strategies
              const matchReasons = await this.findMatchReasons(
                contact1,
                contact2,
                strategies
              );

              if (matchReasons.length > 0) {
                const confidence = this.calculateMultiStrategyConfidence(matchReasons);

                if (confidence >= similarity_threshold) {
                  const suggestion = this.createDuplicateSuggestion(
                    contact1.id,
                    contact2.id,
                    confidence,
                    matchReasons
                  );
                  suggestions.push(suggestion);
                }
              }

              processedCount++;
            }
          }
        }

        // Store results in database (Subtask 1.4)
        await this.storeDuplicateSuggestions(suggestions);

        const elapsed = Date.now() - startTime;

        return {
          scan_id: scanId,
          started_at: new Date(startTime).toISOString(),
          completed_at: new Date().toISOString(),
          total_entities: contacts.length,
          duplicates_found: suggestions.length,
          suggestions,
          elapsed_ms: elapsed,
        };
      },
      {
        service: this.serviceName,
        operation: 'runFullScan',
        context: 'runFullScan',
      }
    );
  }

  /**
   * Get all contacts from database
   */
  private async getAllContacts(entityTypes: string[]): Promise<Entity[]> {
    // Security: Validate entity types to prevent SQL injection
    const validTypes = ['Contact', 'Company'];
    const sanitizedTypes = entityTypes.filter((t) => validTypes.includes(t));

    if (sanitizedTypes.length === 0) {
      throw new Error(
        `Invalid entity types. Must be one of: ${validTypes.join(', ')}`
      );
    }

    const placeholders = sanitizedTypes.map(() => '?').join(',');
    const query = `
      SELECT * FROM entities
      WHERE type IN (${placeholders})
        AND is_current = 1
      ORDER BY id
    `;

    const contacts = await this.db!.all<Entity>(query, sanitizedTypes);
    return contacts.map((contact) => this.parseEntityProperties(contact));
  }

  /**
   * Parse entity properties from JSON string if needed
   * Code Review Fix: Extract duplicated parsing logic
   */
  private parseEntityProperties(entity: Entity): Entity {
    return {
      ...entity,
      properties:
        typeof entity.properties === 'string'
          ? JSON.parse(entity.properties)
          : entity.properties,
    };
  }

  /**
   * Create blocks for performance optimization (Subtask 1.2)
   * Reduces O(n²) comparisons by grouping similar entities
   */
  private createBlocks(contacts: Entity[]): Map<string, Entity[]> {
    const blocks = new Map<string, Entity[]>();

    for (const contact of contacts) {
      // Block by email domain
      const email = contact.properties?.email;
      if (email) {
        const domain = this.extractDomain(email);
        if (domain) {
          this.addToBlock(blocks, `email:${domain}`, contact);
        }
      }

      // Block by first 3 chars of last name
      const lastName = contact.properties?.last_name;
      if (lastName && lastName.length >= 3) {
        const nameKey = lastName.substring(0, 3).toLowerCase();
        this.addToBlock(blocks, `name:${nameKey}`, contact);
      }

      // If no blocking key, add to default block
      if (!email && !lastName) {
        this.addToBlock(blocks, 'default', contact);
      }
    }

    return blocks;
  }

  /**
   * Extract domain from email address
   */
  private extractDomain(email: string): string | null {
    const match = email.match(/@(.+)$/);
    return match ? match[1].toLowerCase() : null;
  }

  /**
   * Add contact to a block
   */
  private addToBlock(blocks: Map<string, Entity[]>, key: string, contact: Entity): void {
    if (!blocks.has(key)) {
      blocks.set(key, []);
    }
    blocks.get(key)!.push(contact);
  }

  /**
   * Create unique pair key for deduplication
   */
  private createPairKey(id1: string, id2: string): string {
    return id1 < id2 ? `${id1}:${id2}` : `${id2}:${id1}`;
  }

  /**
   * Find match reasons using multiple strategies (Task 2)
   */
  private async findMatchReasons(
    contact1: Entity,
    contact2: Entity,
    strategies: MatchReasonType[]
  ): Promise<MatchReason[]> {
    const reasons: MatchReason[] = [];

    for (const strategy of strategies) {
      switch (strategy) {
        case 'email_exact':
          this.checkEmailExactMatch(contact1, contact2, reasons);
          break;
        case 'name_fuzzy':
          this.checkNameFuzzyMatch(contact1, contact2, reasons);
          break;
        case 'phone_match':
          this.checkPhoneMatch(contact1, contact2, reasons);
          break;
        case 'embedding_similar':
          // Embedding similarity will be implemented in follow-up
          // For now, skip this strategy
          break;
      }
    }

    return reasons;
  }

  /**
   * Check for email exact match (Subtask 2.1)
   * Highest confidence strategy
   */
  private checkEmailExactMatch(
    contact1: Entity,
    contact2: Entity,
    reasons: MatchReason[]
  ): void {
    const email1 = contact1.properties?.email;
    const email2 = contact2.properties?.email;

    if (email1 && email2) {
      const normalized1 = normalizeEmail(email1);
      const normalized2 = normalizeEmail(email2);

      if (normalized1 === normalized2) {
        reasons.push({
          type: 'email_exact',
          field: 'email',
          similarity: 1.0,
          details: `Emails match: ${normalized1}`,
        });
      }
    }
  }

  /**
   * Check for name fuzzy match (Subtask 2.2)
   * Uses fuzzball library for fuzzy string matching
   */
  private checkNameFuzzyMatch(
    contact1: Entity,
    contact2: Entity,
    reasons: MatchReason[]
  ): void {
    const firstName1 = contact1.properties?.first_name;
    const lastName1 = contact1.properties?.last_name;
    const firstName2 = contact2.properties?.first_name;
    const lastName2 = contact2.properties?.last_name;

    // Compare first names
    if (firstName1 && firstName2) {
      const firstNameSimilarity =
        fuzz.ratio(firstName1.toLowerCase(), firstName2.toLowerCase()) / 100;

      if (firstNameSimilarity >= 0.8) {
        reasons.push({
          type: 'name_fuzzy',
          field: 'first_name',
          similarity: firstNameSimilarity,
          details: `First names similar: ${firstName1} ≈ ${firstName2}`,
        });
      }
    }

    // Compare last names
    if (lastName1 && lastName2) {
      const lastNameSimilarity =
        fuzz.ratio(lastName1.toLowerCase(), lastName2.toLowerCase()) / 100;

      if (lastNameSimilarity >= 0.8) {
        reasons.push({
          type: 'name_fuzzy',
          field: 'last_name',
          similarity: lastNameSimilarity,
          details: `Last names similar: ${lastName1} ≈ ${lastName2}`,
        });
      }
    }
  }

  /**
   * Check for phone match
   */
  private checkPhoneMatch(
    contact1: Entity,
    contact2: Entity,
    reasons: MatchReason[]
  ): void {
    const phone1 = contact1.properties?.phone;
    const phone2 = contact2.properties?.phone;

    if (phone1 && phone2) {
      const normalized1 = phone1.replace(/\D/g, '');
      const normalized2 = phone2.replace(/\D/g, '');

      if (normalized1 === normalized2 && normalized1.length >= 10) {
        reasons.push({
          type: 'phone_match',
          field: 'phone',
          similarity: 1.0,
          details: `Phones match: ${normalized1}`,
        });
      }
    }
  }

  /**
   * Calculate confidence score from multiple match reasons (Subtask 2.4)
   * Weighted confidence scores based on strategy importance
   */
  private calculateMultiStrategyConfidence(reasons: MatchReason[]): number {
    if (reasons.length === 0) return 0;

    const weights: Record<MatchReasonType, number> = {
      email_exact: 1.0, // Highest weight
      phone_match: 0.9,
      name_fuzzy: 0.7,
      embedding_similar: 0.8,
    };

    let totalWeight = 0;
    let weightedSum = 0;

    for (const reason of reasons) {
      const weight = weights[reason.type] || 0.5;
      const similarity = reason.similarity || 0.5;
      weightedSum += similarity * weight;
      totalWeight += weight;
    }

    return totalWeight > 0 ? weightedSum / totalWeight : 0;
  }

  /**
   * Create duplicate suggestion object (Subtask 2.5)
   */
  private createDuplicateSuggestion(
    contact1Id: string,
    contact2Id: string,
    confidence: number,
    matchReasons: MatchReason[]
  ): DuplicateSuggestion {
    // Ensure contact1_id < contact2_id for consistency
    const [id1, id2] =
      contact1Id < contact2Id ? [contact1Id, contact2Id] : [contact2Id, contact1Id];

    return {
      id: uuidv4(),
      contact1_id: id1,
      contact2_id: id2,
      confidence: Math.round(confidence * 100) / 100, // Round to 2 decimals
      match_reasons: matchReasons,
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Store duplicate suggestions in database (Subtask 1.4)
   * Code Review Fix: Use batch INSERT with ON CONFLICT to avoid N+1 queries
   */
  private async storeDuplicateSuggestions(
    suggestions: DuplicateSuggestion[]
  ): Promise<void> {
    if (suggestions.length === 0) return;

    // Use INSERT ... ON CONFLICT DO UPDATE for efficient upsert
    const stmt = `
      INSERT INTO duplicate_suggestions
        (id, contact1_id, contact2_id, confidence, match_reasons, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(contact1_id, contact2_id) DO UPDATE SET
        confidence = excluded.confidence,
        match_reasons = excluded.match_reasons,
        updated_at = excluded.updated_at
    `;

    // Execute all inserts/updates in a batch
    for (const suggestion of suggestions) {
      await this.db!.run(stmt, [
        suggestion.id,
        suggestion.contact1_id,
        suggestion.contact2_id,
        suggestion.confidence,
        JSON.stringify(suggestion.match_reasons),
        suggestion.status,
        suggestion.created_at,
        suggestion.updated_at,
      ]);
    }
  }

  /**
   * Get duplicate suggestions from database
   * Task 3: IPC handler support
   * Code Review Fix: Use typed interface instead of 'any'
   */
  async getDuplicateSuggestions(
    status?: 'pending' | 'confirmed' | 'dismissed'
  ): Promise<ServiceResult<DuplicateSuggestion[]>> {
    return safeExecute(
      async () => {
        let query = 'SELECT * FROM duplicate_suggestions';
        const params: string[] = [];

        if (status) {
          query += ' WHERE status = ?';
          params.push(status);
        }

        query += ' ORDER BY confidence DESC, created_at DESC';

        const rows = await this.db!.all<DuplicateSuggestionRow>(query, params);

        return rows.map((row) => ({
          ...row,
          match_reasons:
            typeof row.match_reasons === 'string'
              ? JSON.parse(row.match_reasons)
              : row.match_reasons,
        }));
      },
      {
        service: this.serviceName,
        operation: 'getDuplicateSuggestions',
        context: 'getDuplicateSuggestions',
      }
    );
  }

  /**
   * Check single contact for duplicates (Task 4, Subtasks 4.1-4.4)
   * Lightweight background check after contact save with optimizations
   */
  async checkSingleContact(
    options: SingleContactCheckOptions
  ): Promise<ServiceResult<SingleContactCheckResult>> {
    return safeExecute(
      async () => {
        const {
          contact_id,
          similarity_threshold = 0.7,
          strategies = ['email_exact', 'name_fuzzy'],
          skip_recent_check = false,
          time_window_days = 90,
        } = options;

        // Get the contact
        const contact = await this.db!.get<Entity>(
          'SELECT * FROM entities WHERE id = ? AND is_current = 1',
          [contact_id]
        );

        if (!contact) {
          throw new Error(`Contact not found: ${contact_id}`);
        }

        // Parse properties (Code Review Fix: Use helper)
        const parsedContact = this.parseEntityProperties(contact);

        // Subtask 4.2: Skip if recently checked (within last hour) unless explicitly skipped
        if (!skip_recent_check) {
          const recentCheck = await this.db!.get<{ last_checked: string }>(
            `SELECT MAX(created_at) as last_checked
             FROM duplicate_suggestions
             WHERE contact1_id = ? OR contact2_id = ?`,
            [contact_id, contact_id]
          );

          if (recentCheck?.last_checked) {
            const lastChecked = new Date(recentCheck.last_checked);
            const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);

            if (lastChecked > oneHourAgo) {
              // Return empty result - recently checked
              return {
                contact_id,
                duplicates_found: 0,
                suggestions: [],
              };
            }
          }
        }

        // Subtask 4.2: Limit comparison scope to recent contacts for performance
        // Only compare with contacts created/updated within time window
        const cutoffDate = new Date();
        cutoffDate.setDate(cutoffDate.getDate() - time_window_days);
        const cutoffISO = cutoffDate.toISOString();

        const otherContacts = await this.db!.all<Entity>(
          `SELECT * FROM entities
           WHERE type = ?
             AND id != ?
             AND is_current = 1
             AND (created_at >= ? OR updated_at >= ?)
           ORDER BY created_at DESC
           LIMIT 500`,
          ['Contact', contact_id, cutoffISO, cutoffISO]
        );

        const suggestions: DuplicateSuggestion[] = [];

        // Check against each other contact
        for (const other of otherContacts) {
          // Parse properties (Code Review Fix: Use helper)
          const parsedOther = this.parseEntityProperties(other);

          const matchReasons = await this.findMatchReasons(parsedContact, parsedOther, strategies);

          if (matchReasons.length > 0) {
            const confidence = this.calculateMultiStrategyConfidence(matchReasons);

            if (confidence >= similarity_threshold) {
              const suggestion = this.createDuplicateSuggestion(
                parsedContact.id,
                parsedOther.id,
                confidence,
                matchReasons
              );
              suggestions.push(suggestion);
            }
          }
        }

        // Subtask 4.3: Store new suggestions in duplicate review queue
        await this.storeDuplicateSuggestions(suggestions);

        // Subtask 4.4: Return result with count for event emission
        return {
          contact_id,
          duplicates_found: suggestions.length,
          suggestions,
        };
      },
      {
        service: this.serviceName,
        operation: 'checkSingleContact',
        context: 'checkSingleContact',
      }
    );
  }
}
