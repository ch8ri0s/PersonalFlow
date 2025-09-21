/**
 * AI Audit Logger Module
 *
 * Provides comprehensive audit logging for cloud AI API calls
 * Tracks API usage, costs, and security events
 */

import { logger } from '../../utils/logger';
import { AIProvider, AIResponse, TokenUsage } from './types';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Audit log entry structure
 */
export interface AIAuditLogEntry {
  timestamp: string;
  provider: AIProvider;
  operation: string;
  model?: string;
  requestId?: string;
  userId?: string;
  feature?: string;
  promptLength?: number;
  responseLength?: number;
  tokenUsage?: TokenUsage;
  cost?: number;
  latencyMs?: number;
  success: boolean;
  error?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, any>;
}

/**
 * Audit logger configuration
 */
export interface AIAuditConfig {
  enabled: boolean;
  logToFile: boolean;
  logDirectory?: string;
  includePrompts: boolean;
  includeResponses: boolean;
  rotationInterval?: 'daily' | 'weekly' | 'monthly';
  maxLogSize?: number; // in MB
}

/**
 * Default audit configuration
 */
const DEFAULT_AUDIT_CONFIG: AIAuditConfig = {
  enabled: true,
  logToFile: true,
  logDirectory: '.logs/ai-audit',
  includePrompts: false, // Don't log prompts by default for privacy
  includeResponses: false, // Don't log responses by default for privacy
  rotationInterval: 'daily',
  maxLogSize: 100, // 100MB
};

/**
 * AI Audit Logger for tracking cloud API calls
 */
export class AIAuditLogger {
  private config: AIAuditConfig;
  private currentLogFile?: string;
  private logBuffer: AIAuditLogEntry[] = [];
  private flushTimer?: NodeJS.Timeout;

  constructor(config?: Partial<AIAuditConfig>) {
    this.config = { ...DEFAULT_AUDIT_CONFIG, ...config };
    this.initializeAuditLog();
  }

  /**
   * Initialize audit log file
   */
  private async initializeAuditLog(): Promise<void> {
    if (!this.config.logToFile || !this.config.logDirectory) {
      return;
    }

    try {
      // Create log directory if it doesn't exist
      await fs.mkdir(this.config.logDirectory, { recursive: true });

      // Generate log file name based on rotation interval
      this.currentLogFile = this.getLogFileName();

      // Start flush timer
      this.startFlushTimer();
    } catch (error) {
      logger.error('[AIAuditLogger] Failed to initialize audit log', { error });
    }
  }

  /**
   * Generate log file name based on rotation interval
   */
  private getLogFileName(): string {
    const now = new Date();
    const prefix = 'ai-audit';

    switch (this.config.rotationInterval) {
      case 'daily':
        return path.join(
          this.config.logDirectory!,
          `${prefix}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.jsonl`
        );
      case 'weekly':
        const weekNumber = this.getWeekNumber(now);
        return path.join(
          this.config.logDirectory!,
          `${prefix}-${now.getFullYear()}-W${String(weekNumber).padStart(2, '0')}.jsonl`
        );
      case 'monthly':
        return path.join(
          this.config.logDirectory!,
          `${prefix}-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}.jsonl`
        );
      default:
        return path.join(this.config.logDirectory!, `${prefix}.jsonl`);
    }
  }

  /**
   * Get week number for a date
   */
  private getWeekNumber(date: Date): number {
    const firstDayOfYear = new Date(date.getFullYear(), 0, 1);
    const pastDaysOfYear = (date.getTime() - firstDayOfYear.getTime()) / 86400000;
    return Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
  }

  /**
   * Start flush timer to periodically write buffered logs
   */
  private startFlushTimer(): void {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }

