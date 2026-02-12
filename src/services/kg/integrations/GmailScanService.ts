/**
 * GmailScanService - Story 5.2: Discover Contacts from Gmail
 * Enhanced with company extraction (Story 5.3)
 * Enhanced with duplicate detection, rate limit UI status, and scan state (Story 5.6)
 * Privacy-first: NEVER accesses email body content.
 */
import { logger, logError } from '../../../utils/logger';
import type { ServiceResult, DatabaseService } from '../../../types/services';
import type { GmailService } from './GmailService';
import type { EntityService } from '../EntityService.types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type {
  ScanProgress, ScanStatus, ScanOptions, DiscoveredContact, GmailMessageMetadata,
} from './GmailScanService.types';
import { GMAIL_SCAN_CONFIG, RATE_LIMIT_CONFIG } from './GmailScanService.types';
import { parseEmailHeader, isHumanEmail, normalizeEmail } from './emailParser';
import { fetchMessageList, fetchBatchMetadata, isRateLimitError } from './gmailApiClient';
import { CompanyExtractionService } from './CompanyExtractionService';

export type ScanProgressCallback = (progress: ScanProgress) => void;

/** Skip reason for duplicate detection logging (Story 5.6) */
export type SkipReason = 'kg_contact' | 'pending_suggestion' | 'blocklist';

export class GmailScanService {
  private gmailService: GmailService;
  private entityService: EntityService;
  private companyExtractionService: CompanyExtractionService;
  private scanProgress: ScanProgress | null = null;
  private cancelled: boolean = false;
  private discoveredContacts: Map<string, DiscoveredContact> = new Map();
  private progressCallback: ScanProgressCallback | null = null;
  private userEmail: string | null = null;
  /** Story 5.6: Optional dependencies for duplicate detection */
  private suggestionRepository: AISuggestionRepository | null = null;
  private dbService: DatabaseService | null = null;
  /** Story 5.6: Cache of emails to skip (KG contacts, pending suggestions, blocklist) */
  private skipEmailsCache: Map<string, SkipReason> = new Map();

  constructor(gmailService: GmailService, entityService: EntityService) {
    this.gmailService = gmailService;
    this.entityService = entityService;
    this.companyExtractionService = new CompanyExtractionService();
  }

  /** Story 5.6: Set optional dependencies for duplicate detection */
  setDuplicateDetectionDeps(opts: {
    suggestionRepository?: AISuggestionRepository;
    dbService?: DatabaseService;
  }): void {
    if (opts.suggestionRepository) this.suggestionRepository = opts.suggestionRepository;
    if (opts.dbService) this.dbService = opts.dbService;
  }

  /** Start a Gmail contact discovery scan (metadata headers only). */
  async startScan(options?: ScanOptions): Promise<ServiceResult<void>> {
    try {
      if (this.scanProgress?.status === 'scanning') {
        return { success: false, error: 'A scan is already in progress' };
      }

      this.cancelled = false;
      this.discoveredContacts.clear();

      // Get Gmail integration
      const integrationResult = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });

      if (
        !integrationResult.success ||
        !integrationResult.data ||
        integrationResult.data.entities.length === 0
      ) {
        return {
          success: false,
          error: 'Gmail is not connected. Please connect Gmail first.',
        };
      }

      const integration = integrationResult.data.entities[0];
      const integrationId = integration.id;
      this.userEmail = integration.properties?.user_email?.toLowerCase() || null;

      // Initialize progress
      this.scanProgress = {
        status: 'scanning',
        total_emails: 0,
        scanned_emails: 0,
        discovered_contacts: 0,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
      };
      this.emitProgress();

      // Start scanning in the background
      this.executeScan(integrationId, options).catch((error) => {
        logger.error('Gmail scan failed:', error);
        if (this.scanProgress) {
          this.scanProgress.status = 'error';
          this.scanProgress.error_message =
            error instanceof Error ? error.message : 'Scan failed';
          this.emitProgress();
        }
      });

