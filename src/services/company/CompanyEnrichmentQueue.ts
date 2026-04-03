// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyEnrichmentQueue - LEGACY STUB FOR TEST COMPATIBILITY
 *
 * WARNING: This is a stub implementation to support legacy tests.
 * The actual PersonalFlow architecture uses Knowledge Graph entities,
 * not standalone company services.
 *
 * For production code, use:
 * - AIWorkflowService for AI workflow orchestration
 * - BulkImportService for bulk operations
 *
 * DO NOT use this service in production code.
 */

import type { DatabaseService } from '../database';

export interface EnrichmentJob {
  id: string;
  job_type: 'bulk_enrichment' | 'company_extraction' | 'deduplication_scan';
  status: 'queued' | 'processing' | 'completed' | 'failed';
  total_items: number;
  processed_items: number;
  failed_items: number;
  priority: number;
  payload: any;
  webhook_url?: string;
  max_retries: number;
  current_retry: number;
  created_at: string;
  updated_at: string;
  completed_at?: string;
}

export interface JobProgress {
  jobId: string;
  status: string;
  progress: number;
  totalItems: number;
  processedItems: number;
  failedItems: number;
  estimatedTimeRemaining?: number;
}

export interface EnrichmentOptions {
  priority?: number;
  batchSize?: number;
  includeDeduplication?: boolean;
  webhookUrl?: string;
  maxRetries?: number;
}

export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Stub implementation for legacy test compatibility
 */
export class CompanyEnrichmentQueue {
  private initialized = false;
  private jobs: Map<string, EnrichmentJob> = new Map();

  constructor(private db: DatabaseService) {}

  /**
   * Initialize the queue service
   */
  async initialize(): Promise<void> {
    this.initialized = true;
    this.jobs.clear();
  }

  /**
   * Shutdown the queue service
   */
  async shutdown(): Promise<void> {
    this.initialized = false;
    this.jobs.clear();
  }

  /**
   * Enqueue bulk enrichment job
   * @deprecated Use BulkImportService instead
   */
  async enqueueBulkEnrichment(
    companyIds: string[],
    options?: EnrichmentOptions
  ): Promise<ServiceResult<string>> {
    if (!this.initialized) {
      return this.createErrorResult('Service not initialized');
    }

    try {
      const job = this.createJob('bulk_enrichment', companyIds.length, options);
      job.payload = {
        companyIds,
        batchSize: options?.batchSize,
        includeDeduplication: options?.includeDeduplication,
      };

      this.jobs.set(job.id, job);
      return this.createSuccessResult(job.id);
    } catch (error) {
      return this.createErrorResult(
        error instanceof Error ? error.message : 'Unknown error'
      );
    }
  }

  /**
   * Enqueue company extraction job
   * @deprecated Use AIWorkflowService instead
   */
  async enqueueCompanyExtraction(
    contactIds: string[],
    options?: EnrichmentOptions
  ): Promise<ServiceResult<string>> {
    if (!this.initialized) {
      return this.createErrorResult('Service not initialized');
    }

    try {
      const job = this.createJob(
        'company_extraction',
        contactIds.length,
        options
      );
      job.payload = {
        contactIds,
        batchSize: options?.batchSize,
      };

      this.jobs.set(job.id, job);
      return this.createSuccessResult(job.id);
    } catch (error) {
      return this.createErrorResult(
        error instanceof Error ? error.message : 'Unknown error'
      );
    }
  }

  /**
   * Enqueue deduplication scan job
   * @deprecated Use DeduplicationService instead
   */
  async enqueueDeduplicationScan(
    options?: EnrichmentOptions
  ): Promise<ServiceResult<string>> {
    if (!this.initialized) {
      return this.createErrorResult('Service not initialized');
    }

    try {
      const job = this.createJob('deduplication_scan', 0, options);
      job.payload = {
        batchSize: options?.batchSize,
      };

      this.jobs.set(job.id, job);
      return this.createSuccessResult(job.id);
    } catch (error) {
      return this.createErrorResult(
        error instanceof Error ? error.message : 'Unknown error'
      );
    }
  }

  /**
   * Get job status
   */
  async getJobStatus(jobId: string): Promise<ServiceResult<JobProgress>> {
    if (!this.initialized) {
      return {
        success: false,
        error: 'Service not initialized',
      };
    }

    const job = this.jobs.get(jobId);
    if (!job) {
      return {
        success: false,
        error: `Job not found: ${jobId}`,
      };
    }

    const progress: JobProgress = {
      jobId: job.id,
      status: job.status,
      progress: job.total_items > 0 ? job.processed_items / job.total_items : 0,
      totalItems: job.total_items,
      processedItems: job.processed_items,
      failedItems: job.failed_items,
    };

    return {
      success: true,
      data: progress,
    };
  }

  /**
   * Cancel a job
   */
  async cancelJob(jobId: string): Promise<ServiceResult<void>> {
    if (!this.initialized) {
      return {
        success: false,
        error: 'Service not initialized',
      };
    }

    const job = this.jobs.get(jobId);
    if (!job) {
      return {
        success: false,
        error: `Job not found: ${jobId}`,
      };
    }

    if (job.status === 'completed') {
      return {
        success: false,
        error: 'Cannot cancel completed job',
      };
    }

    this.jobs.delete(jobId);

    return {
      success: true,
    };
  }

  /**
   * Get all jobs
   */
  async getAllJobs(): Promise<ServiceResult<EnrichmentJob[]>> {
    if (!this.initialized) {
      return this.createErrorResult('Service not initialized');
    }

    return this.createSuccessResult(Array.from(this.jobs.values()));
  }

  /**
   * Create a new job with common properties
   */
  private createJob(
    jobType: 'bulk_enrichment' | 'company_extraction' | 'deduplication_scan',
    totalItems: number,
    options?: EnrichmentOptions
  ): EnrichmentJob {
    const jobId = `job-${Date.now()}-${Math.random().toString(36).substring(7)}`;
    return {
      id: jobId,
      job_type: jobType,
      status: 'queued',
      total_items: totalItems,
      processed_items: 0,
      failed_items: 0,
      priority: options?.priority || 1,
      payload: {},
      webhook_url: options?.webhookUrl,
      max_retries: options?.maxRetries || 3,
      current_retry: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }

  /**
   * Create success result
   */
  private createSuccessResult<T>(data: T): ServiceResult<T> {
    return {
      success: true,
      data,
    };
  }

  /**
   * Create error result
   */
  private createErrorResult(error: string): ServiceResult<never> {
    return {
      success: false,
      error,
    };
  }
}
