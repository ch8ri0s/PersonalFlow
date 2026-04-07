// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Worker Process Entry Point
 * Runs in Electron utilityProcess for isolated AI operations
 *
 * This worker handles:
 * - Embedding generation via Transformers.js
 * - Entity extraction via Gemma-3-1B-IT
 * - Health check responses
 */

import type {
  AIRequest,
  AIResponse,
} from '../../services/ai/AIProcessManager.types';
import { extractAssistantReply } from '../../services/ai/helpers/TransformersHelpers';

// Simple logger for worker process (can't use main logger which depends on Electron)
const workerLogger = {
  info: (message: string) => {
    // eslint-disable-next-line no-console
    console.log(`[AI-Worker] ${message}`);
  },
  error: (message: string, error?: unknown) => {
    // eslint-disable-next-line no-console
    console.error(`[AI-Worker] ${message}`, error);
  },
};

// In utilityProcess, MessagePort comes from Electron (not DOM)
// We use 'any' here because the types are complex and differ between contexts
type ElectronMessagePort = {
  on(event: 'message', listener: (event: { data: AIRequest }) => void): void;
  postMessage(data: AIResponse): void;
  start(): void;
  close(): void;
};

// MessagePort for bidirectional communication with main process
let messagePort: ElectronMessagePort | null = null;
let keepAliveTimer: NodeJS.Timeout | null = null;

// Lazy-loaded AI providers
let transformersProvider: {
  pipeline: any;
  embeddingPipeline: any;
  textPipeline: any;
} | null = null;

/**
 * Initialize Transformers.js provider
 */
async function initializeTransformers(): Promise<void> {
  if (transformersProvider) return;

  try {
    // Dynamic import to avoid loading in main process
    const { pipeline, env } = await import('@huggingface/transformers');
    env.allowLocalModels = true;
    env.useBrowserCache = false;

    // Pre-initialize pipelines
    transformersProvider = {
      pipeline,
      embeddingPipeline: null,
      textPipeline: null,
    };

    workerLogger.info('Transformers.js initialized');
  } catch (error) {
    workerLogger.error('Failed to initialize Transformers.js:', error);
    throw error;
  }
}

/**
 * Get or create embedding pipeline
 */
async function getEmbeddingPipeline(): Promise<any> {
  if (!transformersProvider) {
    await initializeTransformers();
  }

  if (!transformersProvider!.embeddingPipeline) {
    transformersProvider!.embeddingPipeline =
      await transformersProvider!.pipeline(
        'feature-extraction',
        'Xenova/all-MiniLM-L6-v2',
        { dtype: 'q8' }
      );
  }

  return transformersProvider!.embeddingPipeline;
}

/**
 * Get or create text generation pipeline
 */
async function getTextPipeline(): Promise<any> {
  if (!transformersProvider) {
    await initializeTransformers();
  }

  if (!transformersProvider!.textPipeline) {
    transformersProvider!.textPipeline = await transformersProvider!.pipeline(
      'text-generation',
      'onnx-community/gemma-3-1b-it-ONNX',
      { dtype: 'q4' }
    );
  }

  return transformersProvider!.textPipeline;
}

/**
 * Handle health check request
 */
function handleHealthCheck(request: AIRequest): AIResponse {
  return {
    id: request.id,
    success: true,
    result: 'pong',
  };
}

/**
 * Handle embedding generation request
 */
async function handleEmbedding(request: AIRequest): Promise<AIResponse> {
  try {
    const { text } = request.payload as { text: string };

    if (!text || typeof text !== 'string') {
      return {
        id: request.id,
        success: false,
        error: 'Invalid text input for embedding',
      };
    }

    const pipeline = await getEmbeddingPipeline();
    const output = await pipeline(text, {
      pooling: 'mean',
      normalize: true,
    });

    // Convert to regular array for serialization
    const embedding = Array.from(output.data as Float32Array);

    return {
      id: request.id,
      success: true,
      result: {
        embedding,
        dimensions: embedding.length,
        model: 'Xenova/all-MiniLM-L6-v2',
      },
    };
  } catch (error) {
    return {
      id: request.id,
      success: false,
      error:
        error instanceof Error ? error.message : 'Embedding generation failed',
    };
  }
}

/**
 * Handle entity extraction request
 */
