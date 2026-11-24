// SPDX-License-Identifier: EUPL-1.2
/**
 * DataSourceScanOrchestrator - Generic scan orchestration engine
 * Story 5.9 Task 2: Drives the full scan lifecycle using a pluggable adapter.
 *
 * Lifecycle: isReady → getUserIdentifier → build skip cache → pagination loop
 *            → extractContacts → error handling → finalize → storeTimestamp
 */
import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  DataSourceScanAdapter,
  ScanErrorCategory,
} from './DataSourceScanAdapter';
import type {
  ScanProgress,
  ScanStatus,
  ScanOptions,
} from '../GmailScanService.types';
import type { DiscoveredContact } from './types';
import type { ActivityRegistryService } from '../../orchestration/ActivityRegistryService';
import {
  ConsentGatedError,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../privacy/consentInterlock';

/** Minimal skip-cache interface the orchestrator depends on.
 *  Dependencies are injected via the cache's constructor — build() takes no args. */
export interface IScanSkipCache {
  build(): Promise<void>;
  getSkipReason(email: string): string | null;
  clear(): void;
}

export type ScanProgressCallback = (progress: ScanProgress) => void;

/** Options injected at construction time. */
export interface OrchestratorOptions {
  skipCache?: IScanSkipCache;
  /** Maximum consecutive retries for retriable/rate_limited errors. */
  max_retries?: number;
  /** Initial backoff in ms for retriable errors. */
  initial_backoff_ms?: number;
  /** Backoff multiplier. */
  backoff_multiplier?: number;
  /** Maximum backoff in ms. */
  max_backoff_ms?: number;
}

const DEFAULT_RETRIES = 5;
const DEFAULT_BACKOFF_MS = 1000;
const DEFAULT_MULTIPLIER = 2;
const DEFAULT_MAX_BACKOFF_MS = 60000;

export class DataSourceScanOrchestrator {
  private readonly adapter: DataSourceScanAdapter;
  private scanProgress: ScanProgress | null = null;
  private cancelled = false;
  private scanLock = false;
  private readonly discoveredContacts = new Map<string, DiscoveredContact>();
  private progressCallback: ScanProgressCallback | null = null;
  private userEmail: string | null = null;
  private readonly skipCache: IScanSkipCache | null;
  private readonly maxRetries: number;
  private readonly initialBackoffMs: number;
  private readonly backoffMultiplier: number;
  private readonly maxBackoffMs: number;
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;

  constructor(adapter: DataSourceScanAdapter, options?: OrchestratorOptions) {
    this.adapter = adapter;
    this.skipCache = options?.skipCache ?? null;
    this.maxRetries = options?.max_retries ?? DEFAULT_RETRIES;
    this.initialBackoffMs = options?.initial_backoff_ms ?? DEFAULT_BACKOFF_MS;
    this.backoffMultiplier = options?.backoff_multiplier ?? DEFAULT_MULTIPLIER;
    this.maxBackoffMs = options?.max_backoff_ms ?? DEFAULT_MAX_BACKOFF_MS;
  }

  /** Inject ActivityRegistryService (Story 15.3) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  // ── Public API ──────────────────────────────────────────────────────

  async startScan(options?: ScanOptions): Promise<ServiceResult<void>> {
    if (this.scanLock) {
      return { success: false, error: 'A scan is already in progress' };
    }

    const ready = await this.adapter.isReady();
    if (!ready) {
      return {
        success: false,
        error: `Data source '${this.adapter.source_id}' is not ready`,
      };
    }

    this.scanLock = true;
    this.cancelled = false;
    this.discoveredContacts.clear();

    this.scanProgress = {
      status: 'scanning',
      total_emails: 0,
      scanned_emails: 0,
      discovered_contacts: 0,
      duplicates_skipped: 0,
      started_at: new Date().toISOString(),
    };
    this.emitProgress();

    // Story 15.3: Register activity with ActivityRegistry
    if (this.activityRegistryService) {
      const activity = this.activityRegistryService.registerActivity({
        workflow_type: 'data_source_scan',
        title: `${this.adapter.source_id} Scan`,
        status: 'running',
        total_stages: 3,
        notification_tier: 'toast',
        context: {
          source_id: this.adapter.source_id,
          incremental: options?.incremental ?? false,
        },
      });
      this.activityId = activity.id;
      this.activityRegistryService.updateActivity(activity.id, {
        current_stage: 'Initialize',
      });
    }

    // Run in background — returns immediately
    this.executeScan(options)
      .catch((error) => {
        logger.error(`Scan failed for ${this.adapter.source_id}:`, error);
        this.setErrorStatus(error);
      })
      .finally(() => {
        this.scanLock = false;
      });

    return { success: true };
  }

  async cancelScan(): Promise<ServiceResult<void>> {
    if (this.scanProgress?.status !== 'scanning') {
      return { success: false, error: 'No scan is currently in progress' };
    }

    this.cancelled = true;
    this.scanProgress.status = 'cancelled';
    this.emitProgress();

    // Story 15.3: Cancel activity in registry
    if (this.activityRegistryService && this.activityId) {
      this.activityRegistryService.cancelActivity(this.activityId);
      this.activityId = null;
    }

    logger.info(`Scan cancelled for ${this.adapter.source_id}`);

    return { success: true };
  }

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

  getDiscoveredContacts(): ServiceResult<DiscoveredContact[]> {
    const contacts = Array.from(this.discoveredContacts.values());
    contacts.sort((a, b) => b.occurrence_count - a.occurrence_count);
    return { success: true, data: contacts };
  }

  onProgress(callback: ScanProgressCallback): void {
    this.progressCallback = callback;
  }

  // ── Private orchestration ───────────────────────────────────────────

  private async executeScan(options?: ScanOptions): Promise<void> {
    this.userEmail =
      (await this.adapter.getUserIdentifier())?.toLowerCase() ?? null;

    const afterTimestamp = options?.incremental
      ? await this.adapter.getLastScanTimestamp()
      : null;

    logger.info(`Starting scan for ${this.adapter.source_id}`, {
      incremental: options?.incremental,
      afterTimestamp,
    });

    if (this.skipCache) {
      await this.skipCache.build();
    }

    await this.paginationLoop(afterTimestamp, options);
    await this.finalizeScan();
  }

  private async paginationLoop(
    afterTimestamp: string | null,
    options?: ScanOptions
  ): Promise<void> {
    let pageToken: string | undefined;
    let totalProcessed = 0;
    let retryCount = 0;

    // Use infinite loop so retries after errors re-enter fetchPage
    // even when pageToken is still undefined (first-page errors).
    while (!this.cancelled) {
      try {
        const page = await this.adapter.fetchPage(
          pageToken,
          afterTimestamp ?? undefined
        );
        totalProcessed = this.processPage(page, totalProcessed);
        pageToken = page.next_page_token;
        retryCount = 0;

        if (options?.max_emails && totalProcessed >= options.max_emails) break;
        if (!pageToken) break;
      } catch (error) {
        const shouldRetry = await this.handleError(error, retryCount);
        if (!shouldRetry) throw error;
        retryCount++;
      }
    }
  }

  private processPage(
    page: {
      items: unknown[];
      total_estimate?: number;
      next_page_token?: string;
    },
    totalProcessed: number
  ): number {
    if (page.total_estimate !== undefined && this.scanProgress) {
      this.scanProgress.total_emails = page.total_estimate;
    }

    if (page.items.length > 0) {
      const contacts = this.adapter.extractContacts(page.items);
      this.mergeContacts(contacts);
      totalProcessed += page.items.length;
    }

    this.updateProgressMetrics(totalProcessed);
    return totalProcessed;
  }

  private mergeContacts(contacts: DiscoveredContact[]): void {
    for (const contact of contacts) {
      const email = contact.email.toLowerCase();

      if (this.shouldSkipContact(email)) continue;

      const existing = this.discoveredContacts.get(email);
      if (existing) {
        this.updateExistingContact(existing, contact);
      } else {
        this.discoveredContacts.set(email, { ...contact, email });
      }
    }
  }

  private shouldSkipContact(email: string): boolean {
    if (this.userEmail && email === this.userEmail) return true;

    if (this.skipCache?.getSkipReason(email)) {
      if (this.scanProgress) this.scanProgress.duplicates_skipped++;
      return true;
    }

    return false;
  }

  private updateExistingContact(
    existing: DiscoveredContact,
    contact: DiscoveredContact
  ): void {
    existing.occurrence_count += contact.occurrence_count;
    if (contact.last_seen_at > existing.last_seen_at) {
      existing.last_seen_at = contact.last_seen_at;
      if (contact.name && !existing.name) existing.name = contact.name;
    }
    if (contact.first_seen_at < existing.first_seen_at) {
      existing.first_seen_at = contact.first_seen_at;
    }
  }

  private async handleError(
    error: unknown,
    retryCount: number
  ): Promise<boolean> {
    const category: ScanErrorCategory = this.adapter.classifyError(error);

    switch (category) {
      case 'auth_expired': {
        logger.warn(
          `Auth expired for ${this.adapter.source_id}, attempting refresh`
        );
        const refreshed = await this.adapter.refreshAuth();
        if (refreshed) {
          logger.info('Auth refresh succeeded, retrying');
          return true;
        }
        logger.warn('Auth refresh failed');
        return false;
      }

      case 'rate_limited':
      case 'retriable': {
        if (retryCount >= this.maxRetries) {
          logger.warn(
            `Max retries (${this.maxRetries}) exceeded for ${this.adapter.source_id}`
          );
          return false;
        }

        const backoffMs = Math.min(
          this.initialBackoffMs * Math.pow(this.backoffMultiplier, retryCount),
          this.maxBackoffMs
        );

        if (category === 'rate_limited' && this.scanProgress) {
          this.scanProgress.rate_limited = true;
          this.scanProgress.rate_limit_retry_in_seconds = Math.ceil(
            backoffMs / 1000
          );
          this.emitProgress();
        }

        logger.warn(
          `Retrying after ${backoffMs}ms (attempt ${retryCount + 1}/${this.maxRetries})`
        );
        await new Promise((r) => setTimeout(r, backoffMs));

        if (this.scanProgress) {
          this.scanProgress.rate_limited = false;
          this.scanProgress.rate_limit_retry_in_seconds = undefined;
          this.emitProgress();
        }

        return true;
      }

      case 'fatal':
      case CONSENT_REQUIRED_CODE:
      case CONSENT_UNAVAILABLE_CODE:
      default:
        return false;
    }
  }

  private async finalizeScan(): Promise<void> {
    if (this.scanProgress) {
      this.scanProgress.status = this.cancelled ? 'cancelled' : 'completed';
      this.scanProgress.discovered_contacts = this.discoveredContacts.size;
      this.emitProgress();
    }

    // Story 15.3: Finalize activity in registry
    if (this.activityRegistryService && this.activityId) {
      if (this.cancelled) {
        this.activityRegistryService.cancelActivity(this.activityId);
      } else {
        this.activityRegistryService.updateActivity(this.activityId, {
          current_stage: 'Process',
          completed_stages: 2,
        });
        this.activityRegistryService.completeActivity(this.activityId);
      }
      this.activityId = null;
    }

    if (!this.cancelled) {
      await this.adapter.storeLastScanTimestamp();
    }

    logger.info(`Scan finalized for ${this.adapter.source_id}`, {
      discovered: this.discoveredContacts.size,
      status: this.scanProgress?.status,
    });
  }

  private setErrorStatus(error: unknown): void {
    const errorMessage = error instanceof Error ? error.message : 'Scan failed';
    const errorCode =
      error instanceof ConsentGatedError ? error.code : undefined;
    if (this.scanProgress) {
      this.scanProgress.status = 'error';
      this.scanProgress.error_message = errorMessage;
      this.scanProgress.error_code = errorCode;
      this.emitProgress();
    }

    // Story 15.3: Fail activity in registry
    if (this.activityRegistryService && this.activityId) {
      this.activityRegistryService.failActivity(
        this.activityId,
        errorMessage,
        errorCode
      );
      this.activityId = null;
    }
  }

  private updateProgressMetrics(totalProcessed: number): void {
    if (!this.scanProgress) return;

    this.scanProgress.scanned_emails = totalProcessed;
    this.scanProgress.discovered_contacts = this.discoveredContacts.size;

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

    // Story 15.3: Forward progress to ActivityRegistry
    if (this.activityRegistryService && this.activityId && this.scanProgress) {
      const totalEmails = this.scanProgress.total_emails || 0;
      const percent =
        totalEmails > 0 ? Math.round((totalProcessed / totalEmails) * 100) : 0;
      this.activityRegistryService.updateActivity(this.activityId, {
        items_total: totalEmails,
        items_processed: totalProcessed,
        progress_percent: percent,
      });
    }

    this.emitProgress();
  }

  private emitProgress(): void {
    if (this.progressCallback && this.scanProgress) {
      this.progressCallback({ ...this.scanProgress });
    }
  }
}
