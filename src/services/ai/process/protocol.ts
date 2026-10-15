// SPDX-License-Identifier: EUPL-1.2
/**
 * RPC contract between Electron main and the AI utilityProcess.
 * The child never opens SQLite (AD-2). Main persists embeddings.
 */

export type AIProcessRequestType =
  | 'ping'
  | 'embed'
  | 'generate'
  | 'warmup-text';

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
