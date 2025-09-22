import { BaseService } from '../BaseService';
import { logger } from '../../utils/logger';
import { OpikService } from '../observability/OpikService';
import { PerformanceMonitoringService } from '../PerformanceMonitoringService';
import { AnalyticsService } from '../analytics/AnalyticsService';
import { SettingsService } from '../../types/services';

// Import setInterval and clearInterval for proper global scope usage
const { setInterval, clearInterval } = global;

export interface ContactCreationMetrics {
  operationId: string;
  operation:
    | 'duplicate_detection'
    | 'company_extraction'
    | 'linkedin_enrichment'
    | 'contact_creation';
  startTime: number;
  endTime?: number;
  success: boolean;
  error?: string;
  metadata: {
    // LLM specific metrics
    llmProvider?: string;
    llmModel?: string;
    inputTokens?: number;
    outputTokens?: number;
    latencyMs?: number;
    cost?: number;

    // Operation specific metrics
    confidenceScore?: number;
    duplicatesFound?: number;
    fallbackUsed?: boolean;
    cacheHit?: boolean;

    // Context
    contactId?: string;
    userId?: string;
    feature: string;
    version: string;

    // Tracing
    opikTraceId?: string | null;
  };
}

export interface ContactCreationAlert {
  type:
    | 'high_latency'
    | 'low_confidence'
    | 'error_rate'
    | 'cost_threshold'
    | 'llm_failure';
  severity: 'low' | 'medium' | 'high' | 'critical';
  message: string;
  timestamp: number;
  metadata: Record<string, any>;
}

export interface MonitoringConfig {
  enabled: boolean;
  // Privacy settings
  respectPrivacySettings: boolean;
  allowOpikTracing: boolean;
  allowAnalyticsTracking: boolean;
  allowLocalMetrics: boolean;
  dataRetentionDays: number;
  // Thresholds for alerting
  latencyThresholds: {
    duplicateDetection: { warning: number; critical: number };
    companyExtraction: { warning: number; critical: number };
    linkedinEnrichment: { warning: number; critical: number };
    overall: { warning: number; critical: number };
  };
  confidenceThresholds: {
    duplicateDetection: { warning: number; critical: number };
    companyExtraction: { warning: number; critical: number };
  };
  costThresholds: {
    dailyLimit: number;
    perOperationWarning: number;
  };
  errorRateThresholds: {
    warning: number; // percentage
    critical: number; // percentage
  };
}

/**
 * ContactCreationMonitoringService provides comprehensive monitoring
 * for LLM-enhanced contact creation operations
 */
export class ContactCreationMonitoringService extends BaseService {
  private opikService: OpikService | null = null;
  private performanceService: PerformanceMonitoringService | null = null;
  private analyticsService: AnalyticsService | null = null;

  private metrics: ContactCreationMetrics[] = [];
  private alerts: ContactCreationAlert[] = [];
  private config: MonitoringConfig;

  // Rolling window statistics
  private readonly windowSizeMs = 300000; // 5 minutes
  private readonly maxMetricsHistory = 1000;
  private readonly maxAlertsHistory = 100;

  // Cost tracking
  private dailyCosts = new Map<string, number>(); // date -> cost

  // Timer management for proper cleanup
  private cleanupInterval?: ReturnType<typeof setInterval>;
  private reportingInterval?: ReturnType<typeof setInterval>;
  private retentionInterval?: ReturnType<typeof setInterval>;

