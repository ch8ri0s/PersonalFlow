/**
 * AI Metrics Tracker Module
 *
 * Handles metrics tracking, token usage monitoring, and integration with OpikService
 */

import { logger } from '../../utils/logger';
import { OpikService } from '../observability/OpikService';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { AIMetricsEvent, TokenUsage, AIProvider } from './types';

/**
 * Metrics aggregation data
 */
interface MetricsAggregation {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  totalTokens: number;
  totalCost: number;
  averageLatency: number;
  byProvider: Map<string, ProviderMetrics>;
  byFeature: Map<string, FeatureMetrics>;
}

/**
 * Provider-specific metrics
 */
interface ProviderMetrics {
  requests: number;
  tokens: number;
  cost: number;
  averageLatency: number;
  errors: number;
}

/**
 * Feature-specific metrics
 */
interface FeatureMetrics {
  requests: number;
  tokens: number;
  cost: number;
  averageLatency: number;
}

/**
 * AIMetricsTracker manages AI usage metrics and observability
 */
export class AIMetricsTracker {
  private opikService: OpikService | null = null;
  private metrics: MetricsAggregation;
  private sessionStartTime: Date;

  constructor(opikService?: OpikService | null) {
    this.opikService = opikService || null;
    this.sessionStartTime = new Date();
    this.metrics = this.createEmptyMetrics();
  }

  /**
   * Set OpikService for observability
   */
  setOpikService(opikService: OpikService | null): void {
    this.opikService = opikService;
    logger.info('[AIMetricsTracker] OpikService set for AI observability', {
      enabled: !!opikService,
    });
  }

