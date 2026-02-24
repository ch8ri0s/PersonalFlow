// SPDX-License-Identifier: EUPL-1.2
/** GmailScanService - Gmail contact discovery (headers only, privacy-first). */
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
import { fetchMessageList, fetchBatchMetadata, isRateLimitError, isAuthError as isAuthErrorCheck } from './gmailApiClient';
import { CompanyExtractionService } from './CompanyExtractionService';
import { GmailScanSkipCache, type SkipReason } from './GmailScanSkipCache';
import {
  buildCompanySummary,
  saveScanHistory,
  storeLastScanTimestamp,
  getLastScanTimestamp,
  updateProgressMetrics,
} from './GmailScanHelpers';
import type { AuditLogService } from '../privacy/AuditLogService';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';

export type { SkipReason };
export type ScanProgressCallback = (progress: ScanProgress) => void;

export class GmailScanService {
  private gmailService: GmailService;
  private entityService: EntityService;
  private companyExtractionService: CompanyExtractionService;
  private scanProgress: ScanProgress | null = null;
  private cancelled = false;
  private scanLock = false;
  private discoveredContacts = new Map<string, DiscoveredContact>();
  private progressCallback: ScanProgressCallback | null = null;
  private userEmail: string | null = null;
  private suggestionRepository: AISuggestionRepository | null = null;
  private dbService: DatabaseService | null = null;
  private skipCache = new GmailScanSkipCache();
  private auditLogService: AuditLogService | null = null;
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;

  constructor(gmailService: GmailService, entityService: EntityService) {
    this.gmailService = gmailService;
    this.entityService = entityService;
    this.companyExtractionService = new CompanyExtractionService();
  }

  setDuplicateDetectionDeps(opts: { suggestionRepository?: AISuggestionRepository; dbService?: DatabaseService; auditLogService?: AuditLogService }): void {
    if (opts.suggestionRepository) this.suggestionRepository = opts.suggestionRepository;
    if (opts.dbService) this.dbService = opts.dbService;
    if (opts.auditLogService) this.auditLogService = opts.auditLogService;
  }

