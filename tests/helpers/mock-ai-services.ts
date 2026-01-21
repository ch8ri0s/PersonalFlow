/**
 * Mock AI Services Helper
 *
 * Provides mock implementations of AI services (TransformersService, OpikService)
 * for testing without requiring real model downloads or external API calls.
 */

import { type ServiceResult } from '../../src/types/services';

/**
 * Mock TransformersService for testing
 * Simulates embedding generation without real model inference
 */
export class MockTransformersService {
  private initialized = false;

  async initialize(): Promise<void> {
    this.initialized = true;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Generate mock embedding (384 dimensions to match all-MiniLM-L6-v2)
   */
  async generateEmbedding(text: string): Promise<Float32Array> {
    if (!this.initialized) {
      throw new Error('TransformersService not initialized');
    }

    // Generate deterministic mock embedding based on text hash
    const hash = this.simpleHash(text);
    const embedding = new Float32Array(384);

    for (let i = 0; i < 384; i++) {
      // Create pseudo-random values that are deterministic for same text
      embedding[i] = Math.sin(hash + i) * 0.5;
    }

    // Normalize to unit vector (like real embeddings)
    const magnitude = Math.sqrt(
      embedding.reduce((sum, val) => sum + val * val, 0)
    );
    for (let i = 0; i < 384; i++) {
      embedding[i] /= magnitude;
    }

    return embedding;
  }

  /**
   * Generate mock embeddings for batch
   */
  async generateEmbeddings(texts: string[]): Promise<Float32Array[]> {
    return Promise.all(texts.map((text) => this.generateEmbedding(text)));
  }

  /**
   * Simple hash function for deterministic mock embeddings
   */
  private simpleHash(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = (hash << 5) - hash + char;
      hash = hash & hash; // Convert to 32-bit integer
    }
    return Math.abs(hash);
  }

  /**
   * Simulate model unloading
   */
  async dispose(): Promise<void> {
    this.initialized = false;
  }
}

/**
 * Mock OpikService for testing
 * Simulates ML experiment tracking without external API calls
 */
export class MockOpikService {
  private traces: Map<string, any> = new Map();
  private spans: Map<string, any> = new Map();

  /**
   * Start a mock trace
   */
  startTrace(name: string, metadata?: Record<string, any>): string {
    const traceId = `trace_${Date.now()}_${Math.random()}`;
    this.traces.set(traceId, {
      id: traceId,
      name,
      metadata,
      startTime: Date.now(),
      spans: [],
    });
    return traceId;
  }

  /**
   * Start a mock span within a trace
   */
  startSpan(
    traceId: string,
    name: string,
    metadata?: Record<string, any>
  ): string {
    const spanId = `span_${Date.now()}_${Math.random()}`;
    const span = {
      id: spanId,
      traceId,
      name,
      metadata,
      startTime: Date.now(),
    };

    this.spans.set(spanId, span);

    const trace = this.traces.get(traceId);
    if (trace) {
      trace.spans.push(spanId);
    }

    return spanId;
  }

  /**
   * End a mock span
   */
  endSpan(spanId: string, output?: any, error?: Error): void {
    const span = this.spans.get(spanId);
    if (span) {
      span.endTime = Date.now();
      span.duration = span.endTime - span.startTime;
      span.output = output;
      span.error = error;
    }
  }

  /**
   * End a mock trace
   */
  endTrace(traceId: string, output?: any, error?: Error): void {
    const trace = this.traces.get(traceId);
    if (trace) {
      trace.endTime = Date.now();
      trace.duration = trace.endTime - trace.startTime;
      trace.output = output;
      trace.error = error;
    }
  }

  /**
   * Get trace data (for test assertions)
   */
  getTrace(traceId: string): any {
    return this.traces.get(traceId);
  }

  /**
   * Get span data (for test assertions)
   */
  getSpan(spanId: string): any {
    return this.spans.get(spanId);
  }

  /**
   * Clear all traces and spans
   */
  clear(): void {
    this.traces.clear();
    this.spans.clear();
  }

  /**
   * Get all traces (for debugging)
   */
  getAllTraces(): any[] {
    return Array.from(this.traces.values());
  }
}

/**
 * Mock HTMLParserService for testing
 * Simulates HTML parsing without Cheerio dependency
 */