  /**
   * Track an AI generation event
   */
  async trackGeneration(
    event: AIMetricsEvent
  ): Promise<ServiceResult<void>> {
    try {
      // Update internal metrics
      this.updateMetrics(event);

      // Log to Opik if available
      if (this.opikService?.isEnabled()) {
        await this.logToOpik(event);
      }

      // Log high-level metrics periodically
      if (this.metrics.totalRequests % 10 === 0) {
        this.logMetricsSummary();
      }

      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('[AIMetricsTracker] Failed to track generation', { error });
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Failed to track metrics'
      );
    }
  }

  /**
   * Create a traced generation with Opik
   */
  async createTracedGeneration(
    feature: string,
    prompt: string,
    metadata?: Record<string, any>
  ): Promise<string | null> {
    if (!this.opikService?.isEnabled()) {
      return null;
    }

    try {
      const traceResult = await this.opikService.createTrace({
        name: `ai-${feature}`,
        input: { prompt },
        metadata,
        tags: ['ai-service', feature]
      });

      return traceResult ? traceResult.id : null;
    } catch (error) {
      logger.error('[AIMetricsTracker] Failed to create trace', { error });
      return null;
    }
  }

  /**
   * Complete a traced generation
   */
  async completeTracedGeneration(
    traceId: string,
    response: string,
    event: AIMetricsEvent
  ): Promise<void> {
    if (!this.opikService?.isEnabled() || !traceId) {
      return;
    }

    try {
      await this.opikService.updateTrace({
        traceId,
        output: { response },
        metadata: {
          latencyMs: event.latencyMs,
          provider: event.provider,
          model: event.model,
          success: event.success,
          tokenUsage: event.tokenUsage,
          cost: event.cost,
        }
      });
    } catch (error) {
      logger.error('[AIMetricsTracker] Failed to complete trace', { error });
    }
  }

  /**
   * Log LLM call to Opik
   */
  private async logToOpik(event: AIMetricsEvent): Promise<void> {
    if (!this.opikService?.isEnabled()) {
      return;
    }

    try {
      await this.opikService.traceLLMConversation({
        prompt: '', // Prompt not included in event for privacy
        response: '', // Response not included in event for privacy
        model: event.model,
        metadata: {
          provider: event.provider,
          feature: event.feature,
          inputTokens: event.tokenUsage.input,
          outputTokens: event.tokenUsage.output,
          totalTokens: event.tokenUsage.total,
          cost: event.cost,
          latencyMs: event.latencyMs,
          success: event.success,
          error: event.error,
          ...event.metadata,
        },
        tags: ['ai-metrics', event.feature]
      });
    } catch (error) {
      logger.error('[AIMetricsTracker] Failed to log to Opik', { error });
    }
  }

  /**
   * Update internal metrics
   */
  private updateMetrics(event: AIMetricsEvent): void {
    // Update totals
    this.metrics.totalRequests++;
    if (event.success) {
      this.metrics.successfulRequests++;
    } else {
      this.metrics.failedRequests++;
    }
    this.metrics.totalTokens += event.tokenUsage.total;
    this.metrics.totalCost += event.cost;

    // Update average latency
    const currentTotal = this.metrics.averageLatency * (this.metrics.totalRequests - 1);
    this.metrics.averageLatency = (currentTotal + event.latencyMs) / this.metrics.totalRequests;

    // Update provider metrics
    this.updateProviderMetrics(event);

    // Update feature metrics
    this.updateFeatureMetrics(event);
  }

  /**
   * Update provider-specific metrics
   */
  private updateProviderMetrics(event: AIMetricsEvent): void {
    let providerMetrics = this.metrics.byProvider.get(event.provider);
    if (!providerMetrics) {
      providerMetrics = {
        requests: 0,
        tokens: 0,
        cost: 0,
        averageLatency: 0,
        errors: 0,
      };
      this.metrics.byProvider.set(event.provider, providerMetrics);
    }

    providerMetrics.requests++;
    providerMetrics.tokens += event.tokenUsage.total;
    providerMetrics.cost += event.cost;

    // Update average latency for provider
    const currentTotal = providerMetrics.averageLatency * (providerMetrics.requests - 1);
    providerMetrics.averageLatency = (currentTotal + event.latencyMs) / providerMetrics.requests;

    if (!event.success) {
      providerMetrics.errors++;
    }
  }

  /**
   * Update feature-specific metrics
   */
  private updateFeatureMetrics(event: AIMetricsEvent): void {
    let featureMetrics = this.metrics.byFeature.get(event.feature);
    if (!featureMetrics) {
      featureMetrics = {
        requests: 0,
        tokens: 0,
        cost: 0,
        averageLatency: 0,
      };
      this.metrics.byFeature.set(event.feature, featureMetrics);
    }

    featureMetrics.requests++;
    featureMetrics.tokens += event.tokenUsage.total;
    featureMetrics.cost += event.cost;

    // Update average latency for feature
    const currentTotal = featureMetrics.averageLatency * (featureMetrics.requests - 1);
    featureMetrics.averageLatency = (currentTotal + event.latencyMs) / featureMetrics.requests;
  }

  /**
   * Get current metrics
   */
  getMetrics(): MetricsAggregation {
    return {
      ...this.metrics,
      byProvider: new Map(this.metrics.byProvider),
      byFeature: new Map(this.metrics.byFeature),
    };
  }

  /**
   * Get metrics summary
   */
  getMetricsSummary(): Record<string, any> {
    const uptime = Date.now() - this.sessionStartTime.getTime();
    const successRate = this.metrics.totalRequests > 0
      ? (this.metrics.successfulRequests / this.metrics.totalRequests) * 100
      : 0;

    return {
      sessionDuration: Math.floor(uptime / 1000),
      totalRequests: this.metrics.totalRequests,
      successRate: successRate.toFixed(2),
      totalTokens: this.metrics.totalTokens,
      totalCost: this.metrics.totalCost.toFixed(4),
      averageLatency: Math.round(this.metrics.averageLatency),
      providers: Object.fromEntries(this.metrics.byProvider),
      features: Object.fromEntries(this.metrics.byFeature),
    };
  }

  /**
   * Log metrics summary
   */
  private logMetricsSummary(): void {
    const summary = this.getMetricsSummary();
    logger.info('[AIMetricsTracker] Metrics summary', summary);
  }

  /**
   * Reset metrics
   */
  resetMetrics(): void {
    this.metrics = this.createEmptyMetrics();
    this.sessionStartTime = new Date();
    logger.info('[AIMetricsTracker] Metrics reset');
  }

  /**
   * Create empty metrics object
   */
  private createEmptyMetrics(): MetricsAggregation {
    return {
      totalRequests: 0,
      successfulRequests: 0,
      failedRequests: 0,
      totalTokens: 0,
      totalCost: 0,
      averageLatency: 0,
      byProvider: new Map(),
      byFeature: new Map(),
    };
  }

  /**
   * Export metrics for reporting
   */
  exportMetrics(): string {
    const summary = this.getMetricsSummary();
    return JSON.stringify(summary, null, 2);
  }

  /**
   * Calculate estimated monthly cost based on current usage
   */
  estimateMonthlyCost(): number {
    const sessionHours = (Date.now() - this.sessionStartTime.getTime()) / (1000 * 60 * 60);
    if (sessionHours < 1) {
      return 0; // Not enough data
    }

    const costPerHour = this.metrics.totalCost / sessionHours;
    const estimatedMonthlyCost = costPerHour * 24 * 30; // 30 days

    return estimatedMonthlyCost;
  }
}