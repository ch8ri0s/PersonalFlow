// SPDX-License-Identifier: EUPL-1.2
import { randomUUID } from 'node:crypto';
import { logger } from '../../../utils/logger';
import {
  AI_PROCESS_EMBED_TIMEOUT_MS,
  AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS,
  AI_PROCESS_GENERATE_TIMEOUT_MS,
  AI_PROCESS_MAX_RESTARTS,
  AI_PROCESS_PING_TIMEOUT_MS,
  type AIProcessRequest,
  type AIProcessRequestType,
  type AIProcessResponse,
  type EmbedPayload,
  type EmbedResult,
  type ForkFn,
  type GeneratePayload,
  type IsolatedInferenceClient,
  type UtilityChild,
} from './protocol';

export interface AIProcessManagerOptions {
  fork: ForkFn;
  modulePath: string;
  pingTimeoutMs?: number;
  embedTimeoutMs?: number;
  generateTimeoutMs?: number;
  maxRestarts?: number;
  sleep?: (ms: number) => Promise<void>;
  backoffMs?: (attempt: number) => number;
}

interface PendingCall {
  resolve: (value: AIProcessResponse) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const defaultBackoffMs = (attempt: number): number => 1000 * 2 ** attempt;

/**
 * Owns the AI utilityProcess: spawn, ping, RPC, crash restart.
 * Inject `fork` so unit tests never import electron.
 */
export class AIProcessManager implements IsolatedInferenceClient {
  private readonly fork: ForkFn;
  private readonly modulePath: string;
  private readonly pingTimeoutMs: number;
  private readonly embedTimeoutMs: number;
  private readonly generateTimeoutMs: number;
  private readonly maxRestarts: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly backoffMs: (attempt: number) => number;
  private child: UtilityChild | null = null;
  private healthy = false;
  private shuttingDown = false;
  private consecutiveRestarts = 0;
  private spawnInFlight: Promise<void> | null = null;
  private readonly pending = new Map<string, PendingCall>();

  constructor(options: AIProcessManagerOptions) {
    this.fork = options.fork;
    this.modulePath = options.modulePath;
    this.pingTimeoutMs = options.pingTimeoutMs ?? AI_PROCESS_PING_TIMEOUT_MS;
    this.embedTimeoutMs = options.embedTimeoutMs ?? AI_PROCESS_EMBED_TIMEOUT_MS;
    this.generateTimeoutMs =
      options.generateTimeoutMs ?? AI_PROCESS_GENERATE_TIMEOUT_MS;
    this.maxRestarts = options.maxRestarts ?? AI_PROCESS_MAX_RESTARTS;
    this.sleep = options.sleep ?? defaultSleep;
    this.backoffMs = options.backoffMs ?? defaultBackoffMs;
  }

  isAvailable(): boolean {
    return this.child !== null && this.healthy && !this.shuttingDown;
  }

  async spawn(): Promise<void> {
    if (this.shuttingDown) {
      throw new Error('AI process is shut down');
    }
    if (this.spawnInFlight) return this.spawnInFlight;
    this.spawnInFlight = this.doSpawn();
    try {
      await this.spawnInFlight;
    } finally {
      this.spawnInFlight = null;
    }
  }

  async shutdown(): Promise<void> {
    this.shuttingDown = true;
    this.healthy = false;
    this.rejectAll(new Error('AI process shut down'));
    const child = this.child;
    this.child = null;
    child?.kill();
  }

  async embed(payload: EmbedPayload): Promise<{ data: Float32Array }> {
    const response = await this.rpc('embed', payload, this.embedTimeoutMs);
    const data = (response.result as EmbedResult | undefined)?.data;
    if (!data) {
      throw new Error('AI process embed returned no data');
    }
    return {
      data: data instanceof Float32Array ? data : Float32Array.from(data),
    };
  }