export class MockHTMLParserService {
  /**
   * Extract text from HTML (simple simulation)
   */
  extractText(html: string): string {
    // Remove script and style tags
    let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
    text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');

    // Remove HTML tags
    text = text.replace(/<[^>]+>/g, ' ');

    // Decode HTML entities
    text = text.replace(/&nbsp;/g, ' ');
    text = text.replace(/&amp;/g, '&');
    text = text.replace(/&lt;/g, '<');
    text = text.replace(/&gt;/g, '>');
    text = text.replace(/&quot;/g, '"');

    // Normalize whitespace
    text = text.replace(/\s+/g, ' ').trim();

    return text;
  }

  /**
   * Extract meta tags from HTML
   */
  extractMeta(html: string): Record<string, string> {
    const meta: Record<string, string> = {};

    // Simple regex-based extraction (real implementation uses Cheerio)
    const metaRegex = /<meta[^>]+name=["']([^"']+)["'][^>]+content=["']([^"']+)["'][^>]*>/gi;
    let match;

    while ((match = metaRegex.exec(html)) !== null) {
      meta[match[1]] = match[2];
    }

    return meta;
  }

  /**
   * Extract links from HTML
   */
  extractLinks(html: string): string[] {
    const links: string[] = [];
    const linkRegex = /<a[^>]+href=["']([^"']+)["'][^>]*>/gi;
    let match;

    while ((match = linkRegex.exec(html)) !== null) {
      links.push(match[1]);
    }

    return links;
  }
}

/**
 * Mock StructuredOutputValidator for testing
 * Simulates LLM output validation without real model
 */
export class MockStructuredOutputValidator {
  /**
   * Validate and extract structured data (mock implementation)
   */
  async validate<T>(
    text: string,
    schema: any,
    options?: { retries?: number }
  ): Promise<ServiceResult<T>> {
    try {
      // Simple mock: return success with empty data
      // Real implementation would use LLM to extract structured data
      return {
        success: true,
        data: {} as T,
        metadata: {
          model: 'mock',
          retries: 0,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Validation failed',
      };
    }
  }

  /**
   * Extract entities from text (mock implementation)
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<ServiceResult<any[]>> {
    // Mock: return empty array
    return {
      success: true,
      data: [],
      metadata: {
        model: 'mock',
        entityTypes,
      },
    };
  }
}

/**
 * Mock AIProviderManager for testing
 * Wraps MockTransformersService to match AIProviderManager interface
 */
export class MockAIProviderManager {
  private initialized = false;

  constructor(private transformersService: MockTransformersService) {}

  async initialize(): Promise<void> {
    await this.transformersService.initialize();
    this.initialized = true;
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  getActiveProvider(): string {
    return 'transformers';
  }

  async isProviderAvailable(provider: string): Promise<boolean> {
    return provider === 'transformers' && this.initialized;
  }

  /**
   * Generate embedding using mock transformers
   */
  async generateEmbedding(text: string): Promise<Float32Array> {
    return await this.transformersService.generateEmbedding(text);
  }

  /**
   * Generate batch embeddings
   */
  async generateBatchEmbeddings(texts: string[]): Promise<Float32Array[]> {
    return await this.transformersService.generateEmbeddings(texts);
  }

  /**
   * Extract entities (mock implementation)
   */
  async extractEntities(
    text: string,
    entityTypes: string[]
  ): Promise<any[]> {
    // Mock: return empty array
    return [];
  }

  /**
   * Analyze duplicates (mock implementation)
   */
  async analyzeDuplicates(entities: any[]): Promise<any> {
    // Mock: return simple analysis
    return {
      groups: [],
      confidence: 0,
    };
  }
}

/**
 * Create all mock AI services for testing
 */
export function createMockAIServices() {
  const transformers = new MockTransformersService();
  const aiProvider = new MockAIProviderManager(transformers);

  return {
    transformers,
    opik: new MockOpikService(),
    htmlParser: new MockHTMLParserService(),
    structuredValidator: new MockStructuredOutputValidator(),
    aiProvider,
  };
}

/**
 * Initialize mock AI services
 */
export async function initializeMockAIServices() {
  const services = createMockAIServices();
  await services.aiProvider.initialize();
  return services;
}
