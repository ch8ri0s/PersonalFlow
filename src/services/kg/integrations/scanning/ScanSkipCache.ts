// SPDX-License-Identifier: EUPL-1.2
/**
 * ScanSkipCache - Generalized duplicate detection cache for all data sources
 * Story 5.9 Task 3: Generalized from GmailScanSkipCache
 *
 * Loads pending suggestions from ALL source contexts for cross-source dedup.
 */
import { logger } from '../../../../utils/logger';
import type { IDatabaseAccess } from '../../../../types/IDatabaseAccess';
import type { EntityService } from '../../EntityService.types';
import type { AISuggestionRepository } from '../../../../repositories/AISuggestionRepository';

/** Skip reason for duplicate detection logging */
export type SkipReason = 'kg_contact' | 'pending_suggestion' | 'blocklist';

/** Dependencies needed by ScanSkipCache to build the cache. */
export interface ScanSkipCacheDeps {
  entityService: EntityService;
  suggestionRepository: AISuggestionRepository | null;
  dbService: IDatabaseAccess | null;
}

export class ScanSkipCache {
  private cache: Map<string, SkipReason> = new Map();
  private entityService: EntityService;
  private suggestionRepository: AISuggestionRepository | null;
  private dbService: IDatabaseAccess | null;

  constructor(deps: ScanSkipCacheDeps) {
    this.entityService = deps.entityService;
    this.suggestionRepository = deps.suggestionRepository;
    this.dbService = deps.dbService;
  }

  /** Build the cache from all data sources (no args — deps injected via constructor). */
  async build(): Promise<void> {
    this.cache.clear();

    await this.loadKgEmails(this.entityService, this.dbService);
    await this.loadPendingSuggestions(this.suggestionRepository);
    this.loadBlocklist(this.dbService);

    logger.info('ScanSkipCache built', { total: this.cache.size });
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
   */
  private async loadKgEmails(
    entityService: EntityService,
    dbService: IDatabaseAccess | null
  ): Promise<void> {
    if (dbService && this.loadKgEmailsViaSql(dbService)) return;
    await this.loadKgEmailsViaEntityService(entityService);
  }

  private loadKgEmailsViaSql(dbService: IDatabaseAccess): boolean {
    try {
      const rows = dbService
        .prepare(
          `
        SELECT DISTINCT json_extract(e.properties, '$.address') AS address
        FROM entities e
        JOIN relations r ON e.id = r.to_entity_id
        JOIN entities c ON r.from_entity_id = c.id
        WHERE e.entity_type = 'Email'
          AND r.relation_type = 'has_email'
          AND r.is_current = 1
          AND c.entity_type = 'Contact'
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
      return true;
    } catch (error) {
      logger.debug('Direct SQL KG email load failed, falling back:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  private async loadKgEmailsViaEntityService(
    _entityService: EntityService
  ): Promise<void> {
    logger.warn(
      'ScanSkipCache: direct SQL unavailable, skipping KG email dedup. ' +
        'Some existing contacts may appear as new suggestions.'
    );
  }

  /**
   * Load pending suggestions from ALL source contexts (cross-source dedup).
   * Unlike the Gmail-specific cache, this does NOT filter by sourceContext.
   */
  private async loadPendingSuggestions(
    repo: AISuggestionRepository | null
  ): Promise<void> {
    if (!repo) return;
    try {
      const pending = await repo.findWithOptions({
        status: 'pending',
        suggestionType: 'contact',
        // No sourceContext filter — loads ALL pending contact suggestions
        limit: 100000,
      });
      for (const suggestion of pending) {
        const email = (suggestion.payload as any)?.email;
        if (email && typeof email === 'string') {
          this.cache.set(email.toLowerCase(), 'pending_suggestion');
        }
      }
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
    } catch (error) {
      logger.debug('Could not load blocklist for duplicate check:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
