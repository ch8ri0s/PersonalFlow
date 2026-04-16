// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * GmailScanSkipCache - Story 5.6: Duplicate Detection Cache
 *
 * Builds a pre-scan cache of emails to skip during Gmail contact discovery.
 * Checks against: existing KG contacts, pending suggestions, dismissed blocklist.
 */
import { logger } from '../../../utils/logger';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';

/** Skip reason for duplicate detection logging */
export type SkipReason = 'kg_contact' | 'pending_suggestion' | 'blocklist';

/** Upper bound for pending-suggestion pre-load — effectively "load all". */
const SKIP_CACHE_MAX_SUGGESTIONS = 1_000_000;

export class GmailScanSkipCache {
  private cache: Map<string, SkipReason> = new Map();

  /** Build the cache from all data sources */
  async build(
    entityService: EntityService,
    suggestionRepository: AISuggestionRepository | null,
    dbService: IDatabaseAccess | null
  ): Promise<void> {
    this.cache.clear();

    await this.loadKgEmails(entityService, dbService);
    await this.loadPendingSuggestions(suggestionRepository);
    this.loadBlocklist(dbService);

    logger.info('Skip emails cache built', { total: this.cache.size });
  }

  /** Check if email should be skipped, returns reason or null */
  getSkipReason(email: string): SkipReason | null {
    return this.cache.get(email.toLowerCase()) ?? null;
  }

  get size(): number {
    return this.cache.size;
  }

  clear(): void {
    this.cache.clear();
  }

  /**
   * Load emails that are already linked to a Contact via has_email relation.
   * Only these should be skipped — orphaned Email entities (not linked to
   * any Contact) should still be eligible for suggestion creation.
   */
  private async loadKgEmails(
    entityService: EntityService,
    dbService: IDatabaseAccess | null
  ): Promise<void> {
    // Prefer direct SQL to avoid N+1 queries
    if (dbService && this.loadKgEmailsViaSql(dbService)) return;

    // Fallback: use entityService (less efficient but functional)
    await this.loadKgEmailsViaEntityService(entityService);
  }

  /** Load contact-linked emails using a direct SQL query. Returns true on success. */
  private loadKgEmailsViaSql(dbService: IDatabaseAccess): boolean {
    try {
      const rows = dbService
        .prepare(
          `
        SELECT DISTINCT json_extract(e.properties, '$.address') AS address
        FROM entities e
        JOIN relations r ON e.id = r.to_entity_id
        JOIN entities c ON r.from_entity_id = c.id
        WHERE e.type = 'Email'
          AND r.relation_type = 'has_email'
          AND r.is_current = 1
          AND c.type = 'Contact'
          AND c.is_current = 1
          AND e.is_current = 1
      `
        )
        .all() as Array<{ address: string | null }>;
      for (const row of rows) {
        if (row.address && typeof row.address === 'string') {
          this.cache.set(row.address.toLowerCase(), 'kg_contact');
        }
      }
      logger.info('GmailScanSkipCache: loaded KG emails via SQL', {
        count: rows.length,
      });
      return true;
    } catch (error) {
      logger.debug(
        'Direct SQL KG email load failed, falling back to entity query:',
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
      return false;
    }
  }

  /**
   * Fallback: load KG-linked emails via entityService when direct SQL is unavailable.
   * Queries all Email entities — a conservative approach that may suppress suggestions
   * for orphaned emails, but avoids surfacing contacts that already exist in the KG.
   */
  private async loadKgEmailsViaEntityService(
    entityService: EntityService
  ): Promise<void> {
    try {
      const result = await entityService.queryEntities({ type: 'Email' });
      if (result.success && result.data?.entities) {
        for (const entity of result.data.entities) {
          const address = entity.properties?.address;
          if (address && typeof address === 'string') {
            this.cache.set(address.toLowerCase(), 'kg_contact');
          }
        }
      }
    } catch (error) {
      logger.warn(
        'GmailScanSkipCache: entityService fallback failed, skipping KG email dedup.',
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  /** Load pending gmail suggestions */
  private async loadPendingSuggestions(
    repo: AISuggestionRepository | null
  ): Promise<void> {
    if (!repo) return;
    try {
      const pending = await repo.findWithOptions({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: 'gmail_scan',
        limit: SKIP_CACHE_MAX_SUGGESTIONS,
      });
      for (const suggestion of pending) {
        const email = (suggestion.payload as any)?.email;
        if (email && typeof email === 'string') {
          this.cache.set(email.toLowerCase(), 'pending_suggestion');
        }
      }
      logger.info('GmailScanSkipCache: loaded pending suggestions', {
        count: pending.length,
      });
    } catch (error) {
      logger.debug('Could not load pending suggestions for duplicate check:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Load dismissed email blocklist */
  private loadBlocklist(dbService: IDatabaseAccess | null): void {
    if (!dbService) return;
    try {
      const rows = dbService
        .prepare('SELECT email FROM dismissed_email_blocklist')
        .all() as Array<{ email: string }>;
      for (const row of rows) {
        this.cache.set(row.email.toLowerCase(), 'blocklist');
      }
      logger.info('GmailScanSkipCache: loaded blocklist', {
        count: rows.length,
      });
    } catch (error) {
      logger.debug('Could not load blocklist for duplicate check:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
