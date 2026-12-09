// SPDX-License-Identifier: EUPL-1.2
/**
 * Electron-side factory for the AI utilityProcess. Main-only: do not import
 * this file from services that unit tests load without electron.
 */
import { app, utilityProcess } from 'electron';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { logger } from '../../utils/logger';
import { AIProcessManager } from '../../services/ai/process/AIProcessManager';
import type { IsolatedInferenceClient } from '../../services/ai/process/protocol';
import { resolveAIProcessModulePath } from './resolveAIProcessModulePath';

export const DEFAULT_EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2';
/**
 * Bundled generation model id. The AD-14 child no longer loads it (Story
 * 91.3, embeddings only); it stays exported for the unreachable main-side
 * bundled code, which Epic 94 deletes by this exact id.
 */
export const DEFAULT_TEXT_MODEL = 'onnx-community/gemma-3-1b-it-ONNX';

let singleton: AIProcessManager | null = null;

export interface SpawnIsolatedInferenceOptions {
  modelsPath: string;
  embeddingModel?: string;
}

export function createElectronAIProcessManager(
  options: SpawnIsolatedInferenceOptions
): AIProcessManager {
  const modulePath = resolveAIProcessModulePath({
    dirname: __dirname,
    cwd: process.cwd(),
    appPath: app.getAppPath(),
    exists: existsSync,
  });

  return new AIProcessManager({
    modulePath,
    fork: () =>
      utilityProcess.fork(modulePath, [], {
        serviceName: 'personalflow-ai',
        env: {
          ...process.env,
          PERSONALFLOW_MODELS_PATH: options.modelsPath,
          PERSONALFLOW_EMBEDDING_MODEL:
            options.embeddingModel ?? DEFAULT_EMBEDDING_MODEL,
        },
      }),
  });
}

/**
 * Spawn the AI utilityProcess. Returns null when fork/ping fails so callers
 * can keep today's in-process Transformers.js path (AD-14 fallback).
 */
export async function spawnIsolatedInference(
  options: SpawnIsolatedInferenceOptions
): Promise<IsolatedInferenceClient | null> {
  const manager = createElectronAIProcessManager(options);
  try {
    await manager.spawn();
    singleton = manager;
    logger.info('AI utilityProcess ready');
    return manager;
  } catch (error) {
    logger.warn('AI utilityProcess unavailable; inference stays in-process', {
      error: error instanceof Error ? error.message : String(error),
    });
    await manager.shutdown().catch(() => undefined);
    return null;
  }
}

export async function shutdownIsolatedInference(): Promise<void> {
  const manager = singleton;
  singleton = null;
  if (!manager) return;
  await manager.shutdown();
  logger.info('AI utilityProcess shut down');
}

/**
 * Boot helper: models live under userData/models with the product default
 * embedding model id. Callers pass app.getPath('userData').
 */
export function isolatedInferenceOptionsForUserData(
  userDataPath: string
): SpawnIsolatedInferenceOptions {
  return {
    modelsPath: path.join(userDataPath, 'models'),
    embeddingModel: DEFAULT_EMBEDDING_MODEL,
  };
}

export async function spawnIsolatedInferenceForUserData(
  userDataPath: string
): Promise<IsolatedInferenceClient | null> {
  return spawnIsolatedInference(
    isolatedInferenceOptionsForUserData(userDataPath)
  );
}
