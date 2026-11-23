// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Detection Service
 *
 * Handles duplicate detection for CSV import with confidence scoring
 * Feature: 001-csv-bulk-import
 *
 * @deprecated Use DeduplicationService instead. Owner: Epic A3.1.
 * Exit condition: all callers migrated.
 */

import { BaseService } from '../../BaseService';
import type { DatabaseService } from '../../../types/services';
import type { AgentReadScope } from '../../../types/kg/agentReadScopeToken';
import type { RepositoryManager } from '../../../repositories/RepositoryManager';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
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
  SingleContactCheckOptions,
  SingleContactCheckResult,
} from '../../../types/duplicate';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { normalizeEmailForMatch } from './duplicateMatchStrategies';
import * as fuzz from 'fuzzball';
import {
  DuplicateScanService,
  type DeepScanDeps,
} from './DuplicateScanService';
import type { UnifiedDedupMatcher } from './deduplication/scoring/UnifiedDedupMatcher';
import type {
  HistoricalDedupSweep,
  HistoricalDedupSweepOptions,
  HistoricalDedupSweepResult,
} from './deduplication/HistoricalDedupSweep';

export class DuplicateDetectionService extends BaseService {
  private readonly searchService: any;
  private readonly scanService: DuplicateScanService;
  /**
   * Story 52.7 Phase B: optional — wired post-construction (mirrors
   * `setDeepScanDeps`) once the composition root has built the matcher,
   * blocking-key service, duplicate-group repo, and `EntityMergeService`
   * the sweep needs. `runHistoricalSweep` is a no-op error when unset.
   */
  private historicalDedupSweep?: HistoricalDedupSweep;
  /**
   * DW-282: tail of the `checkContacts` queue. Targeted checks run one after
   * another so two overlapping checks cannot both queue the same pair across
   * the awaits between the pending-group lookup and the insert.
   */
  private checkContactsTail: Promise<unknown> = Promise.resolve();

  /**
   * Story 52.4 Phase 3: optional `unifiedMatcher` forwarded straight to the
   * underlying `DuplicateScanService` — see that class's constructor doc
   * for the fallback behavior when omitted.
   */
  constructor(
    db: DatabaseService,
    repositoryManager: RepositoryManager,
    searchService: any,
    unifiedMatcher?: UnifiedDedupMatcher
  ) {
    super('DuplicateDetectionService', db, repositoryManager);
    this.searchService = searchService;
    this.scanService = new DuplicateScanService(db, unifiedMatcher);
  }

  /**
   * Service-specific initialization
   */
  protected async initializeService(): Promise<void> {
    await this.scanService.initialize();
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

        const normalized = normalizeEmailForMatch(email);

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

  private addEmailScore(
    csvData: ContactImportData,
    existing: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.email || !existing.properties?.email) return;
    if (
      normalizeEmailForMatch(csvData.email) ===
      normalizeEmailForMatch(existing.properties.email)
    ) {
      scores.push({ score: 100, weight: 1 });
    }
  }