  constructor(
    opikService?: OpikService,
    performanceService?: PerformanceMonitoringService,
    analyticsService?: AnalyticsService,
    private settingsService?: SettingsService
  ) {
    super('ContactCreationMonitoringService');
    this.opikService = opikService || null;
    this.performanceService = performanceService || null;
    this.analyticsService = analyticsService || null;

    this.config = {
      enabled: true,
      respectPrivacySettings: true,
      allowOpikTracing: false, // Will be set based on privacy settings
      allowAnalyticsTracking: false, // Will be set based on privacy settings
      allowLocalMetrics: true, // Local metrics are always allowed
      dataRetentionDays: 7,
      latencyThresholds: {
        duplicateDetection: { warning: 2000, critical: 5000 },
        companyExtraction: { warning: 1500, critical: 3000 },
        linkedinEnrichment: { warning: 10000, critical: 20000 },
        overall: { warning: 15000, critical: 30000 },
      },
      confidenceThresholds: {
        duplicateDetection: { warning: 70, critical: 50 },
        companyExtraction: { warning: 85, critical: 70 },
      },
      costThresholds: {
        dailyLimit: 10.0, // $10 per day
        perOperationWarning: 0.5, // $0.50 per operation
      },
      errorRateThresholds: {
        warning: 5, // 5% error rate
        critical: 15, // 15% error rate
      },
    };
  }

