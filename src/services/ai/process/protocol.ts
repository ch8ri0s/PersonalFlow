// SPDX-License-Identifier: EUPL-1.2
/**
 * RPC contract between Electron main and the AI utilityProcess.
 * The child never opens SQLite (AD-2). Main persists embeddings.
 */

export type AIProcessRequestType =
  'ping' | 'embed' | 'generate' | 'warmup-text';

export interface AIProcessRequest {
  id: string;
  type: AIProcessRequestType;
  payload?: unknown;
}

export interface AIProcessResponse {
  id: string;
  success: boolean;
  result?: unknown;
  error?: string;
}

/**
 * Request types the child runs through its single serial inference queue
 * (DW-211). Each of them sends an {@link AIProcessStartedNotice} when it is
 * dequeued; ping stays off the queue (and sends none) so health checks are
 * never blocked behind a long generation.
 */
export const AI_PROCESS_QUEUED_REQUEST_TYPES: ReadonlySet<AIProcessRequestType> =
  new Set<AIProcessRequestType>(['embed', 'generate', 'warmup-text']);

/**
 * Child → main notification sent the moment a queued request leaves the
 * serial inference queue, right before its work begins (DW-211). Main arms
 * the per-type execution timeout on receipt, so time spent waiting behind
 * another request no longer counts against it.
 */
export interface AIProcessStartedNotice {
  id: string;
  started: true;
}

export function isAIProcessStartedNotice(
  message: unknown
): message is AIProcessStartedNotice {
  if (typeof message !== 'object' || message === null) return false;
  const candidate = message as Partial<AIProcessStartedNotice>;
  return typeof candidate.id === 'string' && candidate.started === true;
}

export interface EmbedPayload {
  input: string | string[];
  pooling: 'mean';
  normalize: boolean;
}

export interface EmbedResult {
  data: number[] | Float32Array;
}

export interface GeneratePayload {
  messages: unknown;
  options: Record<string, unknown>;
}

export const AI_PROCESS_PING_TIMEOUT_MS = 5_000;
export const AI_PROCESS_EMBED_TIMEOUT_MS = 30_000;
export const AI_PROCESS_GENERATE_TIMEOUT_MS = 60_000;
/**
 * Backstop for a queued request that never reports `started` (DW-211). The
 * embed/generate execution timeouts only start once the child dequeues the
 * request; this bounds the wait in the child's serial queue so a wedged
 * queue still rejects the caller eventually instead of hanging forever.
 */
export const AI_PROCESS_QUEUE_TIMEOUT_MS = 10 * 60_000;
/**
 * Output-token budget the base generate timeout covers (DW-10). A generate
 * request asking for more `max_new_tokens` gets a linearly scaled RPC timeout
 * (1024 → 2×) so a raised budget is not turned into a timeout; every request
 * at or below this budget keeps the base timeout (hang detection unchanged).
 */
export const AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS = 512;
export const AI_PROCESS_MAX_RESTARTS = 3;

export interface UtilityChild {
  postMessage(message: unknown): void;
  on(event: 'message' | 'exit', listener: (...args: unknown[]) => void): void;
  kill(): void;
}

export type ForkFn = (modulePath: string) => UtilityChild;

/**
 * Inference-only client. Main still owns SQLite writes (AD-2).
 * Implementations must not open the database.
 */
export interface IsolatedInferenceClient {
  isAvailable(): boolean;
  embed(payload: EmbedPayload): Promise<{ data: Float32Array }>;
  generate(payload: GeneratePayload): Promise<unknown>;
  warmupText(): Promise<void>;
}