  private addFirstNameScore(
    csvData: ContactImportData,
    existing: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.first_name || !existing.properties?.first_name) return;
    scores.push({
      score: fuzz.ratio(
        csvData.first_name.toLowerCase(),
        existing.properties.first_name.toLowerCase()
      ),
      weight: 1,
    });
  }

  private addLastNameScore(
    csvData: ContactImportData,
    existing: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.last_name || !existing.properties?.last_name) return;
    scores.push({
      score: fuzz.ratio(
        csvData.last_name.toLowerCase(),
        existing.properties.last_name.toLowerCase()
      ),
      weight: 1,
    });
  }

  private addPhoneScore(
    csvData: ContactImportData,
    existing: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.phone || !existing.properties?.phone) return;
    if (
      csvData.phone.replaceAll(/\D/g, '') ===
      existing.properties.phone.replaceAll(/\D/g, '')
    ) {
      scores.push({ score: 100, weight: 1 });
    }
  }

  private addCompanyScore(
    csvData: ContactImportData,
    existing: Entity,
    scores: Array<{ score: number; weight: number }>
  ): void {
    if (!csvData.company || !existing.properties?.company) return;
    scores.push({
      score: fuzz.ratio(
        csvData.company.toLowerCase(),
        existing.properties.company.toLowerCase()
      ),
      weight: 0.5,
    });
  }

  private calculateAverageScore(
    scores: Array<{ score: number; weight: number }>
  ): number {
    if (scores.length === 0) return 0;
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

  private convertToRecord(row: ContactImportData): Record<string, string> {
    const fields = [
      'first_name',
      'last_name',
      'email',
      'phone',
      'company',
      'job_title',
      'notes',
    ] as const;
    const record: Record<string, string> = {};
    for (const field of fields) {
      const value = row[field as keyof ContactImportData] as string | undefined;
      if (value) record[field] = value;
    }
    return record;
  }

  private getRecommendedAction(
    match: DuplicateMatch | null
  ): DuplicateHandlingMode {
    if (!match) return 'create_anyway';
    if (match.confidence >= 90) return 'update';
    if (match.confidence >= 70) return 'skip';
    return 'create_anyway';
  }

  // ============================================================================
  // Full Scan, Suggestions, and Single-Contact Check (delegated to DuplicateScanService)
  // ============================================================================

  async runFullScan(
    options: DuplicateScanOptions = {},
    agent_scope?: AgentReadScope
  ): Promise<ServiceResult<DuplicateScanResult>> {
    return agent_scope
      ? this.scanService.runFullScan(options, agent_scope)
      : this.scanService.runFullScan(options);
  }

  /**
   * Story 5.14: forward deep-scan dependencies to the underlying scan
   * service. Wired by the service-container after Gmail plugin load so the
   * first dedup pass can refresh the full mailbox before scanning.
   */
  setDeepScanDeps(deps: DeepScanDeps): void {
    this.scanService.setDeepScanDeps(deps);
  }

  /**
   * Story 52.7 Phase B: wire the corpus-migration sweep. Called by the
   * composition root once `HistoricalDedupSweep` has been built (it needs
   * `EntityMergeService`, which lives in a separate init phase from this
   * service — see `ElectronAdapter`).
   */
  setHistoricalDedupSweep(sweep: HistoricalDedupSweep): void {
    this.historicalDedupSweep = sweep;
  }

  /**
   * Story 52.7 Phase B: on-demand entry point for the batched, resumable
   * historical dedup sweep. No scheduler/UI trigger exists yet — this is
   * the "a service method reachable is enough" surface; a background
   * job/settings-flag trigger is a follow-up (see `HistoricalDedupSweep`'s
   * class doc for why no completion flag is persisted).
   */
  async runHistoricalSweep(
    options?: HistoricalDedupSweepOptions
  ): Promise<ServiceResult<HistoricalDedupSweepResult>> {
    return safeExecute(
      async () => {
        if (!this.historicalDedupSweep) {
          throw new Error(
            'HistoricalDedupSweep not wired — call setHistoricalDedupSweep() first'
          );
        }
        return this.historicalDedupSweep.run(options);
      },
      {
        service: this.serviceName,
        operation: 'runHistoricalSweep',
        context: 'runHistoricalSweep',
      }
    );
  }

  /**
   * DW-282: the automatic per-contact duplicate check. Runs the historical
   * sweep in targeted mode for `entityIds` — keys recomputed from stored
   * state, the unified matcher run against the whole base, likely pairs
   * written to the review queue (`duplicate_groups`). Review-only by default
   * (`autoMerge: false`): an automatic check never merges, whatever the
   * score. Calls are serialized: each runs after the previous one settled.
   */
  async checkContacts(
    entityIds: readonly string[],
    options: { autoMerge?: boolean; signal?: AbortSignal } = {}
  ): Promise<ServiceResult<HistoricalDedupSweepResult>> {
    const run = this.checkContactsTail.then(() =>
      this.runCheckContacts(entityIds, options)
    );
    // safeExecute never rejects, but keep the chain alive regardless.
    this.checkContactsTail = run.catch(() => undefined);
    return run;
  }

  private async runCheckContacts(
    entityIds: readonly string[],
    options: { autoMerge?: boolean; signal?: AbortSignal }
  ): Promise<ServiceResult<HistoricalDedupSweepResult>> {
    return safeExecute(
      async () => {
        if (!this.historicalDedupSweep) {
          throw new Error(
            'HistoricalDedupSweep not wired — call setHistoricalDedupSweep() first'
          );
        }
        return this.historicalDedupSweep.run({
          entityIds,
          autoMerge: options.autoMerge ?? false,
          signal: options.signal,
        });
      },
      {
        service: this.serviceName,
        operation: 'checkContacts',
        context: 'checkContacts',
      }
    );
  }

  async getDuplicateSuggestions(
    status?: 'pending' | 'confirmed' | 'dismissed'
  ): Promise<ServiceResult<DuplicateSuggestion[]>> {
    return this.scanService.getDuplicateSuggestions(status);
  }

  async checkSingleContact(
    options: SingleContactCheckOptions
  ): Promise<ServiceResult<SingleContactCheckResult>> {
    return this.scanService.checkSingleContact(options);
  }
}
