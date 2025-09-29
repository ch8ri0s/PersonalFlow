/**
 * Opik Observability Service for Knowledge Graph
 * LLM observability and tracing integrated with KG architecture
 */

import { logger } from '../../../utils/logger';
import { EntityType } from '../EntityService';

interface OpikTrace {
  id: string;
  name: string;
  input: any;
  output?: any;
  metadata?: Record<string, any>;
  startTime: Date;
  endTime?: Date;
  error?: string;
  tags?: string[];
}

interface OpikSpan {
  id: string;
  traceId: string;
  name: string;
  startTime: Date;
  endTime?: Date;
  metadata?: Record<string, any>;
}

export class OpikService {
  private enabled: boolean = false;
  private traces: Map<string, OpikTrace> = new Map();
  private spans: Map<string, OpikSpan> = new Map();
  private apiKey: string | null = null;
  private endpoint: string;

  constructor() {
    this.initialize();
    this.endpoint = process.env.OPIK_ENDPOINT || 'http://localhost:5173';
  }

  private initialize(): void {
    this.apiKey = process.env.OPIK_API_KEY || null;
    this.enabled = !!this.apiKey;

    if (this.enabled) {
      logger.info('Opik observability initialized');
    } else {
      logger.info('Opik observability disabled (no API key)');
    }
  }

  // Start a trace for KG operations
  async startTrace(
    name: string,
    input: any,
    metadata?: Record<string, any>
  ): Promise<string> {
    if (!this.enabled) return 'disabled';

    const traceId = `trace_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const trace: OpikTrace = {
      id: traceId,
      name,
      input,
      metadata,
      startTime: new Date(),
      tags: ['kg_operation']
    };

    this.traces.set(traceId, trace);

    logger.debug('Opik trace started', { traceId, name });
    return traceId;
  }

  // End a trace
  async endTrace(
    traceId: string,
    output?: any,
    error?: string
  ): Promise<void> {
    if (!this.enabled) return;

    const trace = this.traces.get(traceId);
    if (!trace) return;

    trace.output = output;
    trace.error = error;
    trace.endTime = new Date();

    // In production, send to Opik server
    if (this.apiKey && this.endpoint) {
      try {
        await this.sendToOpik(trace);
      } catch (error) {
        logger.error('Failed to send trace to Opik', error as Error);
      }
    }

    this.traces.delete(traceId);
    logger.debug('Opik trace ended', { traceId });
  }

  // Create a span within a trace
  async startSpan(
    traceId: string,
    name: string,
    metadata?: Record<string, any>
  ): Promise<string> {
    if (!this.enabled) return 'disabled';

    const spanId = `span_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

    const span: OpikSpan = {
      id: spanId,
      traceId,
      name,
      startTime: new Date(),
      metadata
    };

    this.spans.set(spanId, span);
    return spanId;
  }

  // End a span
  async endSpan(spanId: string): Promise<void> {
    if (!this.enabled) return;

    const span = this.spans.get(spanId);
    if (!span) return;

    span.endTime = new Date();
    this.spans.delete(spanId);
  }

  // Track LLM calls for KG operations
  async trackLLMCall(
    operation: string,
    provider: string,
    model: string,
    input: any,
    output: any,
    metadata?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`llm_${operation}`, input, {
      provider,
      model,
      ...metadata
    });

    await this.endTrace(traceId, output);
  }

  // Track vector operations
  async trackVectorOperation(
    operation: 'generate' | 'search' | 'store',
    entityType: EntityType,
    metadata?: Record<string, any>
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`vector_${operation}`, {
      entity_type: entityType
    }, metadata);

    await this.endTrace(traceId, { success: true });
  }

  // Track search operations
  async trackSearchOperation(
    searchType: string,
    query: any,
    resultCount: number,
    duration: number
  ): Promise<void> {
    if (!this.enabled) return;

    const traceId = await this.startTrace(`search_${searchType}`, query, {
      result_count: resultCount,
      duration_ms: duration
    });

    await this.endTrace(traceId, { result_count: resultCount });
  }

  // Send trace to Opik server (placeholder - implement based on Opik API)
  private async sendToOpik(trace: OpikTrace): Promise<void> {
    // In production, implement actual Opik API call
    logger.debug('Would send to Opik', {
      traceId: trace.id,
      duration: trace.endTime ?
        (trace.endTime.getTime() - trace.startTime.getTime()) : 0
    });
  }

  // Get metrics summary
  getMetrics(): Record<string, any> {
    return {
      enabled: this.enabled,
      active_traces: this.traces.size,
      active_spans: this.spans.size
    };
  }

  // Flush all pending traces
  async flush(): Promise<void> {
    if (!this.enabled) return;

    for (const [traceId, trace] of this.traces) {
      await this.endTrace(traceId, null, 'Flushed on shutdown');
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }
}