  protected async initializeService(): Promise<void> {
    logger.info('[ContactCreationMonitoring] Initializing monitoring service');

    // Load privacy settings
    await this.loadPrivacySettings();

    // Start periodic cleanup
    this.cleanupInterval = setInterval(() => {
      try {
        this.cleanupOldMetrics();
        this.cleanupOldAlerts();
      } catch (error) {
        logger.error('[ContactCreationMonitoring] Error in periodic cleanup', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }, 60000); // Every minute

    // Start periodic reporting
    this.reportingInterval = setInterval(() => {
      try {
        this.generatePeriodicReport();
      } catch (error) {
        logger.error(
          '[ContactCreationMonitoring] Error in periodic reporting',
          {
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }, 300000); // Every 5 minutes

    // Start daily cleanup for data retention
    this.retentionInterval = setInterval(() => {
      try {
        this.enforceDataRetention();
      } catch (error) {
        logger.error(
          '[ContactCreationMonitoring] Error in data retention cleanup',
          {
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }, 86400000); // Every 24 hours

    logger.info('[ContactCreationMonitoring] Monitoring service initialized');
  }

  /**
   * Load privacy settings and update configuration
   */
  private async loadPrivacySettings(): Promise<void> {
    if (!this.settingsService || !this.config.respectPrivacySettings) {
      logger.debug(
        '[ContactCreationMonitoring] Privacy settings not available or disabled'
      );
      return;
    }

    try {
      // Check analytics settings
      const analyticsSettings = await this.settingsService.get(
        'analyticsSettings',
        {}
      );
      const debugTraces = await this.settingsService.get('debugTraces', false);

      // Determine privacy permissions
      const privacyEnabled = analyticsSettings?.enabled || debugTraces;

      this.config.allowAnalyticsTracking = privacyEnabled;
      this.config.allowOpikTracing = privacyEnabled;

      logger.info('[ContactCreationMonitoring] Privacy settings loaded', {
        allowAnalyticsTracking: this.config.allowAnalyticsTracking,
        allowOpikTracing: this.config.allowOpikTracing,
        allowLocalMetrics: this.config.allowLocalMetrics,
      });
    } catch (error) {
      logger.warn(
        '[ContactCreationMonitoring] Failed to load privacy settings',
        { error }
      );
      // Default to conservative settings
      this.config.allowAnalyticsTracking = false;
      this.config.allowOpikTracing = false;
    }
  }

  /**
   * Check if external services are allowed based on privacy settings
   */
  private isExternalTrackingAllowed(): boolean {
    return this.config.allowAnalyticsTracking && this.config.allowOpikTracing;
  }

  /**
   * Check if Opik tracing is allowed
   */
  private isOpikTracingAllowed(): boolean {
    return (
      this.config.allowOpikTracing && (this.opikService?.isEnabled() || false)
    );
  }

  /**
   * Check if analytics tracking is allowed
   */
  private isAnalyticsTrackingAllowed(): boolean {
    // AnalyticsService doesn't expose public isEnabled, so we rely on our config
    return this.config.allowAnalyticsTracking && !!this.analyticsService;
  }

  /**
   * Start monitoring a contact creation operation
   */
  async startOperation(
    operation: ContactCreationMetrics['operation'],
    metadata: Partial<ContactCreationMetrics['metadata']>
  ): Promise<string> {
    const operationId = `${operation}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const metric: ContactCreationMetrics = {
      operationId,
      operation,
      startTime: Date.now(),
      success: false, // Will be updated on completion
      metadata: {
        feature: metadata.feature || 'unknown',
        version: process.env.npm_package_version || '1.0.5',
        ...metadata,
      },
    };

    this.metrics.push(metric);

    // Create Opik trace if allowed and available
    if (this.isOpikTracingAllowed()) {
      try {
        const traceResult = await this.opikService!.createTrace({
          name: `contact-creation-${operation}`,
          input: {
            operation,
            startTime: new Date(metric.startTime),
            ...metadata,
          },
          metadata: {
            operationId,
            service: 'contact-creation-monitoring',
            version: metric.metadata.version,
          },
          tags: ['contact-creation', operation, metadata.feature || 'unknown']
        });

        if (traceResult && traceResult.id) {
          metric.metadata.opikTraceId = traceResult.id;
        }
      } catch (error) {
        logger.warn('[ContactCreationMonitoring] Failed to create Opik trace', {
          error,
          operationId,
        });
      }
    } else {
      logger.debug(
        '[ContactCreationMonitoring] Opik tracing disabled by privacy settings'
      );
    }

    logger.debug('[ContactCreationMonitoring] Started operation', {
      operationId,
      operation,
    });
    return operationId;
  }

  /**
   * Complete monitoring for an operation
   */
  async completeOperation(
    operationId: string,
    success: boolean,
    result?: any,
    error?: string,
    additionalMetadata?: Record<string, any>
  ): Promise<void> {
    const metric = this.metrics.find((m) => m.operationId === operationId);
    if (!metric) {
      logger.warn('[ContactCreationMonitoring] Operation not found', {
        operationId,
      });
      return;
    }

    const endTime = Date.now();
    const latencyMs = endTime - metric.startTime;

    // Update metric
    metric.endTime = endTime;
    metric.success = success;
    metric.metadata.latencyMs = latencyMs;
    if (error) metric.error = error;
    if (additionalMetadata) {
      Object.assign(metric.metadata, additionalMetadata);
    }

    // Complete Opik trace if allowed and available
    if (this.isOpikTracingAllowed() && metric.metadata.opikTraceId) {
      try {
        await this.opikService!.updateTrace({
          traceId: metric.metadata.opikTraceId as string,
          output: result || (success ? { success: true } : { error }),
          metadata: {
            latencyMs,
            endTime: new Date(endTime),
            ...additionalMetadata,
          },
          endTime: new Date(endTime)
        });
      } catch (err) {
        logger.warn(
          '[ContactCreationMonitoring] Failed to complete Opik trace',
          { error: err, operationId }
        );
      }
    }

    // Log LLM call if allowed and applicable
    if (
      this.isOpikTracingAllowed() &&
      metric.metadata.llmProvider &&
      metric.metadata.llmModel
    ) {
      try {
        await this.opikService!.traceLLMConversation({
          prompt: result?.input || '',
          response: result?.output || error || '',
          model: metric.metadata.llmModel,
          metadata: {
            provider: metric.metadata.llmProvider,
            inputTokens: metric.metadata.inputTokens,
            outputTokens: metric.metadata.outputTokens,
            totalTokens:
              (metric.metadata.inputTokens || 0) +
              (metric.metadata.outputTokens || 0),
            cost: metric.metadata.cost,
            latencyMs,
            contactId: metric.metadata.contactId,
            feature: metric.metadata.feature,
          },
          tags: ['llm-call', 'contact-creation']
        });
      } catch (err) {
        logger.warn('[ContactCreationMonitoring] Failed to log LLM call', {
          error: err,
          operationId,
        });
      }
    }

    // Update daily cost tracking
    if (metric.metadata.cost) {
      const today = new Date().toISOString().split('T')[0];
      const currentCost = this.dailyCosts.get(today) || 0;
      this.dailyCosts.set(today, currentCost + metric.metadata.cost);
    }

    // Check thresholds and create alerts
    await this.checkThresholds(metric);

    // Send analytics event if allowed
    if (this.isAnalyticsTrackingAllowed()) {
      try {
        await this.analyticsService!.track(
          'contact_creation_operation_completed',
          {
            operation: metric.operation,
            success,
            latencyMs,
            feature: metric.metadata.feature,
            llmProvider: metric.metadata.llmProvider,
            llmModel: metric.metadata.llmModel,
            cost: metric.metadata.cost,
            confidenceScore: metric.metadata.confidenceScore,
            fallbackUsed: metric.metadata.fallbackUsed,
            cacheHit: metric.metadata.cacheHit,
            distinctId: metric.metadata.userId || 'system',
          }
        );
      } catch (err) {
        logger.warn(
          '[ContactCreationMonitoring] Failed to send analytics event',
          { error: err, operationId }
        );
      }
    }

    logger.debug('[ContactCreationMonitoring] Completed operation', {
      operationId,
      operation: metric.operation,
      success,
      latencyMs,
      cost: metric.metadata.cost,
    });
  }

  /**
   * Check thresholds and create alerts
   */
  private async checkThresholds(metric: ContactCreationMetrics): Promise<void> {
    const alerts: ContactCreationAlert[] = [];

    // Map operation names to config keys
    const operationMap: Record<
      string,
      keyof typeof this.config.latencyThresholds
    > = {
      duplicate_detection: 'duplicateDetection',
      company_extraction: 'companyExtraction',
      linkedin_enrichment: 'linkedinEnrichment',
      contact_creation: 'overall',
    };

    // Latency thresholds
    if (metric.metadata.latencyMs) {
      const thresholdKey = operationMap[metric.operation] || 'overall';
      const thresholds = this.config.latencyThresholds[thresholdKey];
      if (metric.metadata.latencyMs > thresholds.critical) {
        alerts.push({
          type: 'high_latency',
          severity: 'critical',
          message: `${metric.operation} operation took ${metric.metadata.latencyMs}ms (threshold: ${thresholds.critical}ms)`,
          timestamp: Date.now(),
          metadata: {
            operationId: metric.operationId,
            latencyMs: metric.metadata.latencyMs,
            operation: metric.operation,
          },
        });
      } else if (metric.metadata.latencyMs > thresholds.warning) {
        alerts.push({
          type: 'high_latency',
          severity: 'medium',
          message: `${metric.operation} operation took ${metric.metadata.latencyMs}ms (threshold: ${thresholds.warning}ms)`,
          timestamp: Date.now(),
          metadata: {
            operationId: metric.operationId,
            latencyMs: metric.metadata.latencyMs,
            operation: metric.operation,
          },
        });
      }
    }

    // Confidence thresholds
    if (
      metric.metadata.confidenceScore &&
      (metric.operation === 'duplicate_detection' ||
        metric.operation === 'company_extraction')
    ) {
      const confidenceThresholdKey = operationMap[
        metric.operation
      ] as keyof typeof this.config.confidenceThresholds;
      const thresholds =
        this.config.confidenceThresholds[confidenceThresholdKey];
      if (thresholds && metric.metadata.confidenceScore < thresholds.critical) {
        alerts.push({
          type: 'low_confidence',
          severity: 'high',
          message: `${metric.operation} returned low confidence ${metric.metadata.confidenceScore}% (threshold: ${thresholds.critical}%)`,
          timestamp: Date.now(),
          metadata: {
            operationId: metric.operationId,
            confidence: metric.metadata.confidenceScore,
            operation: metric.operation,
          },
        });
      } else if (
        thresholds &&
        metric.metadata.confidenceScore < thresholds.warning
      ) {
        alerts.push({
          type: 'low_confidence',
          severity: 'medium',
          message: `${metric.operation} returned moderate confidence ${metric.metadata.confidenceScore}% (threshold: ${thresholds.warning}%)`,
          timestamp: Date.now(),
          metadata: {
            operationId: metric.operationId,
            confidence: metric.metadata.confidenceScore,
            operation: metric.operation,
          },
        });
      }
    }

    // Cost thresholds
    if (metric.metadata.cost) {
      if (
        metric.metadata.cost > this.config.costThresholds.perOperationWarning
      ) {
        alerts.push({
          type: 'cost_threshold',
          severity: 'medium',
          message: `High cost operation: $${metric.metadata.cost.toFixed(4)} (threshold: $${this.config.costThresholds.perOperationWarning})`,
          timestamp: Date.now(),
          metadata: {
            operationId: metric.operationId,
            cost: metric.metadata.cost,
            operation: metric.operation,
          },
        });
      }

      // Check daily cost limit
      const today = new Date().toISOString().split('T')[0];
      const dailyCost = this.dailyCosts.get(today) || 0;
      if (dailyCost > this.config.costThresholds.dailyLimit) {
        alerts.push({
          type: 'cost_threshold',
          severity: 'critical',
          message: `Daily cost limit exceeded: $${dailyCost.toFixed(2)} (limit: $${this.config.costThresholds.dailyLimit})`,
          timestamp: Date.now(),
          metadata: { dailyCost, limit: this.config.costThresholds.dailyLimit },
        });
      }
    }

    // LLM failure detection
    if (!metric.success && metric.metadata.llmProvider) {
      alerts.push({
        type: 'llm_failure',
        severity: 'high',
        message: `LLM operation failed: ${metric.operation} using ${metric.metadata.llmProvider}/${metric.metadata.llmModel}`,
        timestamp: Date.now(),
        metadata: {
          operationId: metric.operationId,
          operation: metric.operation,
          provider: metric.metadata.llmProvider,
          model: metric.metadata.llmModel,
          error: metric.error,
        },
      });
    }

    // Add alerts and log them
    for (const alert of alerts) {
      this.alerts.push(alert);
      logger.warn(
        `[ContactCreationMonitoring] ALERT: ${alert.message}`,
        alert.metadata
      );

      // Send alert to performance monitoring service
      if (this.performanceService) {
        (this.performanceService as any).addAlert?.({
          type: 'service',
          severity:
            alert.severity === 'critical'
              ? 'critical'
              : alert.severity === 'high'
                ? 'high'
                : 'medium',
          message: `Contact Creation: ${alert.message}`,
          timestamp: alert.timestamp,
          value:
            alert.metadata.latencyMs ||
            alert.metadata.confidence ||
            alert.metadata.cost,
        });
      }
    }
  }

  /**
   * Get metrics for a specific operation type
   */
  getMetricsForOperation(
    operation: ContactCreationMetrics['operation'],
    timeWindowMs: number = this.windowSizeMs
  ): ContactCreationMetrics[] {
    const cutoff = Date.now() - timeWindowMs;
    return this.metrics.filter(
      (m) => m.operation === operation && m.startTime >= cutoff && m.endTime // Only completed operations
    );
  }

  /**
   * Get aggregated statistics
   */
  getAggregatedStats(
    timeWindowMs: number = this.windowSizeMs
  ): Record<string, any> {
    const cutoff = Date.now() - timeWindowMs;
    const completedMetrics = this.metrics.filter(
      (m) => m.endTime && m.startTime >= cutoff
    );

    const stats: Record<string, any> = {};

    // Overall stats
    stats.overall = {
      totalOperations: completedMetrics.length,
      successRate:
        completedMetrics.length > 0
          ? (completedMetrics.filter((m) => m.success).length /
              completedMetrics.length) *
            100
          : 0,
      averageLatency:
        completedMetrics.length > 0
          ? completedMetrics.reduce(
              (sum, m) => sum + (m.metadata.latencyMs || 0),
              0
            ) / completedMetrics.length
          : 0,
      totalCost: completedMetrics.reduce(
        (sum, m) => sum + (m.metadata.cost || 0),
        0
      ),
    };

    // Per-operation stats
    const operations: ContactCreationMetrics['operation'][] = [
      'duplicate_detection',
      'company_extraction',
      'linkedin_enrichment',
      'contact_creation',
    ];

    for (const operation of operations) {
      const opMetrics = completedMetrics.filter(
        (m) => m.operation === operation
      );
      if (opMetrics.length > 0) {
        stats[operation] = {
          count: opMetrics.length,
          successRate:
            (opMetrics.filter((m) => m.success).length / opMetrics.length) *
            100,
          averageLatency:
            opMetrics.reduce((sum, m) => sum + (m.metadata.latencyMs || 0), 0) /
            opMetrics.length,
          averageConfidence:
            opMetrics.filter((m) => m.metadata.confidenceScore).length > 0
              ? opMetrics.reduce(
                  (sum, m) => sum + (m.metadata.confidenceScore || 0),
                  0
                ) / opMetrics.filter((m) => m.metadata.confidenceScore).length
              : null,
          fallbackUsageRate:
            (opMetrics.filter((m) => m.metadata.fallbackUsed).length /
              opMetrics.length) *
            100,
          cacheHitRate:
            (opMetrics.filter((m) => m.metadata.cacheHit).length /
              opMetrics.length) *
            100,
          totalCost: opMetrics.reduce(
            (sum, m) => sum + (m.metadata.cost || 0),
            0
          ),
        };
      }
    }

    return stats;
  }

  /**
   * Get recent alerts
   */
  getRecentAlerts(
    timeWindowMs: number = this.windowSizeMs
  ): ContactCreationAlert[] {
    const cutoff = Date.now() - timeWindowMs;
    return this.alerts.filter((a) => a.timestamp >= cutoff);
  }

  /**
   * Generate periodic monitoring report
   */
  private generatePeriodicReport(): void {
    const stats = this.getAggregatedStats();
    const recentAlerts = this.getRecentAlerts();

    logger.info('[ContactCreationMonitoring] Periodic Report', {
      timeWindow: '5 minutes',
      stats,
      alertCount: recentAlerts.length,
      criticalAlerts: recentAlerts.filter((a) => a.severity === 'critical')
        .length,
    });

    // Send summary to analytics if allowed
    if (this.isAnalyticsTrackingAllowed()) {
      this.analyticsService!.track('contact_creation_monitoring_report', {
        ...stats.overall,
        alertCount: recentAlerts.length,
        criticalAlerts: recentAlerts.filter((a) => a.severity === 'critical')
          .length,
        distinctId: 'system',
      }).catch((err) => {
        logger.warn(
          '[ContactCreationMonitoring] Failed to send monitoring report to analytics',
          { error: err }
        );
      });
    }
  }

  /**
   * Clean up old metrics
   */
  private cleanupOldMetrics(): void {
    const cutoff = Date.now() - this.windowSizeMs * 2; // Keep double the window size
    this.metrics = this.metrics.filter((m) => m.startTime >= cutoff);

    if (this.metrics.length > this.maxMetricsHistory) {
      this.metrics = this.metrics.slice(-this.maxMetricsHistory);
    }
  }

  /**
   * Clean up old alerts
   */
  private cleanupOldAlerts(): void {
    const cutoff = Date.now() - this.windowSizeMs * 4; // Keep alerts for 20 minutes
    this.alerts = this.alerts.filter((a) => a.timestamp >= cutoff);

    if (this.alerts.length > this.maxAlertsHistory) {
      this.alerts = this.alerts.slice(-this.maxAlertsHistory);
    }
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<MonitoringConfig>): void {
    this.config = { ...this.config, ...config };
    logger.info(
      '[ContactCreationMonitoring] Configuration updated',
      this.config
    );
  }

  /**
   * Enable/disable monitoring
   */
  setEnabled(enabled: boolean): void {
    this.config.enabled = enabled;
    logger.info(
      `[ContactCreationMonitoring] Monitoring ${enabled ? 'enabled' : 'disabled'}`
    );
  }

  /**
   * Get current configuration
   */
  getConfig(): MonitoringConfig {
    return { ...this.config };
  }

  /**
   * Enforce data retention policy
   */
  private enforceDataRetention(): void {
    if (!this.config.allowLocalMetrics) {
      return;
    }

    const retentionMs = this.config.dataRetentionDays * 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - retentionMs;

    const originalMetricsCount = this.metrics.length;
    const originalAlertsCount = this.alerts.length;

    this.metrics = this.metrics.filter((m) => m.startTime >= cutoff);
    this.alerts = this.alerts.filter((a) => a.timestamp >= cutoff);

    const removedMetrics = originalMetricsCount - this.metrics.length;
    const removedAlerts = originalAlertsCount - this.alerts.length;

    if (removedMetrics > 0 || removedAlerts > 0) {
      logger.info(
        '[ContactCreationMonitoring] Data retention cleanup completed',
        {
          removedMetrics,
          removedAlerts,
          retentionDays: this.config.dataRetentionDays,
        }
      );
    }
  }

  /**
   * Update privacy settings and reload configuration
   */
  async updatePrivacySettings(settings: {
    allowAnalyticsTracking?: boolean;
    allowOpikTracing?: boolean;
    allowLocalMetrics?: boolean;
    dataRetentionDays?: number;
  }): Promise<void> {
    logger.info(
      '[ContactCreationMonitoring] Updating privacy settings',
      settings
    );

    if (settings.allowAnalyticsTracking !== undefined) {
      this.config.allowAnalyticsTracking = settings.allowAnalyticsTracking;
    }

    if (settings.allowOpikTracing !== undefined) {
      this.config.allowOpikTracing = settings.allowOpikTracing;
    }

    if (settings.allowLocalMetrics !== undefined) {
      this.config.allowLocalMetrics = settings.allowLocalMetrics;

      // If local metrics are disabled, clear existing data
      if (!settings.allowLocalMetrics) {
        await this.deleteAllLocalData();
      }
    }

    if (settings.dataRetentionDays !== undefined) {
      this.config.dataRetentionDays = settings.dataRetentionDays;
      // Apply new retention policy immediately
      this.enforceDataRetention();
    }

    logger.info(
      '[ContactCreationMonitoring] Privacy settings updated successfully'
    );
  }

  /**
   * Delete all local monitoring data
   */
  async deleteAllLocalData(): Promise<{
    metricsDeleted: number;
    alertsDeleted: number;
    costsDeleted: number;
  }> {
    logger.warn(
      '[ContactCreationMonitoring] Deleting all local monitoring data'
    );

    const metricsDeleted = this.metrics.length;
    const alertsDeleted = this.alerts.length;
    const costsDeleted = this.dailyCosts.size;

    // Clear all local data
    this.metrics = [];
    this.alerts = [];
    this.dailyCosts.clear();

    const result = { metricsDeleted, alertsDeleted, costsDeleted };

    logger.warn(
      '[ContactCreationMonitoring] Local monitoring data deleted',
      result
    );

    return result;
  }

  /**
   * Delete external tracking data (Opik, PostHog)
   * Note: This attempts to delete data but success depends on external service capabilities
   */
  async deleteExternalTrackingData(): Promise<{
    opikDeletionAttempted: boolean;
    analyticsDeletionAttempted: boolean;
    warnings: string[];
  }> {
    logger.warn(
      '[ContactCreationMonitoring] Attempting to delete external tracking data'
    );

    const result = {
      opikDeletionAttempted: false,
      analyticsDeletionAttempted: false,
      warnings: [] as string[],
    };

    // Attempt Opik data deletion
    if (this.opikService?.isEnabled()) {
      try {
        // Note: Opik doesn't have a direct delete API, so we disable and flush
        await this.opikService.updateConfiguration({ enabled: false });
        result.opikDeletionAttempted = true;
        result.warnings.push(
          'Opik tracing disabled. Historical traces may remain in Opik cloud.'
        );
      } catch (error) {
        logger.error('[ContactCreationMonitoring] Failed to disable Opik', {
          error,
        });
        result.warnings.push('Failed to disable Opik tracing');
      }
    }

    // Attempt Analytics data deletion
    if (this.analyticsService) {
      try {
        // PostHog supports user deletion through their API
        const userId = (this.analyticsService as any).userId;
        if (userId) {
          // Note: This would need to be implemented in the analytics service
          // For now, we just disable tracking
          await this.analyticsService.disableAnalytics();
          result.analyticsDeletionAttempted = true;
          result.warnings.push(
            'Analytics tracking disabled. For complete data deletion, contact support or use PostHog dashboard.'
          );
        }
      } catch (error) {
        logger.error(
          '[ContactCreationMonitoring] Failed to disable analytics',
          { error }
        );
        result.warnings.push('Failed to disable analytics tracking');
      }
    }

    logger.warn(
      '[ContactCreationMonitoring] External tracking data deletion attempted',
      result
    );

    return result;
  }

  /**
   * Get privacy status and data summary
   */
  getPrivacyStatus(): {
    config: {
      allowAnalyticsTracking: boolean;
      allowOpikTracing: boolean;
      allowLocalMetrics: boolean;
      dataRetentionDays: number;
    };
    dataStored: {
      localMetrics: number;
      localAlerts: number;
      dailyCostEntries: number;
      oldestMetricDate: string | null;
      newestMetricDate: string | null;
    };
    externalServices: {
      opikEnabled: boolean;
      analyticsEnabled: boolean;
    };
  } {
    const oldestMetric =
      this.metrics.length > 0
        ? Math.min(...this.metrics.map((m) => m.startTime))
        : null;
    const newestMetric =
      this.metrics.length > 0
        ? Math.max(...this.metrics.map((m) => m.startTime))
        : null;

    return {
      config: {
        allowAnalyticsTracking: this.config.allowAnalyticsTracking,
        allowOpikTracing: this.config.allowOpikTracing,
        allowLocalMetrics: this.config.allowLocalMetrics,
        dataRetentionDays: this.config.dataRetentionDays,
      },
      dataStored: {
        localMetrics: this.metrics.length,
        localAlerts: this.alerts.length,
        dailyCostEntries: this.dailyCosts.size,
        oldestMetricDate: oldestMetric
          ? new Date(oldestMetric).toISOString()
          : null,
        newestMetricDate: newestMetric
          ? new Date(newestMetric).toISOString()
          : null,
      },
      externalServices: {
        opikEnabled: this.config.allowOpikTracing,
        analyticsEnabled: this.config.allowAnalyticsTracking,
      },
    };
  }

  /**
   * Reload privacy settings from storage
   */
  async reloadPrivacySettings(): Promise<void> {
    await this.loadPrivacySettings();
    logger.info('[ContactCreationMonitoring] Privacy settings reloaded');
  }

  /**
   * Shutdown the service and clean up resources
   */
  async shutdownService(): Promise<void> {
    logger.info('[ContactCreationMonitoring] Shutting down monitoring service');

    // Clear all timers
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = undefined;
    }

    if (this.reportingInterval) {
      clearInterval(this.reportingInterval);
      this.reportingInterval = undefined;
    }

    if (this.retentionInterval) {
      clearInterval(this.retentionInterval);
      this.retentionInterval = undefined;
    }

    // Clear data if needed
    if (process.env.NODE_ENV === 'test') {
      this.metrics = [];
      this.alerts = [];
      this.dailyCosts.clear();
    }

    logger.info('[ContactCreationMonitoring] Monitoring service shut down');
  }

  /**
   * Override destroy method from BaseService
   */
  async destroy(): Promise<void> {
    await this.shutdownService();
    await this.shutdown();
  }
}
