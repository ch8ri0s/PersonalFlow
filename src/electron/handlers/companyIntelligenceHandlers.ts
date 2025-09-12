import { ipcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { logger } from '../../utils/logger';
import { createSuccessResult, createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import DatabaseService from '../../services/database';
import { CompanyIntelligenceCoordinator } from '../../services/company/CompanyIntelligenceCoordinator';
import { CompanyEnrichmentQueue } from '../../services/company/CompanyEnrichmentQueue';
import { CompanyDeduplicationService } from '../../services/company/CompanyDeduplicationService';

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

    // Set up progress event forwarding to renderer
    if (enrichmentQueue) {
      enrichmentQueue.onProgress((progress) => {
        // Forward progress to all renderer windows
        const allWindows = require('electron').BrowserWindow.getAllWindows();
        allWindows.forEach((window) => {
          window.webContents.send('company-intelligence-progress', progress);
        });
      });

      enrichmentQueue.onJobComplete((result) => {
        // Forward completion to all renderer windows
        const allWindows = require('electron').BrowserWindow.getAllWindows();
        allWindows.forEach((window) => {
          window.webContents.send('company-intelligence-complete', result);
        });
      });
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
  ipcMain.handle(channel1, async (event: IpcMainInvokeEvent, { companyIds, options }: {
    companyIds: string[];
    options?: {
      priority?: number;
      batchSize?: number;
      includeDeduplication?: boolean;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueBulkEnrichment'
      );
    }

    // Validate input array
    if (!Array.isArray(companyIds) || companyIds.length === 0 || companyIds.length > 1000) {
      return createErrorResult(
        new Error('Invalid companyIds: must be an array with 1-1000 items'),
        IpcErrorCode.VALIDATION_ERROR,
        'company:enqueueBulkEnrichment'
      );
    }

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

  // ================= Contact Extraction Handlers =================
  
  const channel2 = 'company:enqueueContactExtraction';
  ipcMain.handle(channel2, async (event: IpcMainInvokeEvent, { contactIds, options }: {
    contactIds: string[];
    options?: {
      priority?: number;
      batchSize?: number;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueContactExtraction'
      );
    }

    // Validate input array
    if (!Array.isArray(contactIds) || contactIds.length === 0 || contactIds.length > 1000) {
      return createErrorResult(
        new Error('Invalid contactIds: must be an array with 1-1000 items'),
        IpcErrorCode.VALIDATION_ERROR,
        'company:enqueueContactExtraction'
      );
    }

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
          'company:enqueueContactExtraction'
        );
      }

      logger.info('Contact extraction job enqueued via IPC', {
        jobId: result.data,
        contactCount: contactIds.length
      });

      return createSuccessResult(result.data, 'Contact extraction job enqueued successfully');
    } catch (error) {
      return createErrorResult(error, IpcErrorCode.OPERATION_FAILED, 'company:enqueueContactExtraction');
    }
  });
  registeredEvents.push(channel2);

  // ================= Deduplication Handlers =================
  
  const channel3 = 'company:enqueueDeduplicationScan';
  ipcMain.handle(channel3, async (event: IpcMainInvokeEvent, { options }: {
    options?: {
      priority?: number;
      confidenceThreshold?: number;
      callbackChannel?: string;
      webhookUrl?: string;
    };
  }) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:enqueueDeduplicationScan'
      );
    }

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
  ipcMain.handle(channel4, async (event: IpcMainInvokeEvent, { jobId }: { jobId: string }) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:getJobProgress'
      );
    }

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
  ipcMain.handle(channel6, async (event: IpcMainInvokeEvent, { jobId }: { jobId: string }) => {
    if (!enrichmentQueue) {
      return createErrorResult(
        new Error('Enrichment queue not initialized'),
        IpcErrorCode.SERVICE_UNAVAILABLE,
        'company:cancelJob'
      );
    }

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