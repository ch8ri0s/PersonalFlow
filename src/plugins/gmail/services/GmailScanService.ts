// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/* eslint-disable max-lines -- this orchestrator wires together scan
   lifecycle, classifier, LLM fallback, activity registry, skip cache,
   suggestion pipeline, and progress emission; splitting would require
   exposing private state across files. */
/** GmailScanService - Gmail contact discovery (headers only, privacy-first). */
import { logger, logError } from '../../../utils/logger';
import type { ServiceResult } from '../../../types/services';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { GmailService } from './GmailService';
import type { EntityService } from '../../../services/kg/EntityService.types';
import type { AISuggestionRepository } from '../../../repositories/AISuggestionRepository';
import type {
  ScanProgress,
  ScanStatus,
  ScanOptions,
  DiscoveredContact,
} from './GmailScanService.types';
import { GMAIL_SCAN_CONFIG } from './GmailScanService.types';
import type { TransformersService } from '../../../services/kg/TransformersService';
import { fetchMessageList, fetchBatchMetadata } from './gmailApiClient';
import { CompanyExtractionService } from '../../../services/kg/integrations/CompanyExtractionService';
import { GmailScanSkipCache, type SkipReason } from './GmailScanSkipCache';
import {
  buildCompanySummary,
  saveScanHistory,
  storeLastScanTimestamp,
  getLastScanTimestamp,
  updateProgressMetrics,
  logGmailAuditEvent,
  handleGmailBatchError,
  applyGmailScanError,
} from './GmailScanHelpers';
import {
  extractContactsFromMessage,
  type ContactExtractionContext,
} from './GmailContactExtractor';
import type { AuditLogService } from '../../../services/kg/privacy/AuditLogService';
import type { ActivityRegistryService } from '../../../services/kg/orchestration/ActivityRegistryService';
import {
  ContactClassifier,
  type ClassificationResult,
} from '../../../services/kg/integrations/ContactClassifier';
import {
  buildLlmFallback,
  type LlmFallbackState,
} from './GmailScanLlmFallback';

export type { SkipReason };
export type ScanProgressCallback = (progress: ScanProgress) => void;

export class GmailScanService {
  private companyExtractionService: CompanyExtractionService;
  private scanProgress: ScanProgress | null = null;
  private cancelled = false;
  private scanLock = false;
  private discoveredContacts = new Map<string, DiscoveredContact>();
  private progressCallbacks: ScanProgressCallback[] = [];
  private userEmail: string | null = null;
  private suggestionRepository: AISuggestionRepository | null = null;
  private dbService: IDatabaseAccess | null = null;
  private skipCache = new GmailScanSkipCache();
  private auditLogService: AuditLogService | null = null;
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;
  /**
   * Story 5.12: Inline classifier + per-scan cache. Cleared on every
   * `startScan` so caches don't leak across scans.
   * Story 5.13: classifier may be reconstructed with an LLM fallback when
   * `setLlmFallback` wires a `TransformersService`.
   */
  private contactClassifier = new ContactClassifier();
  private senderClassificationCache = new Map<string, ClassificationResult>();
  /** Story 5.13: optional Gemma fallback for ambiguous senders. */
  private transformersService: TransformersService | null = null;
  /** Story 5.13: per-scan LLM call accounting (managed by the helper). */
  private llmFallbackState: LlmFallbackState = {
    callsMade: 0,
    capWarned: false,
  };
  /** Story 5.13: per-scan classification-cache hit counter. */
  private llmCacheHits = 0;
  /**
   * Story 5.14: tracks Gmail message IDs already processed in this scan so
   * the explicit SENT-folder pass doesn't double-count `to_count` for
   * messages the unlabeled inbox pass already surfaced.
   */
  private readonly processedMessageIds = new Set<string>();

  constructor(
    private gmailService: GmailService,
    private entityService: EntityService
  ) {
    this.companyExtractionService = new CompanyExtractionService();
  }

  setDuplicateDetectionDeps(opts: {
    suggestionRepository?: AISuggestionRepository;
    dbService?: IDatabaseAccess;
    auditLogService?: AuditLogService;
  }): void {
    if (opts.suggestionRepository)
      this.suggestionRepository = opts.suggestionRepository;
    if (opts.dbService) this.dbService = opts.dbService;
    if (opts.auditLogService) this.auditLogService = opts.auditLogService;
  }