  /** Inject ActivityRegistryService (Story 15.1) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  /** Start a Gmail contact discovery scan (metadata headers only). */
  async startScan(options?: ScanOptions): Promise<ServiceResult<void>> {
    logger.info('GmailScanService.startScan called', { options });
    try {
      // Atomic check-and-set: scanLock is the single source of truth
      if (this.scanLock) {
        logger.warn('GmailScanService.startScan: scan already in progress');
        return { success: false, error: 'A scan is already in progress' };
      }
      this.scanLock = true;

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
        logger.warn('GmailScanService.startScan: no connected Integration found', {
          success: integrationResult.success,
          count: integrationResult.data?.entities?.length ?? 0,
        });
        this.scanLock = false;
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

      // Story 15.1: Register activity with ActivityRegistry (initial stage: Scanning)
      if (this.activityRegistryService) {
        const activity = this.activityRegistryService.registerActivity({
          workflow_type: 'gmail_scan', title: 'Gmail Contact Discovery',
          status: 'running', total_stages: 3,
        });
        this.activityId = activity.id;
        this.activityRegistryService.updateActivity(activity.id, { current_stage: 'Scanning' });
      }

      // Start scanning in the background
      this.executeScan(integrationId, options).catch((error) => {
        logger.error('Gmail scan failed:', error);
        if (this.scanProgress) {
          this.scanProgress.status = 'error';
          this.scanProgress.error_message =
            error instanceof Error ? error.message : 'Scan failed';
          this.emitProgress();
        }
      }).finally(() => {
        this.scanLock = false;
      });

      return { success: true };
    } catch (error) {
      this.scanLock = false;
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

    // Story 15.1: Cancel activity in registry
    if (this.activityRegistryService && this.activityId) {
      this.activityRegistryService.cancelActivity(this.activityId);
      this.activityId = null;
    }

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
  getCompanySummary() {
    return buildCompanySummary(this.discoveredContacts);
  }


  /** Set a callback for progress updates */
  onProgress(callback: ScanProgressCallback): void {
    this.progressCallback = callback;
  }

  /** Get the last scan timestamp from settings (for incremental scanning) */
  async getLastScanTimestamp(): Promise<string | null> {
    return getLastScanTimestamp(this.entityService);
  }

  // ---- Private methods ----

  private emitProgress(): void {
    if (this.progressCallback && this.scanProgress) {
      this.progressCallback({ ...this.scanProgress });
    }

    // Story 15.1: Forward progress to ActivityRegistry
    if (this.activityRegistryService && this.activityId && this.scanProgress) {
      const totalEmails = this.scanProgress.total_emails || 0;
      const scannedEmails = this.scanProgress.scanned_emails || 0;
      const percent = totalEmails > 0
        ? Math.round((scannedEmails / totalEmails) * 100)
        : 0;

      this.activityRegistryService.updateActivity(this.activityId, {
        items_total: totalEmails,
        items_processed: scannedEmails,
        progress_percent: percent,
      });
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

    logger.info('GmailScanService.executeScan', {
      integrationId, incremental: options?.incremental, afterTimestamp,
      hasSuggestionRepo: !!this.suggestionRepository, hasDbService: !!this.dbService,
    });

    try {
      // Story 5.6 Task 2: Build skip cache for duplicate detection
      await this.skipCache.build(this.entityService, this.suggestionRepository, this.dbService);

      await this.initializeScanProgress(integrationId, afterTimestamp);

      // Story 15.1: Advance to Extract stage
      if (this.activityRegistryService && this.activityId) {
        this.activityRegistryService.updateActivity(this.activityId, { current_stage: 'Extract', completed_stages: 1 });
      }
      await this.processAllMessages(integrationId, options, afterTimestamp);
      await this.finalizeScan();
    } catch (error) {
      this.handleScanError(error);
      throw error;
    }
  }

  /** Story 5.6 Task 2.5: Check if email should be skipped */
  getSkipReason(email: string): SkipReason | null {
    return this.skipCache.getSkipReason(email);
  }

  private async requireAccessToken(integrationId: string): Promise<string> {
    const tokenResult = await this.gmailService.getValidAccessToken(integrationId);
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
        const shouldRetry = await this.handleBatchError(error, retryCount, integrationId);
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
      logger.info('GmailScanService: no messages found in batch', { pageToken, afterTimestamp });
      return { count: 0 };
    }

    logger.info('GmailScanService: processing batch', {
      messageCount: listResult.messages.length,
      nextPageToken: !!listResult.nextPageToken,
    });

    const batchMetadata = await fetchBatchMetadata(
      accessToken,
      listResult.messages.map((m) => m.id),
      () => this.cancelled
    );

    for (const metadata of batchMetadata) {
      if (this.cancelled) break;
      this.extractContactsFromMessage(metadata);
    }

    this.emitProgressMetrics(totalProcessed + listResult.messages.length);

    return {
      count: listResult.messages.length,
      nextPageToken: listResult.nextPageToken,
    };
  }

  private emitProgressMetrics(totalProcessed: number): void {
    if (!this.scanProgress) return;
    updateProgressMetrics(this.scanProgress, totalProcessed, this.discoveredContacts);
    this.emitProgress();
  }

  private async handleBatchError(
    error: unknown,
    retryCount: number,
    integrationId: string
  ): Promise<boolean> {
    // Story 5.6 Task 3: Detect 401 auth errors and attempt token refresh
    if (this.isAuthError(error)) {
      logger.warn('Gmail API auth error (401), attempting token refresh');
      try {
        const refreshResult = await this.gmailService.refreshTokens(integrationId);
        if (refreshResult.success) {
          logger.info('Token refresh succeeded after 401, retrying batch');
          return true; // Retry batch with fresh token
        }
      } catch (refreshError) {
        logger.warn('Token refresh failed after 401:', {
          error: refreshError instanceof Error ? refreshError.message : String(refreshError),
        });
      }
      // Refresh failed — surface auth error to UI
      if (this.scanProgress) {
        this.scanProgress.error_message = 'Authentication expired. Please re-connect Gmail.';
        this.scanProgress.status = 'error';
        this.emitProgress();
      }
      return false;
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
    return isAuthErrorCheck(error);
  }

  private async finalizeScan(): Promise<void> {
    if (this.scanProgress) {
      this.scanProgress.status = this.cancelled ? 'cancelled' : 'completed';
      this.scanProgress.discovered_contacts = this.discoveredContacts.size;
      this.emitProgress();
    }

    // Story 15.1: Complete or cancel activity in registry
    this.finalizeActivityRegistration();

    if (!this.cancelled) {
      await this.persistLastScanTimestamp();
    }

    // Story 5.6 Task 6: Persist scan history record
    await this.persistScanHistory();

    logger.info('Gmail scan completed', {
      totalEmails: this.scanProgress?.scanned_emails || 0,
      discoveredContacts: this.discoveredContacts.size,
      duplicatesSkipped: this.scanProgress?.duplicates_skipped || 0,
      status: this.scanProgress?.status,
    });

    const scanStatus = this.scanProgress?.status ?? 'completed';
    const scannedEmails = this.scanProgress?.scanned_emails ?? 0;
    const duplicatesSkipped = this.scanProgress?.duplicates_skipped ?? 0;
    await this.logAuditEvent(
      `Gmail scan ${scanStatus}: ${this.discoveredContacts.size} contacts discovered`,
      {
        total_emails: scannedEmails,
        discovered_contacts: this.discoveredContacts.size,
        duplicates_skipped: duplicatesSkipped,
        status: scanStatus,
      }
    );
  }

  /**
   * Log an audit event for Gmail scan operations
   */
  private async logAuditEvent(description: string, metadata?: Record<string, unknown>): Promise<void> {
    if (!this.auditLogService) return;
    try {
      await this.auditLogService.logEvent('sync', description, {
        integration: 'gmail',
        processed_locally: true,
        metadata_json: metadata ? JSON.stringify(metadata) : undefined,
      });
    } catch (error) {
      logger.warn('Failed to log Gmail scan audit event', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  /** Story 15.1: Finalize activity registration on scan end */
  private finalizeActivityRegistration(): void {
    if (!this.activityRegistryService || !this.activityId) return;
    if (this.cancelled) {
      this.activityRegistryService.cancelActivity(this.activityId);
    } else {
      this.activityRegistryService.updateActivity(this.activityId, { current_stage: 'Suggest', completed_stages: 2 });
      this.activityRegistryService.completeActivity(this.activityId);
    }
    this.activityId = null;
  }

  private handleScanError(error: unknown): void {
    if (this.scanProgress) {
      this.scanProgress.status = 'error';
      this.scanProgress.error_message =
        error instanceof Error ? error.message : 'Scan failed';
      this.emitProgress();
    }

    // Story 15.1: Fail activity in registry
    if (this.activityRegistryService && this.activityId) {
      this.activityRegistryService.failActivity(
        this.activityId,
        error instanceof Error ? error.message : 'Scan failed'
      );
      this.activityId = null;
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
    const skipReason = this.skipCache.getSkipReason(normalized);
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
    contact: DiscoveredContact, name: string | undefined, messageDate: string
  ): void {
    contact.occurrence_count++;
    if (messageDate > contact.last_seen_at) {
      contact.last_seen_at = messageDate;
      if (name && !contact.name) contact.name = name;
    }
    if (messageDate < contact.first_seen_at) contact.first_seen_at = messageDate;
  }

  /** Story 5.6 Task 6: Persist scan history record */
  private async persistScanHistory(): Promise<void> {
    await saveScanHistory(this.dbService, this.scanProgress, this.discoveredContacts.size);
  }

  private async persistLastScanTimestamp(): Promise<void> {
    await storeLastScanTimestamp(this.entityService);
  }
}
