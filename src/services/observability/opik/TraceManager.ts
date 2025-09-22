/**
 * Opik Trace Manager
 *
 * Handles trace creation, updating, and management with privacy-compliant
 * data sanitization and batch processing capabilities.
 */

import { logger } from '../../../utils/logger';
import {
  OpikTrace,
  TraceStatus,
  TraceMetrics,
  OpikClientError,
  OpikConfiguration
} from './types';
import { OpikClientManager } from './OpikClientManager';

export interface CreateTraceParams {
  name: string;
  input?: any;
  metadata?: Record<string, any>;
  tags?: string[];
}

export interface UpdateTraceParams {
  traceId: string;
  output?: any;
  endTime?: Date;
  metadata?: Record<string, any>;
  tags?: string[];
  status?: TraceStatus;
}

export interface LogFeedbackParams {
  traceId: string;
  score: number;
  name?: string;
  reason?: string;
}

export interface PendingTrace {
  id: string;
  data: any;
  timestamp: Date;
  retryCount: number;
}

/**
 * Manages traces with privacy-compliant data handling and batch processing
 */
export class OpikTraceManager {
  private clientManager: OpikClientManager;
  private pendingTraces: Map<string, PendingTrace> = new Map();
  private metrics: TraceMetrics = {
    totalTraces: 0,
    successfulTraces: 0,
    failedTraces: 0,
    averageResponseTime: 0,
    circuitBreakerTrips: 0
  };
  private config: OpikConfiguration;
  private sensitiveKeys = [
    'email', 'phone', 'ssn', 'credit_card', 'password', 'token',
    'api_key', 'secret', 'private_key', 'address', 'ip_address'
  ];

  constructor(clientManager: OpikClientManager, config: OpikConfiguration) {
    this.clientManager = clientManager;
    this.config = config;
  }

  /**
   * Create a new trace for LLM operations
   */
  async createTrace(params: CreateTraceParams): Promise<{ id: string } | null> {
    const { name, input, metadata, tags } = params;
    const startTime = Date.now();

    logger.debug('[OpikTraceManager] Creating trace', {
      name,
      inputSize: input ? JSON.stringify(input).length : 0,
      metadataKeys: metadata ? Object.keys(metadata) : [],
      tagsCount: tags?.length || 0
    });

    if (!this.clientManager.isReady()) {
      logger.warn('[OpikTraceManager] Cannot create trace - client not ready', { name });
      return null;
    }

    try {
      const traceId = await this.clientManager.executeWithProtection(async () => {
        // Sanitize input and metadata to remove PII
        const sanitizedInput = this.sanitizeObject(input);
        const sanitizedMetadata = this.sanitizeObject({
          ...metadata,
          service: 'PersonalFlow-CRM',
          version: process.env.npm_package_version || '1.0.5',
          timestamp: new Date().toISOString()
        });

        const trace = {
          name,
          input: sanitizedInput,
          startTime: new Date(),
          metadata: sanitizedMetadata,
          tags: ['personalflow-crm', ...(tags || [])]
        };

        const client = this.clientManager.getClient();
        if (!client) {
          throw new OpikClientError('Client not available');
        }

        const traceId = await client.trace(trace);

        // Update metrics
        this.metrics.totalTraces++;
        this.metrics.successfulTraces++;
        this.updateAverageResponseTime(Date.now() - startTime);

        logger.info('[OpikTraceManager] Trace created successfully', {
          traceId,
          name,
          responseTime: Date.now() - startTime
        });

        return traceId;
      });

      return { id: traceId };
    } catch (error) {
      this.metrics.totalTraces++;
      this.metrics.failedTraces++;

      logger.error('[OpikTraceManager] Failed to create trace', {
        name,
        error: error instanceof Error ? error.message : String(error),
        responseTime: Date.now() - startTime
      });

      // Check if it's a circuit breaker error
      if (error instanceof Error && error.message.includes('Circuit breaker')) {
        this.metrics.circuitBreakerTrips++;
      }

      return null; // Graceful degradation
    }
  }

  /**
   * Update an existing trace with output and completion data
   */
  async updateTrace(params: UpdateTraceParams): Promise<boolean> {
    const { traceId, output, endTime, metadata, tags, status } = params;
    const startTime = Date.now();

    logger.debug('[OpikTraceManager] Updating trace', {
      traceId,
      hasOutput: !!output,
      hasMetadata: !!metadata,
      status
    });

    if (!this.clientManager.isReady()) {
      logger.warn('[OpikTraceManager] Cannot update trace - client not ready', { traceId });
      return false;
    }

    try {
      await this.clientManager.executeWithProtection(async () => {
        const updateData: any = {};

        if (output !== undefined) {
          updateData.output = this.sanitizeObject(output);
        }

        if (endTime) {
          updateData.endTime = endTime;
        }

        if (metadata) {
          updateData.metadata = this.sanitizeObject(metadata);
        }

        if (tags) {
          updateData.tags = tags;
        }

        if (status) {
          updateData.status = status;
        }

        const client = this.clientManager.getClient();
        if (!client) {
          throw new OpikClientError('Client not available');
        }

        await client.updateTrace(traceId, updateData);

        logger.info('[OpikTraceManager] Trace updated successfully', {
          traceId,
          responseTime: Date.now() - startTime
        });
      });

      return true;
    } catch (error) {
      logger.error('[OpikTraceManager] Failed to update trace', {
        traceId,
        error: error instanceof Error ? error.message : String(error),
        responseTime: Date.now() - startTime
      });

      return false;
    }
  }