    // Flush every 10 seconds
    this.flushTimer = setInterval(() => {
      this.flushBuffer().catch(error => {
        logger.error('[AIAuditLogger] Failed to flush buffer', { error });
      });
    }, 10000);
  }

  /**
   * Log a cloud API call
   */
  async logAPICall(
    provider: AIProvider,
    operation: string,
    details: {
      model?: string;
      promptLength?: number;
      success: boolean;
      error?: string;
      response?: AIResponse;
      metadata?: Record<string, any>;
      startTime?: number;
    }
  ): Promise<void> {
    if (!this.config.enabled) {
      return;
    }

    const endTime = Date.now();
    const latencyMs = details.startTime ? endTime - details.startTime : undefined;

    const entry: AIAuditLogEntry = {
      timestamp: new Date().toISOString(),
      provider,
      operation,
      model: details.model,
      promptLength: details.promptLength,
      responseLength: details.response?.response?.length,
      tokenUsage: details.response?.metadata?.tokenUsage,
      cost: details.response?.metadata?.cost,
      latencyMs,
      success: details.success,
      error: details.error,
      metadata: {
        ...details.metadata,
        ...(this.config.includePrompts && details.metadata?.prompt
          ? { prompt: details.metadata.prompt }
          : {}),
        ...(this.config.includeResponses && details.response?.response
          ? { response: details.response.response }
          : {}),
      },
    };

    // Log to standard logger
    if (entry.success) {
      logger.info('[AIAudit] API call successful', {
        provider,
        operation,
        model: entry.model,
        tokenUsage: entry.tokenUsage,
        cost: entry.cost,
        latencyMs: entry.latencyMs,
      });
    } else {
      logger.warn('[AIAudit] API call failed', {
        provider,
        operation,
        model: entry.model,
        error: entry.error,
      });
    }

    // Add to buffer for file logging
    if (this.config.logToFile) {
      this.logBuffer.push(entry);

      // Flush if buffer is getting large
      if (this.logBuffer.length >= 100) {
        await this.flushBuffer();
      }
    }
  }

  /**
   * Log a security event
   */
  async logSecurityEvent(
    provider: AIProvider,
    eventType: 'prompt_injection' | 'data_leak' | 'rate_limit' | 'invalid_key',
    details: {
      message: string;
      metadata?: Record<string, any>;
    }
  ): Promise<void> {
    logger.warn('[AIAudit] Security event detected', {
      provider,
      eventType,
      message: details.message,
      metadata: details.metadata,
    });

    await this.logAPICall(provider, `security_${eventType}`, {
      success: false,
      error: details.message,
      metadata: details.metadata,
    });
  }

  /**
   * Flush buffered logs to file
   */
  private async flushBuffer(): Promise<void> {
    if (this.logBuffer.length === 0 || !this.currentLogFile) {
      return;
    }

    try {
      // Check for log rotation
      const newFileName = this.getLogFileName();
      if (newFileName !== this.currentLogFile) {
        this.currentLogFile = newFileName;
      }

      // Convert buffer to JSONL format
      const lines = this.logBuffer.map(entry => JSON.stringify(entry)).join('\n') + '\n';

      // Append to log file
      await fs.appendFile(this.currentLogFile, lines, 'utf8');

      // Clear buffer
      this.logBuffer = [];

      // Check file size for rotation
      await this.checkLogRotation();
    } catch (error) {
      logger.error('[AIAuditLogger] Failed to write audit log', { error });
    }
  }

  /**
   * Check if log rotation is needed
   */
  private async checkLogRotation(): Promise<void> {
    if (!this.currentLogFile || !this.config.maxLogSize) {
      return;
    }

    try {
      const stats = await fs.stat(this.currentLogFile);
      const sizeInMB = stats.size / (1024 * 1024);

      if (sizeInMB >= this.config.maxLogSize) {
        // Rotate the log file
        const rotatedFile = `${this.currentLogFile}.${Date.now()}.old`;
        await fs.rename(this.currentLogFile, rotatedFile);
        logger.info('[AIAuditLogger] Log file rotated', {
          oldFile: this.currentLogFile,
          newFile: rotatedFile,
          sizeInMB,
        });
      }
    } catch (error) {
      // File might not exist yet, ignore
    }
  }

  /**
   * Generate audit report for a time period
   */
  async generateReport(
    startDate: Date,
    endDate: Date
  ): Promise<{
    totalCalls: number;
    successRate: number;
    totalCost: number;
    totalTokens: number;
    byProvider: Record<string, any>;
    byOperation: Record<string, any>;
  }> {
    // This would read from log files and generate a report
    // Implementation depends on specific requirements
    logger.info('[AIAuditLogger] Generating audit report', { startDate, endDate });

    return {
      totalCalls: 0,
      successRate: 0,
      totalCost: 0,
      totalTokens: 0,
      byProvider: {},
      byOperation: {},
    };
  }

  /**
   * Shutdown the audit logger
   */
  async shutdown(): Promise<void> {
    // Stop flush timer
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = undefined;
    }

    // Flush remaining buffer
    await this.flushBuffer();

    logger.info('[AIAuditLogger] Audit logger shutdown complete');
  }
}

// Singleton instance
let auditLogger: AIAuditLogger | null = null;

/**
 * Get or create audit logger instance
 */
export function getAuditLogger(config?: Partial<AIAuditConfig>): AIAuditLogger {
  if (!auditLogger) {
    auditLogger = new AIAuditLogger(config);
  }
  return auditLogger;
}