  /**
   * Story 5.13: wire the optional LLM fallback. When set, ambiguous senders
   * (stage-1 confidence in [0.5, 0.75]) are re-classified by Gemma 3 1B,
   * subject to the per-scan call cap.
   */
  setLlmFallback(transformersService: TransformersService | null): void {
    this.transformersService = transformersService;
    this.contactClassifier = new ContactClassifier({
      llmFallback: transformersService
        ? buildLlmFallback({
            transformersService,
            state: this.llmFallbackState,
            getScanProgress: () => this.scanProgress,
          })
        : undefined,
    });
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
      // Story 5.12: Reset per-scan classifier cache so a previous scan's
      // verdicts cannot influence a fresh run.
      this.senderClassificationCache.clear();
      // Story 5.13: reset LLM call accounting on each scan.
      this.llmFallbackState.callsMade = 0;
      this.llmFallbackState.capWarned = false;
      this.llmCacheHits = 0;
      // Story 5.14: clear dedup set so a previous scan's IDs cannot suppress
      // this scan's first pass.
      this.processedMessageIds.clear();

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
        logger.warn(
          'GmailScanService.startScan: no connected Integration found',
          {
            success: integrationResult.success,
            count: integrationResult.data?.entities?.length ?? 0,
          }
        );
        this.scanLock = false;
        return {
          success: false,
          error: 'Gmail is not connected. Please connect Gmail first.',
        };
      }

      const integration = integrationResult.data.entities[0];
      const integrationId = integration.id;
      this.userEmail =
        integration.properties?.user_email?.toLowerCase() || null;

      // Initialize progress
      this.scanProgress = {
        status: 'scanning',
        total_emails: 0,
        scanned_emails: 0,
        discovered_contacts: 0,
        duplicates_skipped: 0,
        started_at: new Date().toISOString(),
        // Story 5.12: counter for senders dropped by the inline classifier.
        noise_filtered: 0,
        // Story 5.13: stage-2 LLM accounting surfaces.
        llm_calls_made: 0,
        llm_cache_hits: 0,
      };
      this.emitProgress();

      // Story 15.1: Register activity with ActivityRegistry (initial stage: Scanning)
      if (this.activityRegistryService) {
        const activity = this.activityRegistryService.registerActivity({
          workflow_type: 'gmail_scan',
          title: 'Gmail Contact Discovery',
          status: 'running',
          total_stages: 3,
        });
        this.activityId = activity.id;
        this.activityRegistryService.updateActivity(activity.id, {
          current_stage: 'Scanning',
        });
      }

