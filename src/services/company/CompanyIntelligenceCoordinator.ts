import { logger } from '../../utils/logger';
import DatabaseService from '../database';
import { BaseService } from '../BaseService';
import { ServiceResult } from '../../types/services';
import { withServiceErrorHandling as baseWithServiceErrorHandling, createErrorContext } from '../../utils/errorHandling';
import { CompanyExtractionService } from './CompanyExtractionService';
import { CompanyEnhancementService } from './CompanyEnhancementService';
import { CompanyDeduplicationService } from './CompanyDeduplicationService';
import { CompanyEnrichmentQueue } from './CompanyEnrichmentQueue';
import { EventEmitter } from 'events';

// Wrapper function that provides default context for company services
const withServiceErrorHandling = async <T>(
  operation: () => Promise<T>,
  operationName = 'coordinator_operation'
): Promise<{ success: boolean; data?: T; error?: string }> => {
  return baseWithServiceErrorHandling(
    operation,
    createErrorContext(operationName, 'CompanyIntelligenceCoordinator')
  );
};

export interface IntelligenceOperation {
  id: string;
  type: 'extraction' | 'enhancement' | 'deduplication' | 'comprehensive';
  source: 'manual_trigger' | 'contact_creation' | 'bulk_import' | 'webhook' | 'scheduled';
  target: {
    companyIds?: string[];
    contactIds?: string[];
    emailAddresses?: string[];
  };
  options: {
    priority?: number;
    batchSize?: number;
    includeDeduplication?: boolean;
    enableExternalData?: boolean;
    userConsent?: boolean;
  };
  progress: {
    total: number;
    processed: number;
    failed: number;
    percentage: number;
    currentPhase: string;
    estimatedTimeRemaining?: number;
  };
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  results?: {
    companiesExtracted?: number;
    companiesEnriched?: number;
    duplicatesFound?: number;
    relationshipsCreated?: number;
    errors?: string[];
  };
  webhook?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface WebhookPayload {
  operationId: string;
  type: 'progress' | 'complete' | 'error';
  data: {
    progress?: IntelligenceOperation['progress'];
    results?: IntelligenceOperation['results'];
    error?: string;
  };
  timestamp: string;
}

/**
 * CompanyIntelligenceCoordinator - Central orchestration for company intelligence operations
 * Integrates with existing workflows and provides unified interface for all company intelligence features
 */
export class CompanyIntelligenceCoordinator extends BaseService {
  private eventEmitter = new EventEmitter();
  private operations = new Map<string, IntelligenceOperation>();
  
  // Service dependencies
  private extractionService: CompanyExtractionService;
  private enhancementService: CompanyEnhancementService;
  private deduplicationService: CompanyDeduplicationService;
  private enrichmentQueue: CompanyEnrichmentQueue;

  constructor(db: DatabaseService) {
    super('CompanyIntelligenceCoordinator');
    
    // Initialize services
    this.extractionService = new CompanyExtractionService(db);
    this.enhancementService = new CompanyEnhancementService(db);
    this.deduplicationService = new CompanyDeduplicationService(db);
    this.enrichmentQueue = new CompanyEnrichmentQueue(db);
  }

  async initializeService(): Promise<void> {
    try {
      // Initialize all dependent services
      await this.extractionService.initialize();
      await this.enhancementService.initialize();
      await this.deduplicationService.initialize();
      await this.enrichmentQueue.initialize();

      // Set up queue event listeners
      this.enrichmentQueue.onProgress((progress) => {
        this.handleQueueProgress(progress);
      });

      this.enrichmentQueue.onJobComplete((result) => {
        this.handleQueueComplete(result);
      });

      logger.info('CompanyIntelligenceCoordinator initialized');
    } catch (error) {
      logger.error('Failed to initialize CompanyIntelligenceCoordinator', { error });
      throw error;
    }
  }

  async shutdownService(): Promise<void> {
    // Shutdown all services
    await this.extractionService.shutdown();
    await this.enhancementService.shutdown();
    await this.deduplicationService.shutdown();
    await this.enrichmentQueue.shutdown();

    logger.info('CompanyIntelligenceCoordinator shut down');
  }

