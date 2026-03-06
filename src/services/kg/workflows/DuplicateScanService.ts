// SPDX-License-Identifier: EUPL-1.2
/**
 * Duplicate Scan Service
 *
 * Handles full-scan duplicate detection and single-contact duplicate checking.
 * Extracted from DuplicateDetectionService to respect max-lines constraint.
 */

import { BaseService } from '../../BaseService';
import type { DatabaseService, ServiceResult } from '../../../types/services';
import type { Entity } from '../../../types/kg';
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

// Database row interface for type safety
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

export class DuplicateScanService extends BaseService {
  constructor(db: DatabaseService) {
    super('DuplicateScanService', db);
  }

  protected async initializeService(): Promise<void> {
    // No additional initialization needed
  }

  /**
   * Run full scan for duplicate detection across all contacts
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
          timeout_ms = 30000,
          similarity_threshold = 0.7,
          strategies = ['email_exact', 'name_fuzzy', 'embedding_similar'],
        } = options;

        const contacts = await this.getAllContacts(entity_types);
        const blocks = this.createBlocks(contacts);
        const suggestions = await this.processBlocks(
          blocks,
          strategies,
          similarity_threshold,
          startTime,
          timeout_ms
        );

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
   * Process all blocks and collect duplicate suggestions
   */
  private async processBlocks(
    blocks: Map<string, Entity[]>,
    strategies: MatchReasonType[],
    similarityThreshold: number,
    startTime: number,
    timeoutMs: number
  ): Promise<DuplicateSuggestion[]> {
    const suggestions: DuplicateSuggestion[] = [];
    const processedPairs = new Set<string>();

    for (const [, blockContacts] of blocks.entries()) {
      if (Date.now() - startTime > timeoutMs) {
        logger.warn('Full scan timeout reached, stopping early');
        break;
      }

      await this.processBlockPairs(
        blockContacts,
        strategies,
        similarityThreshold,
        processedPairs,
        suggestions
      );
    }

    return suggestions;
  }

  /**
   * Process all pairs within a single block
   */
  private async processBlockPairs(
    blockContacts: Entity[],
    strategies: MatchReasonType[],
    similarityThreshold: number,
    processedPairs: Set<string>,
    suggestions: DuplicateSuggestion[]
  ): Promise<void> {
    for (let i = 0; i < blockContacts.length; i++) {
      for (let j = i + 1; j < blockContacts.length; j++) {
        const contact1 = blockContacts[i];
        const contact2 = blockContacts[j];

        const pairKey = this.createPairKey(contact1.id, contact2.id);
        if (processedPairs.has(pairKey)) continue;
        processedPairs.add(pairKey);

        const matchReasons = await this.findMatchReasons(
          contact1,
          contact2,
          strategies
        );

        if (matchReasons.length > 0) {
          const confidence =
            this.calculateMultiStrategyConfidence(matchReasons);

          if (confidence >= similarityThreshold) {
            suggestions.push(
              this.createDuplicateSuggestion(
                contact1.id,
                contact2.id,
                confidence,
                matchReasons
              )
            );
          }
        }
      }
    }
  }

  /**
   * Get all contacts from database
   */
  private async getAllContacts(entityTypes: string[]): Promise<Entity[]> {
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

    const contacts = await (this.db as any).all(query, sanitizedTypes);
    return contacts.map((contact: Entity) =>
      this.parseEntityProperties(contact)
    );
  }

  /**
   * Parse entity properties from JSON string if needed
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
   * Create blocks for performance optimization
   */
  private createBlocks(contacts: Entity[]): Map<string, Entity[]> {
    const blocks = new Map<string, Entity[]>();

    for (const contact of contacts) {
      const email = contact.properties?.email;
      if (email) {
        const domain = this.extractDomain(email);
        if (domain) {
          this.addToBlock(blocks, `email:${domain}`, contact);
        }
      }

      const lastName = contact.properties?.last_name;
      if (lastName && lastName.length >= 3) {
        const nameKey = lastName.substring(0, 3).toLowerCase();
        this.addToBlock(blocks, `name:${nameKey}`, contact);
      }

      if (!email && !lastName) {
        this.addToBlock(blocks, 'default', contact);
      }
    }

    return blocks;
  }

  private extractDomain(email: string): string | null {
    const match = email.match(/@(.+)$/);
    return match ? match[1].toLowerCase() : null;
  }

