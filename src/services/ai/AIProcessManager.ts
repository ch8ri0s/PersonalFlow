// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Process Manager
 * Manages Electron utilityProcess for isolated AI operations
 *
 * Features:
 * - Spawns AI worker process using utilityProcess.fork()
 * - MessagePort communication for request/response
 * - Crash recovery with exponential backoff
 * - Health monitoring with configurable intervals
 */

import { utilityProcess, MessageChannelMain } from 'electron';
import type { UtilityProcess, MessagePortMain } from 'electron';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../utils/logger';
import type {
  AIRequest,
  AIResponse,
  AIProcessStatus,
  AIProcessManagerConfig,
  PendingRequest,
  AIExtractedEntity,
} from './AIProcessManager.types';
import {
  AIProcessCrashedError,
  AIProcessUnavailableError,
  AIRequestTimeoutError,
} from './AIProcessManager.types';
import { app } from 'electron';
import { join } from 'node:path';

/**
 * Default configuration values
 */
const DEFAULT_CONFIG: Required<AIProcessManagerConfig> = {
  maxRestartAttempts: 3,
  healthCheckInterval: 10000, // 10 seconds
  healthCheckTimeout: 5000, // 5 seconds
  requestTimeout: 30000, // 30 seconds
  baseRestartDelay: 1000, // 1 second
  workerPath: '',
};

export class AIProcessManager {
  private process: UtilityProcess | null = null;
  private port: MessagePortMain | null = null;
  private pendingRequests: Map<string, PendingRequest> = new Map();
  private restartAttempts = 0;
  private isHealthy = false;
  private isShuttingDown = false;
  private healthCheckTimer: NodeJS.Timeout | null = null;
  private lastHealthCheck: Date | null = null;
  private config: Required<AIProcessManagerConfig>;

  constructor(config?: AIProcessManagerConfig) {
    this.config = { ...DEFAULT_CONFIG, ...config };

    // Determine worker path
    if (!this.config.workerPath) {
      this.config.workerPath = this.getDefaultWorkerPath();
    }
  }

  /**
   * Get the default worker path based on environment
   */
  private getDefaultWorkerPath(): string {
    const isDev = !app.isPackaged;

    if (isDev) {
      // In development, use the compiled output from electron-vite
      return join(app.getAppPath(), 'dist-electron/main/ai-worker.js');
    } else {
      // In production, use the bundled worker
      return join(app.getAppPath(), 'dist-electron/main/ai-worker.js');
    }
  }