  /**
   * Log feedback score for a trace
   */
  async logFeedback(params: LogFeedbackParams): Promise<boolean> {
    const { traceId, score, name = 'quality', reason } = params;
    const startTime = Date.now();

    logger.debug('[OpikTraceManager] Logging feedback', {
      traceId,
      score,
      name,
      hasReason: !!reason
    });

    if (!this.clientManager.isReady()) {
      logger.warn('[OpikTraceManager] Cannot log feedback - client not ready', { traceId });
      return false;
    }

    try {
      await this.clientManager.executeWithProtection(async () => {
        const feedbackData = {
          name,
          value: score,
          reason: reason ? this.sanitizeString(reason) : undefined
        };

        const client = this.clientManager.getClient();
        if (!client) {
          throw new OpikClientError('Client not available');
        }

        await client.logFeedbackScore(traceId, feedbackData);

        logger.info('[OpikTraceManager] Feedback logged successfully', {
          traceId,
          score,
          name,
          responseTime: Date.now() - startTime
        });
      });

      return true;
    } catch (error) {
      logger.error('[OpikTraceManager] Failed to log feedback', {
        traceId,
        error: error instanceof Error ? error.message : String(error),
        responseTime: Date.now() - startTime
      });

      return false;
    }
  }

  /**
   * Flush all pending traces and operations
   */
  async flush(): Promise<void> {
    logger.debug('[OpikTraceManager] Flushing pending operations');

    try {
      await this.clientManager.flush();
      this.pendingTraces.clear();

      logger.info('[OpikTraceManager] Flush completed successfully');
    } catch (error) {
      logger.error('[OpikTraceManager] Failed to flush', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Get current trace metrics
   */
  getMetrics(): TraceMetrics {
    return { ...this.metrics };
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = {
      totalTraces: 0,
      successfulTraces: 0,
      failedTraces: 0,
      averageResponseTime: 0,
      circuitBreakerTrips: 0
    };
    logger.info('[OpikTraceManager] Metrics reset');
  }

  /**
   * Sanitize a string by removing or masking sensitive information
   */
  private sanitizeString(text: string): string {
    if (!text || typeof text !== 'string') {
      return text;
    }

    // Remove email addresses
    let sanitized = text.replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[EMAIL]');

    // Remove phone numbers (basic patterns)
    sanitized = sanitized.replace(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/g, '[PHONE]');

    // Remove potential credit card numbers
    sanitized = sanitized.replace(/\b\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{4}\b/g, '[CARD]');

    // Remove potential SSNs
    sanitized = sanitized.replace(/\b\d{3}-?\d{2}-?\d{4}\b/g, '[SSN]');

    // Remove API keys (common patterns)
    sanitized = sanitized.replace(/\b[A-Za-z0-9]{32,}\b/g, '[TOKEN]');

    return sanitized;
  }

  /**
   * Sanitize an object by removing or masking sensitive information
   */
  private sanitizeObject(obj: any): any {
    if (obj === null || obj === undefined) {
      return obj;
    }

    if (typeof obj === 'string') {
      return this.sanitizeString(obj);
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.sanitizeObject(item));
    }

    if (typeof obj === 'object') {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(obj)) {
        // Check if key is sensitive
        if (this.sensitiveKeys.some(sensitive =>
          key.toLowerCase().includes(sensitive.toLowerCase())
        )) {
          sanitized[key] = '[REDACTED]';
        } else if (typeof value === 'string') {
          sanitized[key] = this.sanitizeString(value);
        } else if (typeof value === 'object') {
          sanitized[key] = this.sanitizeObject(value);
        } else {
          sanitized[key] = value;
        }
      }
      return sanitized;
    }

    return obj;
  }

  /**
   * Update average response time with new measurement
   */
  private updateAverageResponseTime(responseTime: number): void {
    const totalResponses = this.metrics.successfulTraces;
    if (totalResponses === 1) {
      this.metrics.averageResponseTime = responseTime;
    } else {
      this.metrics.averageResponseTime =
        (this.metrics.averageResponseTime * (totalResponses - 1) + responseTime) / totalResponses;
    }
  }

  /**
   * Add sensitive key patterns for sanitization
   */
  addSensitiveKeys(keys: string[]): void {
    this.sensitiveKeys.push(...keys);
    logger.debug('[OpikTraceManager] Added sensitive keys', { newKeys: keys });
  }

  /**
   * Remove sensitive key patterns
   */
  removeSensitiveKeys(keys: string[]): void {
    this.sensitiveKeys = this.sensitiveKeys.filter(key => !keys.includes(key));
    logger.debug('[OpikTraceManager] Removed sensitive keys', { removedKeys: keys });
  }

  /**
   * Get current sensitive key patterns
   */
  getSensitiveKeys(): string[] {
    return [...this.sensitiveKeys];
  }
}