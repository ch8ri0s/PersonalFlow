import { ipcMain, IpcMainInvokeEvent, BrowserWindow } from 'electron';
import { z } from 'zod';
import { logger } from '../../utils/logger';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import DatabaseService from '../../services/database';
import { CompanyIntelligenceCoordinator } from '../../services/company/CompanyIntelligenceCoordinator';
import { CompanyEnrichmentQueue } from '../../services/company/CompanyEnrichmentQueue';
import { CompanyDeduplicationService } from '../../services/company/CompanyDeduplicationService';

// Validation schemas for input sanitization
const BulkEnrichmentSchema = z.object({
  companyIds: z.array(z.string().uuid()).min(1).max(1000),
  options: z.object({
    priority: z.number().min(1).max(10).optional(),
    batchSize: z.number().min(1).max(100).optional(),
    includeDeduplication: z.boolean().optional(),
    callbackChannel: z.string().max(100).optional(),
    webhookUrl: z.string().url().optional()
  }).optional()
});

const ContactExtractionSchema = z.object({
  contactIds: z.array(z.string().uuid()).min(1).max(1000),
  options: z.object({
    priority: z.number().min(1).max(10).optional(),
    batchSize: z.number().min(1).max(100).optional(),
    callbackChannel: z.string().max(100).optional(),
    webhookUrl: z.string().url().optional()
  }).optional()
});

const DeduplicationScanSchema = z.object({
  options: z.object({
    priority: z.number().min(1).max(10).optional(),
    confidenceThreshold: z.number().min(0).max(1).optional(),
    callbackChannel: z.string().max(100).optional(),
    webhookUrl: z.string().url().optional()
  }).optional()
});

const JobIdSchema = z.object({
  jobId: z.string().uuid()
});

let registeredEvents: string[] = [];
let intelligenceCoordinator: CompanyIntelligenceCoordinator | null = null;
let enrichmentQueue: CompanyEnrichmentQueue | null = null;
let deduplicationService: CompanyDeduplicationService | null = null;

/**
 * Initialize company intelligence services and handlers
 */
export async function initializeCompanyIntelligenceHandlers(db: DatabaseService): Promise<void> {
  try {
    // Initialize services
    intelligenceCoordinator = new CompanyIntelligenceCoordinator(db);
    await intelligenceCoordinator.initialize();

    enrichmentQueue = new CompanyEnrichmentQueue(db);
    await enrichmentQueue.initialize();

    deduplicationService = new CompanyDeduplicationService(db);
    await deduplicationService.initialize();

    // Set up progress event forwarding to renderer with security
    if (enrichmentQueue) {
      // Store job-to-window mappings for secure routing
      const jobToWindowMap = new Map<string, number>();
      
      enrichmentQueue.onProgress((progress) => {
        // Only send to the window that initiated the job
        const windowId = jobToWindowMap.get(progress.jobId);
        if (windowId) {
          const targetWindow = BrowserWindow.fromId(windowId);
          if (targetWindow && !targetWindow.isDestroyed()) {
            // Sanitize progress data before sending
            const sanitizedProgress = {
              jobId: progress.jobId,
              status: progress.status,
              percentage: progress.percentage,
              total: progress.total,
              processed: progress.processed,
              failed: progress.failed,
              // Exclude sensitive company data
            };
            targetWindow.webContents.send('company-intelligence-progress', sanitizedProgress);
          }
        }
      });

      enrichmentQueue.onJobComplete((result) => {
        // Only send to the window that initiated the job
        const windowId = jobToWindowMap.get(result.jobId);
        if (windowId) {
          const targetWindow = BrowserWindow.fromId(windowId);
          if (targetWindow && !targetWindow.isDestroyed()) {
            // Sanitize result data before sending
            const sanitizedResult = {
              jobId: result.jobId,
              status: result.status,
              summary: result.summary,
              // Exclude sensitive company details
            };
            targetWindow.webContents.send('company-intelligence-complete', sanitizedResult);
            // Clean up mapping after completion
            jobToWindowMap.delete(result.jobId);
          }
        }
      });
      
      // Export for use in handlers to register job-window mappings
      (enrichmentQueue as any).__jobToWindowMap = jobToWindowMap;
    }

    // Register IPC handlers
    await registerHandlers();
    
    logger.info('Company intelligence handlers initialized successfully');
  } catch (error) {
    logger.error('Failed to initialize company intelligence handlers', { error });
    throw error;
  }
}