  /**
   * Spawn the AI worker process
   */
  async spawn(): Promise<void> {
    if (this.process) {
      logger.warn('AI process already running, skipping spawn');
      return;
    }

    this.isShuttingDown = false;

    try {
      logger.info('Spawning AI worker process', {
        workerPath: this.config.workerPath,
      });

      // Create message channel for communication
      const { port1, port2 } = new MessageChannelMain();

      // Fork the utility process
      this.process = utilityProcess.fork(this.config.workerPath);

      // Set up exit handler for crash recovery
      this.process.on('exit', (code) => this.handleProcessExit(code));

      // Send the MessagePort to the worker
      this.process.postMessage({ type: 'init' }, [port1]);

      // Store our end of the port
      this.port = port2;

      // Set up message handler
      this.port.on('message', (event: { data: AIResponse }) => {
        this.handleResponse(event.data);
      });

      this.port.start();

      // Wait for health check to confirm process is ready
      await this.waitForReady();

      // Start health monitoring
      this.startHealthMonitoring();

      // Reset restart counter on successful spawn
      this.restartAttempts = 0;
      this.isHealthy = true;

      logger.info('AI worker process spawned successfully', {
        pid: this.process.pid,
      });
    } catch (error) {
      logger.error('Failed to spawn AI worker process', { error });
      this.cleanup();
      throw new AIProcessUnavailableError(
        `Failed to spawn AI worker: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    }
  }

  /**
   * Wait for the process to be ready (first successful health check)
   */
  private async waitForReady(): Promise<void> {
    const startTime = Date.now();
    const timeout = this.config.requestTimeout;

    while (Date.now() - startTime < timeout) {
      try {
        const result = await this.sendHealthCheck();
        if (result.success) {
          return;
        }
      } catch {
        // Ignore errors during startup
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    throw new Error('AI worker process failed to become ready');
  }

  /**
   * Send a health check request
   */
  private async sendHealthCheck(): Promise<AIResponse> {
    return this.sendRequest({
      id: uuidv4(),
      type: 'health',
      payload: null,
    });
  }

  /**
   * Send a request to the AI worker process
   */
  async sendRequest(request: AIRequest): Promise<AIResponse> {
    if (!this.port || !this.process) {
      throw new AIProcessUnavailableError('AI process is not running');
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(request.id);
        reject(
          new AIRequestTimeoutError(request.id, this.config.requestTimeout)
        );
      }, this.config.requestTimeout);

      this.pendingRequests.set(request.id, {
        resolve,
        reject,
        timeout,
        createdAt: new Date(),
      });

      this.port!.postMessage(request);
    });
  }

  /**
   * Handle response from AI worker
   */
  private handleResponse(response: AIResponse): void {
    const pending = this.pendingRequests.get(response.id);

    if (pending) {
      clearTimeout(pending.timeout);
      this.pendingRequests.delete(response.id);
      pending.resolve(response);
    }
  }

  /**
   * Handle process exit (crash recovery)
   */
  private handleProcessExit(code: number | null): void {
    logger.warn('AI worker process exited', { code });

    // Reject all pending requests
    this.rejectPendingRequests(new AIProcessCrashedError());

    // Clean up
    this.cleanup();

    // Don't restart if we're shutting down
    if (this.isShuttingDown) {
      return;
    }

    // Attempt restart with exponential backoff
    if (this.restartAttempts < this.config.maxRestartAttempts) {
      const delay = this.calculateBackoffDelay();
      this.restartAttempts++;

      logger.info('Scheduling AI worker restart', {
        attempt: this.restartAttempts,
        maxAttempts: this.config.maxRestartAttempts,
        delayMs: delay,
      });

      setTimeout(
        () =>
          this.spawn().catch((error) => {
            logger.error('Failed to restart AI worker', { error });
          }),
        delay
      );
    } else {
      logger.error(
        'Max restart attempts reached, AI worker will not be restarted'
      );
      this.isHealthy = false;
    }
  }

  /**
   * Calculate exponential backoff delay
   */
  private calculateBackoffDelay(): number {
    // Exponential backoff: 1s, 2s, 4s
    return this.config.baseRestartDelay * Math.pow(2, this.restartAttempts);
  }

  /**
   * Reject all pending requests
   */
  private rejectPendingRequests(error: Error): void {
    for (const [_id, pending] of this.pendingRequests) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pendingRequests.clear();
  }

  /**
   * Start health monitoring interval
   */
  private startHealthMonitoring(): void {
    this.stopHealthMonitoring();

    this.healthCheckTimer = setInterval(async () => {
      try {
        const result = await Promise.race([
          this.sendHealthCheck(),
          new Promise<AIResponse>((_, reject) =>
            setTimeout(
              () => reject(new Error('Health check timeout')),
              this.config.healthCheckTimeout
            )
          ),
        ]);

        if (result.success) {
          this.isHealthy = true;
          this.lastHealthCheck = new Date();
          this.restartAttempts = 0; // Reset counter on successful health check
        } else {
          this.handleHealthCheckFailure('Health check returned failure');
        }
      } catch (error) {
        this.handleHealthCheckFailure(
          error instanceof Error ? error.message : 'Health check failed'
        );
      }
    }, this.config.healthCheckInterval);
  }

  /**
   * Stop health monitoring interval
   */
  private stopHealthMonitoring(): void {
    if (this.healthCheckTimer) {
      clearInterval(this.healthCheckTimer);
      this.healthCheckTimer = null;
    }
  }

  /**
   * Handle health check failure
   */
  private handleHealthCheckFailure(reason: string): void {
    logger.warn('AI worker health check failed', { reason });
    this.isHealthy = false;
  }

  /**
   * Clean up resources
   */
  private cleanup(): void {
    this.stopHealthMonitoring();

    if (this.port) {
      try {
        this.port.close();
      } catch {
        // Ignore close errors
      }
      this.port = null;
    }

    this.process = null;
    this.isHealthy = false;
  }

  /**
   * Shutdown the AI worker process
   */
  async shutdown(): Promise<void> {
    logger.info('Shutting down AI worker process');
    this.isShuttingDown = true;

    // Reject pending requests
    this.rejectPendingRequests(new Error('AI process shutting down'));

    // Kill the process if running
    if (this.process) {
      try {
        this.process.kill();
      } catch {
        // Ignore kill errors
      }
    }

    // Clean up
    this.cleanup();
  }

  /**
   * Get current status
   */
  getStatus(): AIProcessStatus {
    return {
      isRunning: this.process !== null,
      isHealthy: this.isHealthy,
      restartAttempts: this.restartAttempts,
      lastHealthCheck: this.lastHealthCheck || undefined,
      processId: this.process?.pid,
    };
  }

  /**
   * Generate embedding using AI worker
   */
  async generateEmbedding(
    text: string
  ): Promise<{ embedding: number[]; dimensions: number; model: string }> {
    const response = await this.sendRequest({
      id: uuidv4(),
      type: 'embedding',
      payload: { text },
    });

    if (!response.success) {
      throw new Error(response.error || 'Embedding generation failed');
    }

    return response.result as {
      embedding: number[];
      dimensions: number;
      model: string;
    };
  }

  /**
   * Extract entities using AI worker
   */
  async extractEntities(
    text: string,
    entityTypes?: string[]
  ): Promise<AIExtractedEntity[]> {
    const response = await this.sendRequest({
      id: uuidv4(),
      type: 'extraction',
      payload: { text, entityTypes },
    });

    if (!response.success) {
      throw new Error(response.error || 'Entity extraction failed');
    }

    return response.result as AIExtractedEntity[];
  }

  /**
   * Run inference using AI worker
   */
  async inference(
    prompt: string,
    options?: { max_new_tokens?: number; temperature?: number }
  ): Promise<string> {
    const response = await this.sendRequest({
      id: uuidv4(),
      type: 'inference',
      payload: { prompt, options },
    });

    if (!response.success) {
      throw new Error(response.error || 'Inference failed');
    }

    return response.result as string;
  }
}
