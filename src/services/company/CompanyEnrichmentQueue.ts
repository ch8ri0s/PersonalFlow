import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { DatabaseTransactionMixin } from '../DatabaseTransactionMixin';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { CompanyEnhancementService } from './CompanyEnhancementService';
import { CompanyDeduplicationService } from './CompanyDeduplicationService';
import { CompanyEntityMixin } from './CompanyEntityMixin';
import crypto from 'crypto';
import { EventEmitter } from 'events';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'queue_operation'
): Promise<ServiceResult<T>> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyEnrichmentQueue')
  );
};

export interface EnrichmentJob {
  id: string;
  job_type: 'bulk_enrichment' | 'single_company' | 'deduplication_scan' | 'company_extraction';
  payload: {
    companyIds?: string[];
    contactIds?: string[];
    batchSize?: number;
    includeDeduplication?: boolean;
    enrichmentOptions?: {
      enableExternalData?: boolean;
      dataSources?: string[];
      userConsent?: boolean;
    };
  };
  priority: number; // 1=highest, 10=lowest
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  total_items: number;
  processed_items: number;
  failed_items: number;
  started_at?: string;
  completed_at?: string;
  last_heartbeat?: string;
  worker_id?: string;
  error_message?: string;
  retry_count: number;
  max_retries: number;
  webhook_url?: string;
  callback_channel?: string;
  created_at: string;
  updated_at: string;
}

export interface JobProgress {
  jobId: string;
  status: EnrichmentJob['status'];
  total: number;
  processed: number;
  failed: number;
  percentage: number;
  estimatedTimeRemaining?: number;
  currentItem?: string;
  errors: string[];
}

export interface JobResult {
  jobId: string;
  status: 'completed' | 'failed';
  summary: {
    totalProcessed: number;
    successful: number;
    failed: number;
    companiesEnriched: number;
    duplicatesFound: number;
    relationshipsCreated: number;
  };
  errors: string[];
  processingTime: number;
}

/**
 * CompanyEnrichmentQueue - Background processing queue for company intelligence operations
 */
export class CompanyEnrichmentQueue extends DatabaseTransactionMixin {
  private eventEmitter = new EventEmitter();
  private workers = new Map<string, Worker>();
  private maxConcurrentJobs = 3;
  private processingInterval: NodeJS.Timeout | null = null;
  private isProcessing = false;
  private enhancementService: CompanyEnhancementService | null = null;
  private deduplicationService: CompanyDeduplicationService | null = null;
  private companyEntityHelper = new CompanyEntityMixin();

  // Rate limiting configuration
  private rateLimits = new Map<string, {
    maxRequests: number;
    windowMs: number;
    requests: Array<{ timestamp: number; source: string }>;
  }>();

  constructor(db: DatabaseService) {
    super(db);
    this.setupRateLimits();
  }