  async generate(payload: GeneratePayload): Promise<unknown> {
    const response = await this.rpc(
      'generate',
      payload,
      this.generateTimeoutFor(payload)
    );
    return response.result;
  }

  /**
   * RPC timeout for one generate request (DW-10). The base timeout covers an
   * output budget of {@link AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS}; a
   * request asking for a larger finite `max_new_tokens` scales it linearly
   * (1024 → 2×, 768 → 1.5×) so a raised budget — e.g. the rich-profile retry
   * of a truncated reply — is not cut off by a timeout sized for 512 tokens.
   * Never below the base: an absent, non-number, or ≤512 budget keeps it.
   */
  private generateTimeoutFor(payload: GeneratePayload): number {
    const budget = payload.options.max_new_tokens;
    if (
      typeof budget !== 'number' ||
      !Number.isFinite(budget) ||
      budget <= AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS
    ) {
      return this.generateTimeoutMs;
    }
    return Math.ceil(
      (this.generateTimeoutMs * budget) /
        AI_PROCESS_GENERATE_TIMEOUT_BUDGET_TOKENS
    );
  }

  async warmupText(): Promise<void> {
    await this.rpc('warmup-text', undefined, this.generateTimeoutMs);
  }

  private async rpc(
    type: AIProcessRequestType,
    payload: unknown,
    timeoutMs: number
  ): Promise<AIProcessResponse> {
    if (!this.isAvailable()) {
      throw new Error('AI process is not available');
    }
    const request: AIProcessRequest = { id: randomUUID(), type, payload };
    const response = await this.send(request, timeoutMs);
    if (!response.success) {
      throw new Error(response.error || `AI process ${type} failed`);
    }
    return response;
  }

  private async doSpawn(): Promise<void> {
    const child = this.fork(this.modulePath);
    this.child = child;
    this.healthy = false;
    child.on('message', (payload: unknown) => this.onMessage(payload));
    child.on('exit', () => this.onChildExit(child));

    try {
      const ping: AIProcessRequest = { id: randomUUID(), type: 'ping' };
      const response = await this.send(ping, this.pingTimeoutMs);
      if (!response.success) {
        throw new Error(response.error || 'AI process ping failed');
      }
      this.healthy = true;
      this.consecutiveRestarts = 0;
      logger.info('AI utilityProcess healthy');
    } catch (error) {
      this.child = null;
      this.healthy = false;
      child.kill();
      throw error;
    }
  }

  private onChildExit(child: UtilityChild): void {
    const wasCurrent = this.child === child;
    if (!wasCurrent) return;
    this.child = null;
    this.healthy = false;
    this.rejectAll(new Error('AI process exited'));
    if (!this.shuttingDown) {
      void this.scheduleRestart();
    }
  }

  private async scheduleRestart(): Promise<void> {
    if (this.consecutiveRestarts >= this.maxRestarts) {
      logger.warn('AI utilityProcess exceeded max restarts; staying down');
      return;
    }
    const delay = this.backoffMs(this.consecutiveRestarts);
    this.consecutiveRestarts += 1;
    await this.sleep(delay);
    if (this.shuttingDown) return;
    try {
      await this.spawn();
    } catch (error) {
      logger.warn('AI utilityProcess restart failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      void this.scheduleRestart();
    }
  }

  private send(
    request: AIProcessRequest,
    timeoutMs: number
  ): Promise<AIProcessResponse> {
    const child = this.child;
    if (!child) {
      return Promise.reject(new Error('AI process is not running'));
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(request.id);
        reject(new Error(`AI process timeout (${request.type})`));
      }, timeoutMs);
      this.pending.set(request.id, { resolve, reject, timer });
      child.postMessage(request);
    });
  }

  private onMessage(payload: unknown): void {
    const response = payload as AIProcessResponse;
    if (!response || typeof response.id !== 'string') return;
    const pending = this.pending.get(response.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(response.id);
    pending.resolve(response);
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}
