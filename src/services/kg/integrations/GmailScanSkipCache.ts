/**
 * GmailScanSkipCache - Story 5.6: Duplicate Detection Cache
 *
 * Builds a pre-scan cache of emails to skip during Gmail contact discovery.
 * Checks against: existing KG contacts, pending suggestions, dismissed blocklist.
 */
import { logger } from '../../../utils/logger';
import type { DatabaseService } from '../../../types/services';
import type { EntityService } from '../EntityService.types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';

/** Skip reason for duplicate detection logging */
export type SkipReason = 'kg_contact' | 'pending_suggestion' | 'blocklist';

export class GmailScanSkipCache {
  private cache: Map<string, SkipReason> = new Map();

  /** Build the cache from all data sources */
  async build(
    entityService: EntityService,
    suggestionRepository: AISuggestionRepository | null,
    dbService: DatabaseService | null,
  ): Promise<void> {
    this.cache.clear();

    await this.loadKgEmails(entityService);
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

  /** Load existing KG contact emails */
  private async loadKgEmails(entityService: EntityService): Promise<void> {
    try {
      const result = await entityService.queryEntities({ type: 'Email' });
      if (!result.success || !result.data) return;
      for (const entity of result.data.entities) {
        const addr = entity.properties?.address;
        if (addr && typeof addr === 'string') {
          this.cache.set(addr.toLowerCase(), 'kg_contact');
        }
      }
    } catch (error) {
      logger.debug('Could not load KG emails for duplicate check:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Load pending gmail suggestions */
  private async loadPendingSuggestions(
    repo: AISuggestionRepository | null,
  ): Promise<void> {
    if (!repo) return;
    try {
      const pending = await repo.findWithOptions({
        status: 'pending',
        suggestionType: 'contact',
        sourceContext: 'gmail_scan',
        limit: 10000,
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
  private loadBlocklist(dbService: DatabaseService | null): void {
    if (!dbService) return;
    try {
      const db = (dbService as any).db;
      if (!db) return;
      const rows = db.prepare(
        'SELECT email FROM dismissed_email_blocklist',
      ).all() as Array<{ email: string }>;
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