  private addToBlock(
    blocks: Map<string, Entity[]>,
    key: string,
    contact: Entity
  ): void {
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key)!.push(contact);
  }

  private createPairKey(id1: string, id2: string): string {
    return id1 < id2 ? `${id1}:${id2}` : `${id2}:${id1}`;
  }

  /**
   * Find match reasons using multiple strategies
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
          break;
      }
    }

    return reasons;
  }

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

  private checkNameFuzzyMatch(
    contact1: Entity,
    contact2: Entity,
    reasons: MatchReason[]
  ): void {
    const firstName1 = contact1.properties?.first_name;
    const lastName1 = contact1.properties?.last_name;
    const firstName2 = contact2.properties?.first_name;
    const lastName2 = contact2.properties?.last_name;

    if (firstName1 && firstName2) {
      const similarity =
        fuzz.ratio(firstName1.toLowerCase(), firstName2.toLowerCase()) / 100;

      if (similarity >= 0.8) {
        reasons.push({
          type: 'name_fuzzy',
          field: 'first_name',
          similarity,
          details: `First names similar: ${firstName1} ≈ ${firstName2}`,
        });
      }
    }

    if (lastName1 && lastName2) {
      const similarity =
        fuzz.ratio(lastName1.toLowerCase(), lastName2.toLowerCase()) / 100;

      if (similarity >= 0.8) {
        reasons.push({
          type: 'name_fuzzy',
          field: 'last_name',
          similarity,
          details: `Last names similar: ${lastName1} ≈ ${lastName2}`,
        });
      }
    }
  }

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
   * Calculate confidence score from multiple match reasons
   */
  private calculateMultiStrategyConfidence(reasons: MatchReason[]): number {
    if (reasons.length === 0) return 0;

    const weights: Record<MatchReasonType, number> = {
      email_exact: 1.0,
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

  private createDuplicateSuggestion(
    contact1Id: string,
    contact2Id: string,
    confidence: number,
    matchReasons: MatchReason[]
  ): DuplicateSuggestion {
    const [id1, id2] =
      contact1Id < contact2Id
        ? [contact1Id, contact2Id]
        : [contact2Id, contact1Id];

    return {
      id: uuidv4(),
      contact1_id: id1,
      contact2_id: id2,
      confidence: Math.round(confidence * 100) / 100,
      match_reasons: matchReasons,
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Store duplicate suggestions in database
   */
  private async storeDuplicateSuggestions(
    suggestions: DuplicateSuggestion[]
  ): Promise<void> {
    if (suggestions.length === 0) return;

    const stmt = `
      INSERT INTO duplicate_suggestions
        (id, contact1_id, contact2_id, confidence, match_reasons, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(contact1_id, contact2_id) DO UPDATE SET
        confidence = excluded.confidence,
        match_reasons = excluded.match_reasons,
        updated_at = excluded.updated_at
    `;

    for (const suggestion of suggestions) {
      await (this.db as any).run(stmt, [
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

        const rows = await (this.db as any).all(query, params);

        return rows.map((row: DuplicateSuggestionRow) => ({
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
   * Check single contact for duplicates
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

        const contact = await (this.db as any).get(
          'SELECT * FROM entities WHERE id = ? AND is_current = 1',
          [contact_id]
        );

        if (!contact) {
          throw new Error(`Contact not found: ${contact_id}`);
        }

        const parsedContact = this.parseEntityProperties(contact);

        if (!skip_recent_check) {
          const wasRecentlyChecked = await this.wasRecentlyChecked(contact_id);
          if (wasRecentlyChecked) {
            return { contact_id, duplicates_found: 0, suggestions: [] };
          }
        }

        const otherContacts = await this.getRecentContacts(
          contact_id,
          time_window_days
        );
        const suggestions = await this.compareAgainstContacts(
          parsedContact,
          otherContacts,
          strategies,
          similarity_threshold
        );

        await this.storeDuplicateSuggestions(suggestions);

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

  private async wasRecentlyChecked(contactId: string): Promise<boolean> {
    const recentCheck = await (this.db as any).get(
      `SELECT MAX(created_at) as last_checked
       FROM duplicate_suggestions
       WHERE contact1_id = ? OR contact2_id = ?`,
      [contactId, contactId]
    );

    if (!recentCheck?.last_checked) return false;

    const lastChecked = new Date(recentCheck.last_checked);
    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    return lastChecked > oneHourAgo;
  }

  private async getRecentContacts(
    excludeId: string,
    timeWindowDays: number
  ): Promise<Entity[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - timeWindowDays);
    const cutoffISO = cutoffDate.toISOString();

    return (this.db as any).all(
      `SELECT * FROM entities
       WHERE type = ?
         AND id != ?
         AND is_current = 1
         AND (created_at >= ? OR updated_at >= ?)
       ORDER BY created_at DESC
       LIMIT 500`,
      ['Contact', excludeId, cutoffISO, cutoffISO]
    );
  }

  private async compareAgainstContacts(
    parsedContact: Entity,
    otherContacts: Entity[],
    strategies: MatchReasonType[],
    similarityThreshold: number
  ): Promise<DuplicateSuggestion[]> {
    const suggestions: DuplicateSuggestion[] = [];

    for (const other of otherContacts) {
      const parsedOther = this.parseEntityProperties(other);
      const matchReasons = await this.findMatchReasons(
        parsedContact,
        parsedOther,
        strategies
      );

      if (matchReasons.length > 0) {
        const confidence = this.calculateMultiStrategyConfidence(matchReasons);

        if (confidence >= similarityThreshold) {
          suggestions.push(
            this.createDuplicateSuggestion(
              parsedContact.id,
              parsedOther.id,
              confidence,
              matchReasons
            )
          );
        }
      }
    }

    return suggestions;
  }
}