      return { success: true };
    } catch (error) {
      logError('Failed to start Gmail scan:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to start scan',
      };
    }
  }

  /** Cancel an in-progress scan */
  async cancelScan(): Promise<ServiceResult<void>> {
    if (!this.scanProgress || this.scanProgress.status !== 'scanning') {
      return { success: false, error: 'No scan is currently in progress' };
    }

    this.cancelled = true;
    this.scanProgress.status = 'cancelled';
    this.emitProgress();
    logger.info('Gmail scan cancelled by user');

    return { success: true };
  }

  /** Get current scan progress */
  getProgress(): ServiceResult<ScanProgress> {
    if (!this.scanProgress) {
      return {
        success: true,
        data: {
          status: 'idle' as ScanStatus,
          total_emails: 0,
          scanned_emails: 0,
          discovered_contacts: 0,
          duplicates_skipped: 0,
          started_at: '',
        },
      };
    }

    return { success: true, data: { ...this.scanProgress } };
  }

  /** Get all discovered contacts from the last scan */
  getDiscoveredContacts(): ServiceResult<DiscoveredContact[]> {
    const contacts = Array.from(this.discoveredContacts.values());
    contacts.sort((a, b) => b.occurrence_count - a.occurrence_count);
    return { success: true, data: contacts };
  }

  /** Get a summary of discovered companies grouped by domain (Story 5.3) */
  getCompanySummary(): ServiceResult<Array<{
    domain: string;
    company_name: string;
    confidence: number;
    contact_count: number;
  }>> {
    const companyMap = new Map<string, {
      domain: string;
      company_name: string;
      confidence: number;
      contact_count: number;
    }>();

    for (const contact of this.discoveredContacts.values()) {
      if (!contact.company) continue;
      const existing = companyMap.get(contact.company.domain);
      if (existing) {
        existing.contact_count++;
      } else {
        companyMap.set(contact.company.domain, {
          domain: contact.company.domain,
          company_name: contact.company.company_name,
          confidence: contact.company.confidence,
          contact_count: 1,
        });
      }
    }

    const companies = Array.from(companyMap.values());
    companies.sort((a, b) => b.contact_count - a.contact_count);
    return { success: true, data: companies };
  }

  /** Set a callback for progress updates */
  onProgress(callback: ScanProgressCallback): void {
    this.progressCallback = callback;
  }

  /** Get the last scan timestamp from settings (for incremental scanning) */
  async getLastScanTimestamp(): Promise<string | null> {
    try {
      const result = await this.entityService.queryEntities({
        type: 'Setting',
        properties: { key: 'gmail_last_scan_at' },
      });

      if (result.success && result.data && result.data.entities.length > 0) {
        return result.data.entities[0].properties?.value || null;
      }
      return null;
    } catch {
      return null;
    }
  }

  // ---- Private methods ----

  private emitProgress(): void {
    if (this.progressCallback && this.scanProgress) {
      this.progressCallback({ ...this.scanProgress });
    }
  }

  /** Execute the actual scan process (orchestrator) */
  private async executeScan(
    integrationId: string,
    options?: ScanOptions
  ): Promise<void> {
    const afterTimestamp = options?.incremental
      ? await this.getLastScanTimestamp()
      : null;

    try {
      // Story 5.6 Task 2: Build skip cache for duplicate detection
      await this.buildSkipEmailsCache();

      await this.initializeScanProgress(integrationId, afterTimestamp);
      await this.processAllMessages(integrationId, options, afterTimestamp);
      await this.finalizeScan();
    } catch (error) {
      this.handleScanError(error);
      throw error;
    }
  }

  /**
   * Story 5.6 Task 2: Build a set of emails to skip during suggestion creation.
   * Checks: existing KG contacts, pending suggestions, dismissed blocklist.
   */
  private async buildSkipEmailsCache(): Promise<void> {
    this.skipEmailsCache.clear();

    // 2.1: Check existing KG contacts with email entities
    try {
      const emailEntities = await this.entityService.queryEntities({
        type: 'Email',
      });
      if (emailEntities.success && emailEntities.data) {
        for (const entity of emailEntities.data.entities) {
          const addr = entity.properties?.address;
          if (addr && typeof addr === 'string') {
            this.skipEmailsCache.set(addr.toLowerCase(), 'kg_contact');
          }
        }
      }
    } catch (error) {
      logger.debug('Could not load KG email entities for duplicate check:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // 2.2: Check pending suggestions
    if (this.suggestionRepository) {
      try {
        const pending = await this.suggestionRepository.findWithOptions({
          status: 'pending',
          suggestionType: 'contact',
          sourceContext: 'gmail_scan',
          limit: 10000,
        });
        for (const suggestion of pending) {
          const email = (suggestion.payload as any)?.email;
          if (email && typeof email === 'string') {
            this.skipEmailsCache.set(email.toLowerCase(), 'pending_suggestion');
          }
        }
      } catch (error) {
        logger.debug('Could not load pending suggestions for duplicate check:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 2.3: Check dismissed email blocklist
    if (this.dbService) {
      try {
        const db = (this.dbService as any).db;
        if (db) {
          const rows = db.prepare(
            'SELECT email FROM dismissed_email_blocklist'
          ).all() as Array<{ email: string }>;
          for (const row of rows) {
            this.skipEmailsCache.set(row.email.toLowerCase(), 'blocklist');
          }
        }
      } catch (error) {
        logger.debug('Could not load blocklist for duplicate check:', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info('Skip emails cache built for duplicate detection', {
      total: this.skipEmailsCache.size,
      kg_contacts: Array.from(this.skipEmailsCache.values()).filter(r => r === 'kg_contact').length,
      pending_suggestions: Array.from(this.skipEmailsCache.values()).filter(r => r === 'pending_suggestion').length,
      blocklist: Array.from(this.skipEmailsCache.values()).filter(r => r === 'blocklist').length,
    });
  }

  /** Story 5.6 Task 2.5: Check if email should be skipped */
  getSkipReason(email: string): SkipReason | null {
    return this.skipEmailsCache.get(email.toLowerCase()) || null;
  }

  private async requireAccessToken(integrationId: string): Promise<string> {
    const tokenResult = await (this.gmailService as any).getValidAccessToken(integrationId);
    if (!tokenResult.success || !tokenResult.data) {
      throw new Error('Failed to get access token for Gmail API');
    }
    return tokenResult.data;
  }

  private async initializeScanProgress(
    integrationId: string,
    afterTimestamp: string | null
  ): Promise<void> {
    const accessToken = await this.requireAccessToken(integrationId);
    const countResult = await fetchMessageList(accessToken, {
      maxResults: 1,
      afterTimestamp,
    });

    if (countResult.resultSizeEstimate !== undefined && this.scanProgress) {
      this.scanProgress.total_emails = countResult.resultSizeEstimate;
      this.emitProgress();
    }
  }

  private async processAllMessages(
    integrationId: string,
    options: ScanOptions | undefined,
    afterTimestamp: string | null
  ): Promise<void> {
    let pageToken: string | undefined;
    let totalProcessed = 0;
    let retryCount = 0;

    do {
      if (this.cancelled) break;

      try {
        const processed = await this.processMessageBatch(
          integrationId,
          pageToken,
          afterTimestamp,
          totalProcessed
        );

        totalProcessed += processed.count;
        pageToken = processed.nextPageToken;
        retryCount = 0;

        if (options?.max_emails && totalProcessed >= options.max_emails) {
          break;
        }
      } catch (error) {
        const shouldRetry = await this.handleBatchError(error, retryCount);
        if (!shouldRetry) throw error;
        retryCount++;
      }
    } while (pageToken && !this.cancelled);
  }

  private async processMessageBatch(
    integrationId: string,
    pageToken: string | undefined,
    afterTimestamp: string | null,
    totalProcessed: number
  ): Promise<{ count: number; nextPageToken?: string }> {
    const accessToken = await this.requireAccessToken(integrationId);

    const listResult = await fetchMessageList(accessToken, {
      pageToken,
      maxResults: GMAIL_SCAN_CONFIG.max_results,
      afterTimestamp,
    });

    if (!listResult.messages || listResult.messages.length === 0) {
      return { count: 0 };
    }

    const batchMetadata = await fetchBatchMetadata(
      accessToken,
      listResult.messages.map((m) => m.id),
      () => this.cancelled
    );

    for (const metadata of batchMetadata) {
      if (this.cancelled) break;
      this.extractContactsFromMessage(metadata);
    }

    this.updateProgressMetrics(totalProcessed + listResult.messages.length);

    return {
      count: listResult.messages.length,
      nextPageToken: listResult.nextPageToken,
    };
  }

  private updateProgressMetrics(totalProcessed: number): void {
    if (!this.scanProgress) return;

    this.scanProgress.scanned_emails = totalProcessed;
    this.scanProgress.discovered_contacts = this.discoveredContacts.size;

    // Count unique companies (Story 5.3)
    const uniqueDomains = new Set<string>();
    for (const contact of this.discoveredContacts.values()) {
      if (contact.company?.domain) {
        uniqueDomains.add(contact.company.domain);
      }
    }
    this.scanProgress.discovered_companies = uniqueDomains.size;

    const elapsedMs =
      Date.now() - new Date(this.scanProgress.started_at).getTime();
    const elapsedMinutes = elapsedMs / 60000;

    if (elapsedMinutes > 0) {
      this.scanProgress.scan_rate_per_minute = Math.round(
        totalProcessed / elapsedMinutes
      );

      const remaining = this.scanProgress.total_emails - totalProcessed;
      if (remaining > 0 && this.scanProgress.scan_rate_per_minute > 0) {
        this.scanProgress.estimated_remaining_seconds = Math.round(
          (remaining / this.scanProgress.scan_rate_per_minute) * 60
        );
      }
    }

    this.emitProgress();
  }

  private async handleBatchError(
    error: unknown,
    retryCount: number
  ): Promise<boolean> {
    // Story 5.6 Task 3: Detect 401 auth errors and attempt token refresh
    if (this.isAuthError(error)) {
      logger.warn('Gmail API auth error (401), token may have expired');
      if (this.scanProgress) {
        this.scanProgress.error_message = 'Authentication expired. Please re-connect Gmail.';
        this.scanProgress.status = 'error';
        this.emitProgress();
      }
      return false; // Don't retry auth errors - surface to UI
    }

    if (!isRateLimitError(error)) {
      return false;
    }

    if (retryCount >= RATE_LIMIT_CONFIG.max_retries) {
      throw new Error('Gmail API rate limit exceeded after maximum retries');
    }

    const backoffMs = Math.min(
      RATE_LIMIT_CONFIG.initial_backoff_ms *
        Math.pow(RATE_LIMIT_CONFIG.backoff_multiplier, retryCount),
      RATE_LIMIT_CONFIG.max_backoff_ms
    );

    // Story 5.6 Task 4.4: Show rate limit status in progress
    if (this.scanProgress) {
      this.scanProgress.rate_limited = true;
      this.scanProgress.rate_limit_retry_in_seconds = Math.ceil(backoffMs / 1000);
      this.emitProgress();
    }

    logger.warn(
      `Gmail API rate limited, retrying in ${backoffMs}ms (attempt ${retryCount + 1}/${RATE_LIMIT_CONFIG.max_retries})`
    );
    await new Promise((resolve) => setTimeout(resolve, backoffMs));

    // Clear rate limit status after backoff
    if (this.scanProgress) {
      this.scanProgress.rate_limited = false;
      this.scanProgress.rate_limit_retry_in_seconds = undefined;
      this.emitProgress();
    }

    return true;
  }

  /** Story 5.6 Task 3: Check if error is a 401 Unauthorized */
  private isAuthError(error: unknown): boolean {
    return (
      error instanceof Error &&
      ((error as any).status === 401 ||
        error.message.includes('401') ||
        error.message.includes('Unauthorized'))
    );
  }

  private async finalizeScan(): Promise<void> {
    if (this.scanProgress) {
      this.scanProgress.status = this.cancelled ? 'cancelled' : 'completed';
      this.scanProgress.discovered_contacts = this.discoveredContacts.size;
      this.emitProgress();
    }

    if (!this.cancelled) {
      await this.storeLastScanTimestamp();
    }

    // Story 5.6 Task 6: Persist scan history record
    await this.saveScanHistory();

    logger.info('Gmail scan completed', {
      totalEmails: this.scanProgress?.scanned_emails || 0,
      discoveredContacts: this.discoveredContacts.size,
      duplicatesSkipped: this.scanProgress?.duplicates_skipped || 0,
      status: this.scanProgress?.status,
    });
  }

  private handleScanError(error: unknown): void {
    if (this.scanProgress) {
      this.scanProgress.status = 'error';
      this.scanProgress.error_message =
        error instanceof Error ? error.message : 'Scan failed';
      this.emitProgress();
    }
  }

  private extractContactsFromMessage(metadata: GmailMessageMetadata): void {
    const contactHeaders = ['From', 'To', 'Cc'];
    const messageDate = metadata.internal_date
      ? new Date(Number(metadata.internal_date)).toISOString()
      : new Date().toISOString();

    for (const header of metadata.headers) {
      if (!contactHeaders.includes(header.name)) continue;
      this.processHeaderContacts(header.value, messageDate);
    }
  }

  private processHeaderContacts(headerValue: string, messageDate: string): void {
    const parsed = parseEmailHeader(headerValue);
    for (const { email, name } of parsed) {
      const normalized = normalizeEmail(email);

      if (this.shouldSkipEmail(normalized)) continue;

      this.upsertDiscoveredContact(normalized, name, messageDate);
    }
  }

  private shouldSkipEmail(normalized: string): boolean {
    if (this.userEmail && normalized === this.userEmail) return true;
    if (!isHumanEmail(normalized)) return true;

    // Story 5.6 Task 2.4: Skip duplicates found in cache
    const skipReason = this.getSkipReason(normalized);
    if (skipReason) {
      logger.debug('Skipping email (duplicate)', { email: normalized, reason: skipReason });
      if (this.scanProgress) {
        this.scanProgress.duplicates_skipped++;
      }
      return true;
    }

    return false;
  }

  private upsertDiscoveredContact(
    email: string,
    name: string | undefined,
    messageDate: string
  ): void {
    const existing = this.discoveredContacts.get(email);
    if (existing) {
      this.updateExistingContact(existing, name, messageDate);
    } else {
      // Extract company from email domain (Story 5.3)
      const companyExtraction = this.companyExtractionService.extractCompanyFromEmail(email);

      this.discoveredContacts.set(email, {
        email,
        name: name || undefined,
        first_seen_at: messageDate,
        last_seen_at: messageDate,
        occurrence_count: 1,
        company: companyExtraction
          ? {
              domain: companyExtraction.domain,
              company_name: companyExtraction.company_name,
              confidence: companyExtraction.confidence,
            }
          : undefined,
      });
    }
  }

  private updateExistingContact(
    contact: DiscoveredContact,
    name: string | undefined,
    messageDate: string
  ): void {
    contact.occurrence_count++;
    if (messageDate > contact.last_seen_at) {
      contact.last_seen_at = messageDate;
      if (name && !contact.name) {
        contact.name = name;
      }
    }
    if (messageDate < contact.first_seen_at) {
      contact.first_seen_at = messageDate;
    }
    if (this.scanProgress) {
      this.scanProgress.duplicates_skipped++;
    }
  }

  private async storeLastScanTimestamp(): Promise<void> {
    try {
      const existing = await this.entityService.queryEntities({
        type: 'Setting',
        properties: { key: 'gmail_last_scan_at' },
      });

      const timestamp = new Date().toISOString();

      if (existing.success && existing.data && existing.data.entities.length > 0) {
        const updates: Record<string, any> = { value: timestamp };
        await this.entityService.updateEntity(existing.data.entities[0].id, updates);
      } else {
        const properties: Record<string, any> = {
          key: 'gmail_last_scan_at',
          value: timestamp,
          category: 'gmail_scan',
        };
        await this.entityService.createEntity('Setting', properties);
      }
    } catch (error) {
      if (error instanceof Error) {
        logger.warn('Failed to store last scan timestamp:', { error: error.message });
      }
    }
  }
}