      // Start scanning in the background
      this.executeScan(integrationId, options)
        .catch((error) => {
          logger.error('Gmail scan failed:', error);
          if (this.scanProgress) {
            this.scanProgress.status = 'error';
            this.scanProgress.error_message =
              error instanceof Error ? error.message : 'Scan failed';
            this.emitProgress();
          }
        })
        .finally(() => {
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
    const contacts = Array.from(this.discoveredContacts.values()).sort(
      (a, b) => b.occurrence_count - a.occurrence_count
    );
    return { success: true, data: contacts };
  }

  /** Get a summary of discovered companies grouped by domain (Story 5.3) */
  getCompanySummary() {
    return buildCompanySummary(this.discoveredContacts);
  }

  /** Register a callback for progress updates (deduplicates, supports multiple listeners). */
  onProgress(callback: ScanProgressCallback): void {
    if (!this.progressCallbacks.includes(callback))
      this.progressCallbacks.push(callback);
  }

  /** Remove all registered progress callbacks. */
  clearProgressCallbacks(): void {
    this.progressCallbacks = [];
  }

  /** Get the last scan timestamp from settings (for incremental scanning) */
  async getLastScanTimestamp(): Promise<string | null> {
    return getLastScanTimestamp(this.entityService);
  }

  // ---- Private methods ----

  private emitProgress(): void {
    if (this.progressCallbacks.length > 0 && this.scanProgress) {
      const snapshot = { ...this.scanProgress };
      for (const cb of this.progressCallbacks) {
        cb(snapshot);
      }
    }

    // Story 15.1: Forward progress to ActivityRegistry
    if (this.activityRegistryService && this.activityId && this.scanProgress) {
      const { total_emails: t = 0, scanned_emails: s = 0 } = this.scanProgress;
      this.activityRegistryService.updateActivity(this.activityId, {
        items_total: t,
        items_processed: s,
        progress_percent: t > 0 ? Math.round((s / t) * 100) : 0,
      });
    }
  }

  /** Execute the actual scan process (orchestrator) */
  private async executeScan(
    integrationId: string,
    options?: ScanOptions
  ): Promise<void> {
    // Story 5.12: explicit `since` always wins; fall back to last-scan
    // timestamp only when `incremental` is requested.
    let afterTimestamp: string | null = null;
    if (options?.since) {
      afterTimestamp = options.since;
    } else if (options?.incremental) {
      afterTimestamp = await this.getLastScanTimestamp();
    }

    logger.info('GmailScanService.executeScan', {
      integrationId,
      incremental: options?.incremental,
      since: options?.since,
      maxUniqueSenders: options?.max_unique_senders,
      afterTimestamp,
      hasSuggestionRepo: !!this.suggestionRepository,
      hasDbService: !!this.dbService,
    });

    try {
      // Story 5.6 Task 2: Build skip cache for duplicate detection
      await this.skipCache.build(
        this.entityService,
        this.suggestionRepository,
        this.dbService
      );

      await this.initializeScanProgress(integrationId, afterTimestamp);

      // Story 15.1: Advance to Extract stage
      if (this.activityRegistryService && this.activityId) {
        this.activityRegistryService.updateActivity(this.activityId, {
          current_stage: 'Extract',
          completed_stages: 1,
        });
      }
      await this.processAllMessages(integrationId, options, {
        afterTimestamp,
      });
      // Story 5.14: explicit SENT-folder pass so `to_count` reflects the
      // user's outgoing correspondence even when the unlabeled pass didn't
      // surface enough Sent messages by natural date ordering. Dedup via
      // `this.processedMessageIds` prevents double-incrementing counts on
      // messages both passes see. Skipped on cancel / cap-hit.
      if (!this.cancelled && !this.isScanComplete()) {
        await this.processAllMessages(integrationId, options, {
          afterTimestamp,
          labelIds: ['SENT'],
        });
      }
      await this.finalizeScan();
    } catch (error) {
      this.activityId = applyGmailScanError({
        error,
        scanProgress: this.scanProgress,
        emitProgress: () => this.emitProgress(),
        activityRegistryService: this.activityRegistryService,
        activityId: this.activityId,
      });
      throw error;
    }
  }

  /** Story 5.6 Task 2.5: Check if email should be skipped */
  getSkipReason(email: string): SkipReason | null {
    return this.skipCache.getSkipReason(email);
  }

  private async requireAccessToken(integrationId: string): Promise<string> {
    const tokenResult =
      await this.gmailService.getValidAccessToken(integrationId);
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
    // Note: this estimate covers the unlabeled (INBOX + archived) pass only.
    // The Story 5.14 SENT pass adds to `scanned_emails` as it runs but is
    // not pre-counted here — keeps this method to a single API call and
    // accepts that the progress bar may briefly exceed 100% during the SENT
    // pass. `scanned_emails` in the final log is still accurate.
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
    pageQuery: { afterTimestamp: string | null; labelIds?: string[] }
  ): Promise<void> {
    const state = {
      pageToken: undefined as string | undefined,
      totalProcessed: 0,
      retryCount: 0,
      done: false,
    };

    do {
      if (this.cancelled) break;
      // Story 5.12: stop early when the cap was hit inside the previous batch.
      if (this.isScanComplete()) break;

      await this.runBatchIteration(integrationId, options, state, pageQuery);
    } while (
      !state.done &&
      state.pageToken &&
      !this.cancelled &&
      !this.isScanComplete()
    );
  }

  /** Story 5.12: single iteration of the page-fetch loop, extracted to keep
   * `processAllMessages` under the cognitive-complexity ceiling. */
  private async runBatchIteration(
    integrationId: string,
    options: ScanOptions | undefined,
    state: {
      pageToken: string | undefined;
      totalProcessed: number;
      retryCount: number;
      done: boolean;
    },
    pageQuery: { afterTimestamp: string | null; labelIds?: string[] }
  ): Promise<void> {
    try {
      const processed = await this.processMessageBatch(
        integrationId,
        state.pageToken,
        state.totalProcessed,
        options,
        pageQuery
      );

      state.totalProcessed += processed.count;
      state.pageToken = processed.nextPageToken;
      state.retryCount = 0;

      // Story 5.12: cap hit inside the batch — do not fetch the next page.
      if (this.isScanComplete()) {
        state.done = true;
        return;
      }

      if (options?.max_emails && state.totalProcessed >= options.max_emails) {
        state.done = true;
      }
    } catch (error) {
      const shouldRetry = await handleGmailBatchError({
        error,
        retryCount: state.retryCount,
        integrationId,
        gmailService: this.gmailService,
        scanProgress: this.scanProgress,
        emitProgress: () => this.emitProgress(),
      });
      if (!shouldRetry) throw error;
      state.retryCount++;
    }
  }

  /**
   * Story 5.12: Returns true once the cap-hit path has flipped status to
   * 'completed' inside `processMessageBatch`. Wrapped in a method so TypeScript
   * doesn't narrow `scanProgress.status` across await boundaries.
   */
  private isScanComplete(): boolean {
    return this.scanProgress?.status === 'completed';
  }

  private async processMessageBatch(
    integrationId: string,
    pageToken: string | undefined,
    totalProcessed: number,
    options: ScanOptions | undefined,
    pageQuery: { afterTimestamp: string | null; labelIds?: string[] }
  ): Promise<{ count: number; nextPageToken?: string }> {
    const accessToken = await this.requireAccessToken(integrationId);

    const listResult = await fetchMessageList(accessToken, {
      pageToken,
      maxResults: GMAIL_SCAN_CONFIG.max_results,
      afterTimestamp: pageQuery.afterTimestamp,
      labelIds: pageQuery.labelIds,
    });

    if (!listResult.messages || listResult.messages.length === 0) {
      logger.info('GmailScanService: no messages found in batch', {
        pageToken,
        afterTimestamp: pageQuery.afterTimestamp,
        labelIds: pageQuery.labelIds,
      });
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

    const ctx: ContactExtractionContext = {
      userEmail: this.userEmail,
      scanProgress: this.scanProgress,
      discoveredContacts: this.discoveredContacts,
      skipCache: this.skipCache,
      companyExtractionService: this.companyExtractionService,
      // Story 5.12: inline classifier filters noise senders before they enter
      // `discoveredContacts`. Cache is reused across batches to avoid
      // re-classifying the same sender.
      classifier: this.contactClassifier,
      senderClassificationCache: this.senderClassificationCache,
      // Story 5.13: track cache hits so we can surface `llm_cache_hits` on
      // progress events. The counter increments even for stage-1-only hits
      // because the cache covers both stages — the field name is loose.
      onClassificationCacheHit: () => {
        this.llmCacheHits++;
        if (this.scanProgress) {
          this.scanProgress.llm_cache_hits = this.llmCacheHits;
        }
      },
      // Story 5.14: dedupe across the unlabeled + SENT passes.
      processedMessageIds: this.processedMessageIds,
    };
    for (const metadata of batchMetadata) {
      if (this.cancelled) break;
      await extractContactsFromMessage(metadata, ctx);
    }

    if (this.scanProgress) {
      updateProgressMetrics(
        this.scanProgress,
        totalProcessed + listResult.messages.length,
        this.discoveredContacts
      );
      this.emitProgress();
    }

    // Story 5.12: honor the unique-sender cap. Once the cap is reached, flip
    // status to 'completed' and emit one final progress event. The outer loop
    // observes the status change and breaks before fetching the next page.
    if (
      options?.max_unique_senders &&
      this.scanProgress &&
      this.scanProgress.status === 'scanning' &&
      this.discoveredContacts.size >= options.max_unique_senders
    ) {
      this.scanProgress.status = 'completed';
      this.emitProgress();
      logger.info('GmailScanService: cap reached', {
        reason: 'unique_senders_cap',
        cap: options.max_unique_senders,
        discovered: this.discoveredContacts.size,
      });
      return {
        count: listResult.messages.length,
        nextPageToken: undefined,
      };
    }

    return {
      count: listResult.messages.length,
      nextPageToken: listResult.nextPageToken,
    };
  }

  private async finalizeScan(): Promise<void> {
    if (this.scanProgress) {
      this.scanProgress.status = this.cancelled ? 'cancelled' : 'completed';
      this.scanProgress.discovered_contacts = this.discoveredContacts.size;
      this.emitProgress();
    }

    // Story 15.1: Complete or cancel activity in registry
    if (this.activityRegistryService && this.activityId) {
      if (this.cancelled) {
        this.activityRegistryService.cancelActivity(this.activityId);
      } else {
        this.activityRegistryService.updateActivity(this.activityId, {
          current_stage: 'Suggest',
          completed_stages: 2,
        });
        this.activityRegistryService.completeActivity(this.activityId);
      }
      this.activityId = null;
    }

    if (!this.cancelled) {
      await storeLastScanTimestamp(this.entityService);
    }

    // Story 5.6 Task 6: Persist scan history record
    await saveScanHistory(
      this.dbService,
      this.scanProgress,
      this.discoveredContacts.size
    );

    const scanStatus = this.scanProgress?.status ?? 'completed';
    const scannedEmails = this.scanProgress?.scanned_emails ?? 0;
    const duplicatesSkipped = this.scanProgress?.duplicates_skipped ?? 0;
    logger.info('Gmail scan completed', {
      totalEmails: scannedEmails,
      discoveredContacts: this.discoveredContacts.size,
      duplicatesSkipped,
      status: scanStatus,
    });

    await logGmailAuditEvent(
      this.auditLogService,
      `Gmail scan ${scanStatus}: ${this.discoveredContacts.size} contacts discovered`,
      {
        total_emails: scannedEmails,
        discovered_contacts: this.discoveredContacts.size,
        duplicates_skipped: duplicatesSkipped,
        status: scanStatus,
      }
    );
  }
}