  async initialize(): Promise<void> {
    try {
      // Initialize dependent services
      // TODO: Resolve DatabaseService type conflict
      this.enhancementService = new CompanyEnhancementService(this.db as any);
      await this.enhancementService.initialize();

      this.deduplicationService = new CompanyDeduplicationService(this.db as any);
      await this.deduplicationService.initialize();

      // Start queue processing
      this.startQueueProcessor();

      // Clean up stale jobs on startup
      await this.cleanupStaleJobs();

      logger.info('CompanyEnrichmentQueue initialized');
    } catch (error) {
      logger.error('Failed to initialize CompanyEnrichmentQueue', { error });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    // Stop queue processing
    if (this.processingInterval) {
      clearInterval(this.processingInterval);
      this.processingInterval = null;
    }

    // Cancel running jobs
    await this.cancelAllRunningJobs();

    // Cleanup services
    if (this.enhancementService) {
      await this.enhancementService.shutdown();
    }
    if (this.deduplicationService) {
      await this.deduplicationService.shutdown();
    }

    this.isProcessing = false;
    logger.info('CompanyEnrichmentQueue shut down');
  }

  /**
   * Enqueue bulk company enrichment job
   */
  async enqueueBulkEnrichment(
    companyIds: string[],
    options: {
      priority?: number;
      batchSize?: number;
      includeDeduplication?: boolean;
      webhookUrl?: string;
      callbackChannel?: string;
      maxRetries?: number;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const jobId = crypto.randomUUID();
      const job: Partial<EnrichmentJob> = {
        id: jobId,
        job_type: 'bulk_enrichment',
        payload: {
          companyIds,
          batchSize: options.batchSize || 5,
          includeDeduplication: options.includeDeduplication || false
        },
        priority: options.priority || 5,
        status: 'queued',
        total_items: companyIds.length,
        processed_items: 0,
        failed_items: 0,
        retry_count: 0,
        max_retries: options.maxRetries || 3,
        webhook_url: options.webhookUrl,
        callback_channel: options.callbackChannel,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await this.insertJob(job);
      this.triggerProcessing();

      logger.info('Bulk enrichment job enqueued', {
        jobId,
        companyCount: companyIds.length,
        priority: job.priority
      });

      return jobId;
    });
  }

  /**
   * Enqueue company extraction from contacts
   */
  async enqueueCompanyExtraction(
    contactIds: string[],
    options: {
      priority?: number;
      batchSize?: number;
      webhookUrl?: string;
      callbackChannel?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const jobId = crypto.randomUUID();
      const job: Partial<EnrichmentJob> = {
        id: jobId,
        job_type: 'company_extraction',
        payload: {
          contactIds,
          batchSize: options.batchSize || 10
        },
        priority: options.priority || 3, // Higher priority for extraction
        status: 'queued',
        total_items: contactIds.length,
        processed_items: 0,
        failed_items: 0,
        retry_count: 0,
        max_retries: 3,
        webhook_url: options.webhookUrl,
        callback_channel: options.callbackChannel,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await this.insertJob(job);
      this.triggerProcessing();

      logger.info('Company extraction job enqueued', {
        jobId,
        contactCount: contactIds.length
      });

      return jobId;
    });
  }

  /**
   * Enqueue deduplication scan
   */
  async enqueueDeduplicationScan(
    options: {
      priority?: number;
      confidenceThreshold?: number;
      webhookUrl?: string;
      callbackChannel?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const jobId = crypto.randomUUID();
      
      // Get all company IDs for deduplication
      const companies = await this.db.dbAll(
        'SELECT id FROM entities WHERE type = \'company\''
      );

      const job: Partial<EnrichmentJob> = {
        id: jobId,
        job_type: 'deduplication_scan',
        payload: {
          companyIds: companies.map(c => c.id),
          batchSize: 50 // Smaller batches for deduplication
        },
        priority: options.priority || 7, // Lower priority
        status: 'queued',
        total_items: companies.length,
        processed_items: 0,
        failed_items: 0,
        retry_count: 0,
        max_retries: 2,
        webhook_url: options.webhookUrl,
        callback_channel: options.callbackChannel,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      await this.insertJob(job);
      this.triggerProcessing();

      logger.info('Deduplication scan job enqueued', {
        jobId,
        companyCount: companies.length
      });

      return jobId;
    });
  }

  /**
   * Get job status and progress
   */
  async getJobStatus(jobId: string): Promise<ServiceResult<JobProgress>> {
    return withServiceErrorHandling(async () => {
      const job = await this.db.dbGet(
        'SELECT * FROM enrichment_queue WHERE id = ?',
        [jobId]
      );

      if (!job) {
        throw new Error(`Job ${jobId} not found`);
      }

      const errors = job.error_message ? [job.error_message] : [];
      const percentage = job.total_items > 0 
        ? Math.round((job.processed_items / job.total_items) * 100)
        : 0;

      const progress: JobProgress = {
        jobId: job.id,
        status: job.status,
        total: job.total_items,
        processed: job.processed_items,
        failed: job.failed_items,
        percentage,
        errors
      };

      // Calculate ETA if job is processing
      if (job.status === 'processing' && job.started_at) {
        const startTime = new Date(job.started_at).getTime();
        const now = Date.now();
        const elapsedMs = now - startTime;
        
        if (job.processed_items > 0) {
          const avgTimePerItem = elapsedMs / job.processed_items;
          const remainingItems = job.total_items - job.processed_items;
          progress.estimatedTimeRemaining = Math.round((remainingItems * avgTimePerItem) / 1000);
        }
      }

      return progress;
    });
  }

  /**
   * Get job progress (alias for getJobStatus for handler compatibility)
   */
  async getJobProgress(jobId: string): Promise<ServiceResult<JobProgress>> {
    return this.getJobStatus(jobId);
  }

  /**
   * Cancel a job
   */
  async cancelJob(jobId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      await this.db.dbRun(
        'UPDATE enrichment_queue SET status = \'cancelled\', updated_at = ? WHERE id = ? AND status IN (\'queued\', \'processing\')',
        [new Date().toISOString(), jobId]
      );

      logger.info('Job cancelled', { jobId });
      return;
    });
  }

  /**
   * Get active jobs
   */
  async getActiveJobs(): Promise<ServiceResult<EnrichmentJob[]>> {
    return withServiceErrorHandling(async () => {
      const jobs = await this.db.dbAll(
        'SELECT * FROM enrichment_queue WHERE status IN (\'queued\', \'processing\') ORDER BY priority ASC, created_at ASC'
      );

      return jobs;
    });
  }

  /**
   * Listen for job progress updates
   */
  onProgress(callback: (progress: JobProgress) => void): void {
    this.eventEmitter.on('progress', callback);
  }

  onJobComplete(callback: (result: JobResult) => void): void {
    this.eventEmitter.on('complete', callback);
  }

  // ==================== Private Queue Processing Methods ====================

  private setupRateLimits(): void {
    // Default rate limiting: 100 operations per minute
    this.rateLimits.set('default', {
      maxRequests: 100,
      windowMs: 60000, // 1 minute
      requests: []
    });

    // External API rate limiting (placeholder for future)
    this.rateLimits.set('external_api', {
      maxRequests: 30,
      windowMs: 60000, // 1 minute  
      requests: []
    });
  }

  private startQueueProcessor(): void {
    // Process queue every 5 seconds
    this.processingInterval = setInterval(async () => {
      if (!this.isProcessing) {
        await this.processQueue();
      }
    }, 5000);
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing || this.workers.size >= this.maxConcurrentJobs) {
      return;
    }

    this.isProcessing = true;

    try {
      // Get next job
      const job = await this.getNextJob();
      if (job) {
        await this.executeJob(job);
      }
    } catch (error) {
      logger.error('Queue processing error', { error });
    } finally {
      this.isProcessing = false;
    }
  }

  private async getNextJob(): Promise<EnrichmentJob | null> {
    const job = await this.db.dbGet(
      `SELECT * FROM enrichment_queue 
       WHERE status = 'queued' 
       AND retry_count < max_retries
       ORDER BY priority ASC, created_at ASC 
       LIMIT 1`
    );

    return job || null;
  }

  private async executeJob(job: EnrichmentJob): Promise<void> {
    const workerId = crypto.randomUUID();
    this.workers.set(job.id, { id: workerId, startTime: Date.now() } as any);

    try {
      // Update job status to processing
      await this.updateJobStatus(job.id, 'processing', {
        started_at: new Date().toISOString(),
        worker_id: workerId,
        last_heartbeat: new Date().toISOString()
      });

      // Execute job based on type
      let result: any;
      switch (job.job_type) {
        case 'bulk_enrichment':
          result = await this.executeBulkEnrichment(job);
          break;
        case 'company_extraction':
          result = await this.executeCompanyExtraction(job);
          break;
        case 'deduplication_scan':
          result = await this.executeDeduplicationScan(job);
          break;
        default:
          throw new Error(`Unknown job type: ${job.job_type}`);
      }

      // Mark job as completed
      await this.updateJobStatus(job.id, 'completed', {
        completed_at: new Date().toISOString(),
        processed_items: result.processed,
        failed_items: result.failed
      });

      // Emit completion event
      this.emitJobComplete(job.id, result);

      logger.info('Job completed successfully', {
        jobId: job.id,
        jobType: job.job_type,
        processed: result.processed,
        failed: result.failed
      });

    } catch (error) {
      await this.handleJobFailure(job, error as Error);
    } finally {
      this.workers.delete(job.id);
    }
  }

  private async executeBulkEnrichment(job: EnrichmentJob): Promise<any> {
    const { companyIds = [], batchSize = 5 } = job.payload;
    const results = { processed: 0, failed: 0, enriched: 0 };

    // Process in batches
    for (let i = 0; i < companyIds.length; i += batchSize) {
      const batch = companyIds.slice(i, i + batchSize);
      
      // Check if job was cancelled
      if (await this.isJobCancelled(job.id)) {
        break;
      }

      // Rate limiting check
      await this.checkRateLimit('default');

      // Process batch
      for (const companyId of batch) {
        try {
          if (this.enhancementService) {
            const result = await this.enhancementService.enhanceCompany(companyId);
            if (result.success) {
              results.enriched++;
            }
          }
          results.processed++;
        } catch (error) {
          results.failed++;
          logger.warn('Company enrichment failed', { companyId, error });
        }

        // Update progress
        await this.updateJobProgress(job.id, results.processed, results.failed);
        this.emitProgress(job.id);

        // Small delay to prevent overwhelming the system
        await this.sleep(100);
      }

      // Heartbeat update
      await this.updateHeartbeat(job.id);
    }

    return results;
  }

  private async executeCompanyExtraction(job: EnrichmentJob): Promise<any> {
    // This would integrate with CompanyExtractionService
    // For now, return placeholder results
    const { contactIds = [] } = job.payload;
    const results = { processed: contactIds.length, failed: 0, companiesCreated: 0 };
    
    // Placeholder implementation
    logger.info('Company extraction job executed', { contactCount: contactIds.length });
    
    return results;
  }

  private async executeDeduplicationScan(job: EnrichmentJob): Promise<any> {
    const { companyIds = [], batchSize = 50 } = job.payload;
    const results = { processed: 0, failed: 0, duplicatesFound: 0 };

    // Process in batches for deduplication
    for (let i = 0; i < companyIds.length; i += batchSize) {
      const batch = companyIds.slice(i, i + batchSize);
      
      if (await this.isJobCancelled(job.id)) break;

      for (const companyId of batch) {
        try {
          if (this.deduplicationService) {
            // Get company data
            const companyEntity = await this.db.dbGet(
              'SELECT * FROM entities WHERE id = ? AND type = \'company\'',
              [companyId]
            );
            
            if (companyEntity) {
              const company = this.companyEntityHelper['entityToCompany'](companyEntity);
              if (company) {
                const duplicatesResult = await this.deduplicationService.findPotentialDuplicates(company, {
                  threshold: 0.8,
                  maxResults: 5
                });
                
                if (duplicatesResult.success && duplicatesResult.data && duplicatesResult.data.length > 0) {
                  results.duplicatesFound += duplicatesResult.data.length;
                }
              }
            }
          }
          results.processed++;
        } catch (error) {
          results.failed++;
          logger.warn('Deduplication scan failed for company', { companyId, error });
        }

        await this.updateJobProgress(job.id, results.processed, results.failed);
        await this.sleep(50); // Smaller delay for lighter operation
      }

      await this.updateHeartbeat(job.id);
    }

    return results;
  }

  private async handleJobFailure(job: EnrichmentJob, error: Error): Promise<void> {
    job.retry_count++;

    if (job.retry_count < job.max_retries) {
      // Schedule retry with exponential backoff
      const delayMs = Math.min(1000 * Math.pow(2, job.retry_count), 60000);
      
      setTimeout(async () => {
        await this.updateJobStatus(job.id, 'queued', {
          retry_count: job.retry_count,
          error_message: error.message
        });
        this.triggerProcessing();
      }, delayMs);

      logger.info('Job scheduled for retry', {
        jobId: job.id,
        retryCount: job.retry_count,
        delayMs
      });
    } else {
      await this.updateJobStatus(job.id, 'failed', {
        completed_at: new Date().toISOString(),
        error_message: error.message
      });

      logger.error('Job failed after max retries', {
        jobId: job.id,
        error: error.message
      });
    }
  }

  // ==================== Private Helper Methods ====================

  private async insertJob(job: Partial<EnrichmentJob>): Promise<void> {
    await this.db.dbRun(
      `INSERT INTO enrichment_queue 
       (id, job_type, payload, priority, status, total_items, processed_items, 
        failed_items, retry_count, max_retries, webhook_url, callback_channel, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        job.id,
        job.job_type,
        JSON.stringify(job.payload),
        job.priority,
        job.status,
        job.total_items,
        job.processed_items,
        job.failed_items,
        job.retry_count,
        job.max_retries,
        job.webhook_url,
        job.callback_channel,
        job.created_at,
        job.updated_at
      ]
    );
  }

  private async updateJobStatus(
    jobId: string,
    status: EnrichmentJob['status'],
    updates: Partial<EnrichmentJob> = {}
  ): Promise<void> {
    const updateFields = ['status = ?', 'updated_at = ?'];
    const updateValues = [status, new Date().toISOString()];

    for (const [key, value] of Object.entries(updates)) {
      updateFields.push(`${key} = ?`);
      // Convert value to appropriate type for database
      const dbValue = typeof value === 'object' && value !== null 
        ? JSON.stringify(value) 
        : String(value);
      updateValues.push(dbValue);
    }

    await this.db.dbRun(
      `UPDATE enrichment_queue SET ${updateFields.join(', ')} WHERE id = ?`,
      [...updateValues, jobId]
    );
  }

  private async updateJobProgress(jobId: string, processed: number, failed: number): Promise<void> {
    await this.updateJobStatus(jobId, 'processing', {
      processed_items: processed,
      failed_items: failed
    });
  }

  private async updateHeartbeat(jobId: string): Promise<void> {
    await this.db.dbRun(
      'UPDATE enrichment_queue SET last_heartbeat = ? WHERE id = ?',
      [new Date().toISOString(), jobId]
    );
  }

  private async isJobCancelled(jobId: string): Promise<boolean> {
    const job = await this.db.dbGet(
      'SELECT status FROM enrichment_queue WHERE id = ?',
      [jobId]
    );
    return job?.status === 'cancelled';
  }

  private async checkRateLimit(type: string): Promise<void> {
    const limit = this.rateLimits.get(type);
    if (!limit) return;

    const now = Date.now();
    
    // Clean old requests
    limit.requests = limit.requests.filter(req => 
      now - req.timestamp < limit.windowMs
    );

    // Check if we're at the limit
    if (limit.requests.length >= limit.maxRequests) {
      const oldestRequest = Math.min(...limit.requests.map(r => r.timestamp));
      const waitTime = limit.windowMs - (now - oldestRequest);
      await this.sleep(waitTime);
    }

    // Add current request
    limit.requests.push({ timestamp: now, source: type });
  }

  private triggerProcessing(): void {
    // Trigger immediate processing check
    setTimeout(() => {
      if (!this.isProcessing) {
        this.processQueue();
      }
    }, 100);
  }

  private async cleanupStaleJobs(): Promise<void> {
    if (!this.db || typeof this.db.dbRun !== 'function') {
      logger.warn('Database service not available for stale job cleanup');
      return;
    }

    // Mark jobs as failed if they've been processing for too long without heartbeat
    const staleThreshold = 10 * 60 * 1000; // 10 minutes
    const cutoff = new Date(Date.now() - staleThreshold).toISOString();

    await this.db.dbRun(
      `UPDATE enrichment_queue
       SET status = 'failed', error_message = 'Job stale - no heartbeat', updated_at = ?
       WHERE status = 'processing'
       AND (last_heartbeat IS NULL OR last_heartbeat < ?)`,
      [new Date().toISOString(), cutoff]
    );
  }

  private async cancelAllRunningJobs(): Promise<void> {
    if (!this.db || typeof this.db.dbRun !== 'function') {
      logger.warn('Database service not available for job cancellation');
      return;
    }

    await this.db.dbRun(
      `UPDATE enrichment_queue
       SET status = 'cancelled', updated_at = ?
       WHERE status IN ('queued', 'processing')`,
      [new Date().toISOString()]
    );
  }

  private emitProgress(jobId: string): void {
    // Emit progress event for UI updates
    this.getJobStatus(jobId).then(result => {
      if (result.success && result.data) {
        this.eventEmitter.emit('progress', result.data);
      }
    });
  }

  private emitJobComplete(jobId: string, result: any): void {
    const jobResult: JobResult = {
      jobId,
      status: 'completed',
      summary: {
        totalProcessed: result.processed || 0,
        successful: result.processed - (result.failed || 0),
        failed: result.failed || 0,
        companiesEnriched: result.enriched || 0,
        duplicatesFound: result.duplicatesFound || 0,
        relationshipsCreated: result.relationshipsCreated || 0
      },
      errors: [],
      processingTime: Date.now() - (this.workers.get(jobId)?.startTime || Date.now())
    };

    this.eventEmitter.emit('complete', jobResult);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

interface Worker {
  id: string;
  startTime: number;
}