/**
 * Clean up handlers and services
 */
export async function cleanupCompanyIntelligenceHandlers(): Promise<void> {
  // Remove all registered event handlers
  registeredEvents.forEach(channel => {
    ipcMain.removeAllListeners(channel);
  });
  registeredEvents = [];

  // Shutdown services
  if (intelligenceCoordinator) {
    await intelligenceCoordinator.shutdown();
    intelligenceCoordinator = null;
  }

  if (enrichmentQueue) {
    await enrichmentQueue.shutdown();
    enrichmentQueue = null;
  }

  if (deduplicationService) {
    await deduplicationService.shutdown();
    deduplicationService = null;
  }

  logger.info('Company intelligence handlers cleaned up');
}

/**
 * Register all company intelligence IPC handlers
 */
async function registerHandlers(): Promise<void> {
  // ================= Bulk Enrichment Handlers =================
  
  const channel1 = 'company:enqueueBulkEnrichment';
  ipcMain.handle(channel1, async (event: IpcMainInvokeEvent, data: unknown) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueBulkEnrichment'
      );
    }

    // Validate and sanitize input with Zod
    const validationResult = BulkEnrichmentSchema.safeParse(data);
    if (!validationResult.success) {
      return createErrorResult(
        new Error(`Invalid input: ${validationResult.error.issues.map(e => e.message).join(', ')}`),
        IpcErrorCode.VALIDATION_ERROR,
        'company:enqueueBulkEnrichment'
      );
    }

    const { companyIds, options } = validationResult.data;

    try {
      const result = await enrichmentQueue.enqueueBulkEnrichment(companyIds, {
        priority: options?.priority,
        batchSize: options?.batchSize,
        includeDeduplication: options?.includeDeduplication,
        callbackChannel: options?.callbackChannel,
        webhookUrl: options?.webhookUrl
      });

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to enqueue bulk enrichment'),
          IpcErrorCode.OPERATION_FAILED,
          'company:enqueueBulkEnrichment'
        );
      }

      // Register job-to-window mapping for secure routing
      const jobToWindowMap = (enrichmentQueue as any).__jobToWindowMap;
      if (jobToWindowMap && event.sender) {
        const windowId = BrowserWindow.fromWebContents(event.sender)?.id;
        if (windowId) {
          jobToWindowMap.set(result.data, windowId);
        }
      }

      logger.info('Bulk enrichment job enqueued via IPC', {
        jobId: result.data,
        companyCount: companyIds.length
      });

      return createSuccessResult(result.data, 'Bulk enrichment job enqueued successfully');
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueBulkEnrichment');
    }
  });
  registeredEvents.push(channel1);

  // ================= Company Extraction from Contacts Handlers =================

  const channel2 = 'company:enqueueCompanyExtraction';
  ipcMain.handle(channel2, async (event: IpcMainInvokeEvent, data: unknown) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueCompanyExtraction'
      );
    }

    // Validate and sanitize input with Zod
    const validationResult = ContactExtractionSchema.safeParse(data);
    if (!validationResult.success) {
      return createErrorResult(
        new Error(`Invalid input: ${validationResult.error.issues.map(e => e.message).join(', ')}`),
        IpcErrorCode.VALIDATION_ERROR,
        'company:enqueueCompanyExtraction'
      );
    }

    const { contactIds, options } = validationResult.data;

    try {
      const result = await enrichmentQueue.enqueueCompanyExtraction(contactIds, {
        priority: options?.priority,
        batchSize: options?.batchSize,
        callbackChannel: options?.callbackChannel,
        webhookUrl: options?.webhookUrl
      });

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to enqueue contact extraction'),
          IpcErrorCode.OPERATION_FAILED,
          'company:enqueueCompanyExtraction'
        );
      }

      // Register job-to-window mapping for secure routing
      const jobToWindowMap = (enrichmentQueue as any).__jobToWindowMap;
      if (jobToWindowMap && event.sender) {
        const windowId = BrowserWindow.fromWebContents(event.sender)?.id;
        if (windowId) {
          jobToWindowMap.set(result.data, windowId);
        }
      }

      logger.info('Contact extraction job enqueued via IPC', {
        jobId: result.data,
        contactCount: contactIds.length
      });

      return createSuccessResult(result.data, 'Contact extraction job enqueued successfully');
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueCompanyExtraction');
    }
  });
  registeredEvents.push(channel2);

  // ================= Deduplication Handlers =================
  
  const channel3 = 'company:enqueueDeduplicationScan';
  ipcMain.handle(channel3, async (event: IpcMainInvokeEvent, data: unknown) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueDeduplicationScan'
      );
    }

    // Validate and sanitize input with Zod
    const validationResult = DeduplicationScanSchema.safeParse(data);
    if (!validationResult.success) {
      return createErrorResult(
        new Error(`Invalid input: ${validationResult.error.issues.map(e => e.message).join(', ')}`),
        IpcErrorCode.VALIDATION_ERROR,
        'company:enqueueDeduplicationScan'
      );
    }

    const { options } = validationResult.data;

    try {
      const result = await enrichmentQueue.enqueueDeduplicationScan({
        priority: options?.priority,
        confidenceThreshold: options?.confidenceThreshold,
        callbackChannel: options?.callbackChannel,
        webhookUrl: options?.webhookUrl
      });

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to enqueue deduplication scan'),
          IpcErrorCode.OPERATION_FAILED,
          'company:enqueueDeduplicationScan'
        );
      }

      // Register job-to-window mapping for secure routing
      const jobToWindowMap = (enrichmentQueue as any).__jobToWindowMap;
      if (jobToWindowMap && event.sender) {
        const windowId = BrowserWindow.fromWebContents(event.sender)?.id;
        if (windowId) {
          jobToWindowMap.set(result.data, windowId);
        }
      }

      logger.info('Deduplication scan job enqueued via IPC', {
        jobId: result.data
      });

      return createSuccessResult(result.data, 'Deduplication scan job enqueued successfully');
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueDeduplicationScan');
    }
  });
  registeredEvents.push(channel3);

  // ================= Job Status Handlers =================

  const channel4 = 'company:getJobProgress';
  ipcMain.handle(channel4, async (event: IpcMainInvokeEvent, data: unknown) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:getJobProgress'
      );
    }

    // Validate jobId with Zod
    const validationResult = JobIdSchema.safeParse(data);
    if (!validationResult.success) {
      return createErrorResult(
        new Error(`Invalid input: ${validationResult.error.issues.map(e => e.message).join(', ')}`),
        IpcErrorCode.VALIDATION_ERROR,
        'company:getJobProgress'
      );
    }

    const { jobId } = validationResult.data;

    try {
      const result = await enrichmentQueue.getJobProgress(jobId);

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to get job progress'),
          IpcErrorCode.OPERATION_FAILED,
          'company:getJobProgress'
        );
      }

      return createSuccessResult(result.data);
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:getJobProgress');
    }
  });
  registeredEvents.push(channel4);

  const channel5 = 'company:getActiveJobs';
  ipcMain.handle(channel5, async (event: IpcMainInvokeEvent) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:getActiveJobs'
      );
    }

    try {
      const result = await enrichmentQueue.getActiveJobs();

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to get active jobs'),
          IpcErrorCode.OPERATION_FAILED,
          'company:getActiveJobs'
        );
      }

      return createSuccessResult(result.data);
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:getActiveJobs');
    }
  });
  registeredEvents.push(channel5);

  const channel6 = 'company:cancelJob';
  ipcMain.handle(channel6, async (event: IpcMainInvokeEvent, data: unknown) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:cancelJob'
      );
    }

    // Validate jobId with Zod
    const validationResult = JobIdSchema.safeParse(data);
    if (!validationResult.success) {
      return createErrorResult(
        new Error(`Invalid input: ${validationResult.error.issues.map(e => e.message).join(', ')}`),
        IpcErrorCode.VALIDATION_ERROR,
        'company:cancelJob'
      );
    }

    const { jobId } = validationResult.data;

    try {
      const result = await enrichmentQueue.cancelJob(jobId);

      if (!result.success) {
        return createErrorResult(
          new Error(result.error || 'Failed to cancel job'),
          IpcErrorCode.OPERATION_FAILED,
          'company:cancelJob'
        );
      }

      logger.info('Job cancelled via IPC', { jobId });

      return createSuccessResult(undefined, 'Job cancelled successfully');
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:cancelJob');
    }
  });
  registeredEvents.push(channel6);

  logger.info('Company intelligence IPC handlers registered successfully', {
    handlerCount: registeredEvents.length
  });
}