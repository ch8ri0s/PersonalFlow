// SPDX-License-Identifier: EUPL-1.2
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fork = vi.fn();
const getAppPath = vi.fn(() => '/mock-app');
const resolveModulePathMock = vi.fn(() => '/virtual/aiProcess.js');
let nextSpawn: () => Promise<void> = async () => undefined;

vi.mock('electron', () => ({
  app: {
    getAppPath: (...args: unknown[]) => getAppPath(...args),
    getPath: vi.fn(() => '/tmp/test-userdata'),
  },
  utilityProcess: {
    fork: (...args: unknown[]) => fork(...args),
  },
}));

vi.mock(
  '../../../../src/electron/aiProcess/resolveAIProcessModulePath',
  () => ({
    resolveAIProcessModulePath: (...args: unknown[]) =>
      resolveModulePathMock(...args),
  })
);

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

type ManagerOptions = {
  fork: () => unknown;
  modulePath: string;
};

const managerInstances: Array<{
  spawn: ReturnType<typeof vi.fn>;
  shutdown: ReturnType<typeof vi.fn>;
  options: ManagerOptions;
}> = [];

vi.mock('../../../../src/services/ai/process/AIProcessManager', () => {
  class MockAIProcessManager {
    options: ManagerOptions;
    spawn: ReturnType<typeof vi.fn>;
    shutdown: ReturnType<typeof vi.fn>;

    constructor(options: ManagerOptions) {
      this.options = options;
      this.spawn = vi.fn(() => nextSpawn());
      this.shutdown = vi.fn().mockResolvedValue(undefined);
      managerInstances.push(this);
    }
  }
  return { AIProcessManager: MockAIProcessManager };
});

import {
  createElectronAIProcessManager,
  isolatedInferenceOptionsForUserData,
  shutdownIsolatedInference,
  spawnIsolatedInference,
  spawnIsolatedInferenceForUserData,
} from '../../../../src/electron/aiProcess/createElectronAIProcess';
import { AIProcessManager } from '../../../../src/services/ai/process/AIProcessManager';
import { logger } from '../../../../src/utils/logger';

describe('createElectronAIProcess', () => {
  beforeEach(() => {
    managerInstances.length = 0;
    nextSpawn = async () => undefined;
    fork.mockReset();
    getAppPath.mockClear();
    resolveModulePathMock.mockClear();
    vi.mocked(logger.info).mockClear();
    vi.mocked(logger.warn).mockClear();
  });

  afterEach(async () => {
    await shutdownIsolatedInference();
  });

  it('createElectronAIProcessManager resolves the entry and forks with model env', () => {
    const manager = createElectronAIProcessManager({
      modelsPath: '/models',
      embeddingModel: 'embed-model',
    });

    expect(resolveModulePathMock).toHaveBeenCalledWith(
      expect.objectContaining({
        appPath: '/mock-app',
        cwd: process.cwd(),
      })
    );
    expect(manager).toBeInstanceOf(AIProcessManager);

    const child = { pid: 1 };
    fork.mockReturnValue(child);
    const forked = managerInstances[0]!.options.fork();

    expect(fork).toHaveBeenCalledWith('/virtual/aiProcess.js', [], {
      serviceName: 'personalflow-ai',
      env: expect.objectContaining({
        PERSONALFLOW_MODELS_PATH: '/models',
        PERSONALFLOW_EMBEDDING_MODEL: 'embed-model',
      }),
    });
    expect(forked).toBe(child);
  });

  it('never passes a text model to the child (Story 91.3: embeddings only)', () => {
    createElectronAIProcessManager({ modelsPath: '/models' });
    fork.mockReturnValue({});
    managerInstances[0]!.options.fork();

    const forkOptions = fork.mock.calls[0]![2] as {
      env: Record<string, string | undefined>;
    };
    expect(forkOptions.env).not.toHaveProperty('PERSONALFLOW_TEXT_MODEL');
  });

  it('uses the default embedding model id when omitted', () => {
    createElectronAIProcessManager({ modelsPath: '/models' });
    fork.mockReturnValue({});
    managerInstances[0]!.options.fork();

    expect(fork).toHaveBeenCalledWith(
      '/virtual/aiProcess.js',
      [],
      expect.objectContaining({
        env: expect.objectContaining({
          PERSONALFLOW_EMBEDDING_MODEL: 'Xenova/all-MiniLM-L6-v2',
        }),
      })
    );
  });

  it('spawnIsolatedInference returns the manager when spawn succeeds', async () => {
    const client = await spawnIsolatedInference({ modelsPath: '/models' });

    expect(client).toBe(managerInstances[0]);
    expect(managerInstances[0]!.spawn).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith('AI utilityProcess ready');
  });

  it('spawnIsolatedInference returns null and shuts down when spawn fails', async () => {
    nextSpawn = async () => {
      throw new Error('fork failed');
    };

    const client = await spawnIsolatedInference({ modelsPath: '/models' });

    expect(client).toBeNull();
    expect(managerInstances[0]!.shutdown).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith(
      'AI utilityProcess unavailable; inference stays in-process',
      { error: 'fork failed' }
    );
  });

  it('spawnIsolatedInference stringifies non-Error spawn failures', async () => {
    nextSpawn = async () => {
      throw 'boom';
    };

    await spawnIsolatedInference({ modelsPath: '/models' });

    expect(logger.warn).toHaveBeenCalledWith(
      'AI utilityProcess unavailable; inference stays in-process',
      { error: 'boom' }
    );
  });

  it('isolatedInferenceOptionsForUserData builds modelsPath and defaults', async () => {
    expect(isolatedInferenceOptionsForUserData('/tmp/userdata')).toEqual({
      modelsPath: '/tmp/userdata/models',
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
    });

    const client = await spawnIsolatedInferenceForUserData('/tmp/userdata');
    expect(client).toBe(managerInstances.at(-1));
    expect(managerInstances.at(-1)!.spawn).toHaveBeenCalledOnce();
  });

  it('shutdownIsolatedInference is a no-op without a live singleton', async () => {
    await expect(shutdownIsolatedInference()).resolves.toBeUndefined();
    expect(logger.info).not.toHaveBeenCalledWith('AI utilityProcess shut down');
  });

  it('shutdownIsolatedInference shuts down a previously spawned manager', async () => {
    await spawnIsolatedInference({ modelsPath: '/models' });
    const manager = managerInstances[0]!;

    await shutdownIsolatedInference();

    expect(manager.shutdown).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith('AI utilityProcess shut down');

    await shutdownIsolatedInference();
    expect(manager.shutdown).toHaveBeenCalledOnce();
  });
});
