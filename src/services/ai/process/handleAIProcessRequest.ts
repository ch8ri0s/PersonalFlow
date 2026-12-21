// SPDX-License-Identifier: EUPL-1.2
import type {
  AIProcessRequest,
  AIProcessResponse,
  EmbedPayload,
  GeneratePayload,
} from './protocol';

export interface EmbeddingCallOptions {
  pooling: 'mean';
  normalize: boolean;
}

export interface InferencePipelines {
  embed(
    input: string | string[],
    options: EmbeddingCallOptions
  ): Promise<{ data: Float32Array | number[] }>;
  generate(
    messages: unknown,
    options: Record<string, unknown>
  ): Promise<unknown>;
  warmupText(): Promise<void>;
}

export interface AIProcessRequestHooks {
  /**
   * Called with the request id when a queued request (embed, generate,
   * warmup-text) leaves the serial inference queue, right before its work
   * begins (DW-211). The utilityProcess entry forwards it to main as a
   * `started` notice so main's execution timeout only counts actual work,
   * not the wait behind another request. Never called for ping.
   */
  onStart?: (id: string) => void;
}

let inferenceQueue: Promise<unknown> = Promise.resolve();

function enqueue<T>(work: () => Promise<T>, onStart: () => void): Promise<T> {
  const start = (): Promise<T> => {
    onStart();
    return work();
  };
  const run = inferenceQueue.then(start, start);
  inferenceQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/**
 * Child-side RPC handler. Inference is serialized so ONNX is never re-entered.
 * Ping stays off the queue so health checks are not blocked by a long generate.
 */
export async function handleAIProcessRequest(
  raw: unknown,
  pipelines: InferencePipelines,
  hooks: AIProcessRequestHooks = {}
): Promise<AIProcessResponse> {
  const request = raw as AIProcessRequest;
  if (!request || typeof request.id !== 'string') {
    return { id: '', success: false, error: 'Malformed AI process request' };
  }

  const onStart = (): void => hooks.onStart?.(request.id);
  try {
    return await dispatchRequest(request, pipelines, onStart);
  } catch (error) {
    return {
      id: request.id,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function dispatchRequest(
  request: AIProcessRequest,
  pipelines: InferencePipelines,
  onStart: () => void
): Promise<AIProcessResponse> {
  switch (request.type) {
    case 'ping':
      return { id: request.id, success: true, result: 'pong' };
    case 'embed':
      return runEmbed(request, pipelines, onStart);
    case 'generate':
      return runGenerate(request, pipelines, onStart);
    case 'warmup-text':
      await enqueue(() => pipelines.warmupText(), onStart);
      return { id: request.id, success: true };
    default:
      return {
        id: request.id,
        success: false,
        error: `Unknown AI process request type: ${String(request.type)}`,
      };
  }
}

async function runEmbed(
  request: AIProcessRequest,
  pipelines: InferencePipelines,
  onStart: () => void
): Promise<AIProcessResponse> {
  const payload = request.payload as EmbedPayload;
  const result = await enqueue(
    () =>
      pipelines.embed(payload.input, {
        pooling: payload.pooling,
        normalize: payload.normalize,
      }),
    onStart
  );
  return { id: request.id, success: true, result };
}

async function runGenerate(
  request: AIProcessRequest,
  pipelines: InferencePipelines,
  onStart: () => void
): Promise<AIProcessResponse> {
  const payload = request.payload as GeneratePayload;
  const result = await enqueue(
    () => pipelines.generate(payload.messages, payload.options),
    onStart
  );
  return { id: request.id, success: true, result };
}