  /**
   * Extract companies from email addresses (used in contact creation workflow)
   */
  async extractCompaniesFromEmails(
    emailAddresses: string[],
    options: {
      source?: IntelligenceOperation['source'];
      priority?: number;
      webhook?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const operationId = crypto.randomUUID();
      
      const operation: IntelligenceOperation = {
        id: operationId,
        type: 'extraction',
        source: options.source || 'manual_trigger',
        target: { emailAddresses },
        options: {
          priority: options.priority || 3,
          batchSize: 10,
          includeDeduplication: false
        },
        progress: {
          total: emailAddresses.length,
          processed: 0,
          failed: 0,
          percentage: 0,
          currentPhase: 'Starting extraction'
        },
        status: 'queued',
        webhook: options.webhook,
        createdAt: new Date().toISOString()
      };

      this.operations.set(operationId, operation);
      
      // Process extraction synchronously for contact workflow integration
      await this.executeExtraction(operation);

      return { success: true, data: operationId };
    });
  }

  /**
   * Trigger comprehensive company intelligence refresh
   */
  async triggerComprehensiveRefresh(
    options: {
      source?: IntelligenceOperation['source'];
      includeExtraction?: boolean;
      includeEnrichment?: boolean;
      includeDeduplication?: boolean;
      priority?: number;
      webhook?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const operationId = crypto.randomUUID();
      
      // Get all companies for processing
      const entities = await this.db.dbAll(
        'SELECT id FROM entities WHERE type = \'company\''
      );
      const companyIds = entities.map(e => e.id);

      // Get all contacts for potential extraction
      const contacts = await this.db.dbAll(
        'SELECT id FROM contacts'
      );
      const contactIds = contacts.map(c => c.id);

      const operation: IntelligenceOperation = {
        id: operationId,
        type: 'comprehensive',
        source: options.source || 'manual_trigger',
        target: { companyIds, contactIds },
        options: {
          priority: options.priority || 5,
          batchSize: 5,
          includeDeduplication: options.includeDeduplication !== false,
          enableExternalData: false // MVP: Local-first only
        },
        progress: {
          total: companyIds.length + (options.includeExtraction ? contactIds.length : 0),
          processed: 0,
          failed: 0,
          percentage: 0,
          currentPhase: 'Initializing comprehensive refresh'
        },
        status: 'queued',
        webhook: options.webhook,
        createdAt: new Date().toISOString()
      };

      this.operations.set(operationId, operation);

      // Queue the operation for background processing
      const jobId = await this.enqueueComprehensiveOperation(operation);
      
      logger.info('Comprehensive company intelligence refresh triggered', {
        operationId,
        jobId,
        companyCount: companyIds.length,
        contactCount: contactIds.length
      });

      return { success: true, data: operationId };
    });
  }

  /**
   * Trigger bulk company enrichment
   */
  async triggerBulkEnrichment(
    companyIds: string[],
    options: {
      source?: IntelligenceOperation['source'];
      priority?: number;
      includeDeduplication?: boolean;
      webhook?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const queueResult = await this.enrichmentQueue.enqueueBulkEnrichment(companyIds, {
        priority: options.priority || 5,
        batchSize: 5,
        includeDeduplication: options.includeDeduplication || false,
        webhookUrl: options.webhook
      });

      if (!queueResult.success || !queueResult.data) {
        throw new Error('Failed to enqueue bulk enrichment');
      }

      const operationId = crypto.randomUUID();
      const operation: IntelligenceOperation = {
        id: operationId,
        type: 'enhancement',
        source: options.source || 'manual_trigger',
        target: { companyIds },
        options: {
          priority: options.priority || 5,
          batchSize: 5,
          includeDeduplication: options.includeDeduplication || false
        },
        progress: {
          total: companyIds.length,
          processed: 0,
          failed: 0,
          percentage: 0,
          currentPhase: 'Queued for enrichment'
        },
        status: 'queued',
        webhook: options.webhook,
        createdAt: new Date().toISOString()
      };

      this.operations.set(operationId, operation);
      
      logger.info('Bulk enrichment triggered', {
        operationId,
        jobId: queueResult.data,
        companyCount: companyIds.length
      });

      return { success: true, data: operationId };
    });
  }

  /**
   * Trigger deduplication scan
   */
  async triggerDeduplicationScan(
    options: {
      source?: IntelligenceOperation['source'];
      confidenceThreshold?: number;
      webhook?: string;
    } = {}
  ): Promise<ServiceResult<string>> {
    return withServiceErrorHandling(async () => {
      const queueResult = await this.enrichmentQueue.enqueueDeduplicationScan({
        priority: 7,
        confidenceThreshold: options.confidenceThreshold || 0.8,
        webhookUrl: options.webhook
      });

      if (!queueResult.success || !queueResult.data) {
        throw new Error('Failed to enqueue deduplication scan');
      }

      const operationId = crypto.randomUUID();
      const operation: IntelligenceOperation = {
        id: operationId,
        type: 'deduplication',
        source: options.source || 'manual_trigger',
        target: {},
        options: {
          priority: 7
        },
        progress: {
          total: 0, // Will be updated when scan starts
          processed: 0,
          failed: 0,
          percentage: 0,
          currentPhase: 'Scanning for duplicates'
        },
        status: 'queued',
        webhook: options.webhook,
        createdAt: new Date().toISOString()
      };

      this.operations.set(operationId, operation);

      logger.info('Deduplication scan triggered', {
        operationId,
        jobId: queueResult.data
      });

      return { success: true, data: operationId };
    });
  }

  /**
   * Get operation status and progress
   */
  async getOperationStatus(operationId: string): Promise<ServiceResult<IntelligenceOperation>> {
    return withServiceErrorHandling(async () => {
      const operation = this.operations.get(operationId);
      if (!operation) {
        throw new Error(`Operation ${operationId} not found`);
      }

      return { success: true, data: operation };
    });
  }

  /**
   * Cancel an operation
   */
  async cancelOperation(operationId: string): Promise<ServiceResult<void>> {
    return withServiceErrorHandling(async () => {
      const operation = this.operations.get(operationId);
      if (!operation) {
        throw new Error(`Operation ${operationId} not found`);
      }

      if (operation.status === 'processing' || operation.status === 'queued') {
        operation.status = 'cancelled';
        operation.completedAt = new Date().toISOString();
        
        logger.info('Operation cancelled', { operationId });
      }

      return { success: true };
    });
  }

  /**
   * Get all active operations
   */
  async getActiveOperations(): Promise<ServiceResult<IntelligenceOperation[]>> {
    return withServiceErrorHandling(async () => {
      const active = Array.from(this.operations.values())
        .filter(op => op.status === 'queued' || op.status === 'processing')
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      return { success: true, data: active };
    });
  }

  /**
   * Integration point for StreamlinedContactWorkflow
   */
  async processContactForCompanyExtraction(
    contactId: string,
    emailAddress: string
  ): Promise<ServiceResult<{ companyId?: string; isNewCompany: boolean }>> {
    return withServiceErrorHandling(async () => {
      logger.info('Processing contact for company extraction', { contactId, emailAddress });

      // Extract company from email
      const extractionResult = await this.extractionService.extractFromEmail(emailAddress);
      
      if (!extractionResult.success || !extractionResult.data) {
        logger.info('No company extracted from email', { emailAddress });
        return { success: true, data: { isNewCompany: false } };
      }

      const company = extractionResult.data;
      
      // Check if this is a newly created company (within last minute)
      const isNewCompany = await this.isRecentlyCreated(company.id!, 60000);

      if (isNewCompany) {
        // Queue enrichment for new company
        await this.enrichmentQueue.enqueueBulkEnrichment([company.id!], {
          priority: 2, // High priority for new companies
          batchSize: 1
        });
        
        logger.info('New company queued for enrichment', { 
          companyId: company.id,
          companyName: company.name 
        });
      }

      return { 
        success: true, 
        data: { 
          companyId: company.id!,
          isNewCompany 
        } 
      };
    });
  }

  /**
   * Event listeners for UI integration
   */
  onOperationProgress(callback: (operation: IntelligenceOperation) => void): void {
    this.eventEmitter.on('progress', callback);
  }

  onOperationComplete(callback: (operation: IntelligenceOperation) => void): void {
    this.eventEmitter.on('complete', callback);
  }

  // ==================== Private Helper Methods ====================

  private async executeExtraction(operation: IntelligenceOperation): Promise<void> {
    try {
      operation.status = 'processing';
      operation.startedAt = new Date().toISOString();
      operation.progress.currentPhase = 'Extracting companies from emails';

      const { emailAddresses = [] } = operation.target;
      const results = {
        companiesExtracted: 0,
        relationshipsCreated: 0,
        errors: [] as string[]
      };

      for (let i = 0; i < emailAddresses.length; i++) {
        const email = emailAddresses[i];
        
        try {
          const extractionResult = await this.extractionService.extractFromEmail(email);
          
          if (extractionResult.success && extractionResult.data) {
            results.companiesExtracted++;
            
            // Create relationship if this is part of contact creation
            // This would be handled by the calling workflow
          }
        } catch (error) {
          results.errors.push(`${email}: ${error}`);
        }

        // Update progress
        operation.progress.processed = i + 1;
        operation.progress.percentage = Math.round(((i + 1) / emailAddresses.length) * 100);
        
        this.emitProgress(operation);
      }

      operation.status = 'completed';
      operation.completedAt = new Date().toISOString();
      operation.results = results;
      operation.progress.currentPhase = 'Extraction completed';

      this.emitComplete(operation);

    } catch (error) {
      operation.status = 'failed';
      operation.completedAt = new Date().toISOString();
      operation.results = { errors: [String(error)] };
      
      this.emitComplete(operation);
      logger.error('Extraction operation failed', { operationId: operation.id, error });
    }
  }

  private async enqueueComprehensiveOperation(operation: IntelligenceOperation): Promise<string> {
    const { companyIds = [], contactIds = [] } = operation.target;
    
    // For comprehensive refresh, we'll queue bulk enrichment
    // The queue will handle the actual processing
    const queueResult = await this.enrichmentQueue.enqueueBulkEnrichment(companyIds, {
      priority: operation.options.priority || 5,
      batchSize: operation.options.batchSize || 5,
      includeDeduplication: operation.options.includeDeduplication || false
    });

    if (!queueResult.success || !queueResult.data) {
      throw new Error('Failed to enqueue comprehensive operation');
    }

    return queueResult.data;
  }

  private handleQueueProgress(progress: any): void {
    // Find the operation associated with this queue job
    // This is a simplified mapping - in a real implementation, 
    // we'd maintain a mapping between queue jobs and operations
    
    logger.debug('Queue progress update', progress);
  }

  private handleQueueComplete(result: any): void {
    logger.debug('Queue job completed', result);
  }

  private async isRecentlyCreated(entityId: string, thresholdMs: number): Promise<boolean> {
    const entity = await this.db.dbGet(
      'SELECT created_at FROM entities WHERE id = ?',
      [entityId]
    );

    if (!entity) return false;

    const createdAt = new Date(entity.created_at).getTime();
    const now = Date.now();
    return (now - createdAt) < thresholdMs;
  }

  private emitProgress(operation: IntelligenceOperation): void {
    this.eventEmitter.emit('progress', operation);
    
    if (operation.webhook) {
      this.sendWebhook(operation.webhook, {
        operationId: operation.id,
        type: 'progress',
        data: { progress: operation.progress },
        timestamp: new Date().toISOString()
      });
    }
  }

  private emitComplete(operation: IntelligenceOperation): void {
    this.eventEmitter.emit('complete', operation);
    
    if (operation.webhook) {
      this.sendWebhook(operation.webhook, {
        operationId: operation.id,
        type: 'complete',
        data: { results: operation.results },
        timestamp: new Date().toISOString()
      });
    }
  }

  private async sendWebhook(url: string, payload: WebhookPayload): Promise<void> {
    try {
      // In a real implementation, this would make an HTTP POST request
      // For now, we'll just log the webhook payload
      logger.info('Webhook payload', { url, payload });
    } catch (error) {
      logger.error('Failed to send webhook', { url, error });
    }
  }
}

// Import crypto for UUID generation
import crypto from 'crypto';