async function handleExtraction(request: AIRequest): Promise<AIResponse> {
  try {
    const { text, entityTypes } = request.payload as {
      text: string;
      entityTypes?: string[];
    };

    if (!text || typeof text !== 'string') {
      return {
        id: request.id,
        success: false,
        error: 'Invalid text input for extraction',
      };
    }

    const types = entityTypes || ['Contact', 'Company'];
    const pipe = await getTextPipeline();

    // Build extraction prompt
    const prompt = `Extract entities from this text. Types: ${types.join(', ')}.
Return JSON array: [{"type": "Contact", "name": "Full Name", "properties": {...}}]

Text: ${text.substring(0, 1000)}

Entities:`;

    // Format as chat messages for Gemma instruct model
    const messages = [{ role: 'user' as const, content: prompt }];

    const output = await pipe(messages, {
      max_new_tokens: 200,
      temperature: 0.1,
      return_full_text: false,
    });

    const generatedText = extractAssistantReply(output);

    // Try to parse JSON from response
    let entities: any[] = [];
    try {
      const jsonMatch = generatedText.match(/\[.*\]/s);
      if (jsonMatch) {
        entities = JSON.parse(jsonMatch[0]);
      }
    } catch {
      entities = [];
    }

    return {
      id: request.id,
      success: true,
      result: entities,
    };
  } catch (error) {
    return {
      id: request.id,
      success: false,
      error:
        error instanceof Error ? error.message : 'Entity extraction failed',
    };
  }
}

/**
 * Handle text inference request
 */
async function handleInference(request: AIRequest): Promise<AIResponse> {
  try {
    const { prompt, options } = request.payload as {
      prompt: string;
      options?: {
        max_new_tokens?: number;
        temperature?: number;
      };
    };

    if (!prompt || typeof prompt !== 'string') {
      return {
        id: request.id,
        success: false,
        error: 'Invalid prompt for inference',
      };
    }

    const pipe = await getTextPipeline();

    // Format as chat messages for Gemma instruct model
    const messages = [{ role: 'user' as const, content: prompt }];

    const output = await pipe(messages, {
      max_new_tokens: options?.max_new_tokens || 200,
      temperature: options?.temperature || 0.3,
      return_full_text: false,
    });

    const resultText = extractAssistantReply(output);

    return {
      id: request.id,
      success: true,
      result: resultText,
    };
  } catch (error) {
    return {
      id: request.id,
      success: false,
      error: error instanceof Error ? error.message : 'Inference failed',
    };
  }
}

/**
 * Route request to appropriate handler
 */
async function handleRequest(request: AIRequest): Promise<AIResponse> {
  switch (request.type) {
    case 'health':
      return handleHealthCheck(request);
    case 'embedding':
      return handleEmbedding(request);
    case 'extraction':
      return handleExtraction(request);
    case 'inference':
      return handleInference(request);
    default:
      return {
        id: request.id,
        success: false,
        error: `Unknown request type: ${request.type}`,
      };
  }
}

/**
 * Set up MessagePort listener
 */
function setupMessagePort(port: ElectronMessagePort): void {
  messagePort = port;

  // Electron utility processes can exit once the event loop goes idle even if a
  // MessagePort has listeners attached. Keep a lightweight timer alive so the
  // worker remains available between requests.
  if (!keepAliveTimer) {
    keepAliveTimer = setInterval(() => {
      // Intentionally empty: this keeps the worker process alive.
    }, 60_000);
  }

  port.on('message', async (event: { data: AIRequest }) => {
    const request = event.data;

    try {
      const response = await handleRequest(request);
      port.postMessage(response);
    } catch (error) {
      port.postMessage({
        id: request.id,
        success: false,
        error: error instanceof Error ? error.message : 'Request failed',
      });
    }
  });

  port.start();
  workerLogger.info('MessagePort connected');
}

/**
 * Handle graceful shutdown
 */
function handleShutdown(): void {
  workerLogger.info('Shutting down...');

  if (messagePort) {
    messagePort.close();
    messagePort = null;
  }

  if (keepAliveTimer) {
    clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }

  // Clean up Transformers pipelines
  if (transformersProvider) {
    transformersProvider.embeddingPipeline = null;
    transformersProvider.textPipeline = null;
    transformersProvider = null;
  }

  process.exit(0);
}

// Set up process event handlers
process.on('SIGTERM', handleShutdown);
process.on('SIGINT', handleShutdown);

// Extend process type to include parentPort (Electron utilityProcess specific)
declare const process: NodeJS.Process & {
  parentPort?: {
    on(
      event: 'message',
      listener: (event: { data: any; ports: ElectronMessagePort[] }) => void
    ): void;
    postMessage(message: any): void;
  };
};

// Listen for initial message from parent process containing MessagePort
process.parentPort?.on(
  'message',
  (event: { data: any; ports: ElectronMessagePort[] }) => {
    if (event.ports && event.ports.length > 0) {
      setupMessagePort(event.ports[0]);
      workerLogger.info('Initialized and ready');
    }
  }
);

// Export for testing
export { handleRequest, handleHealthCheck, handleEmbedding, handleExtraction };
