/**
 * AIProcessManager Unit Tests
 * Tests for AI worker process management with crash recovery
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type {
  AIRequest,
  AIResponse,
  AIProcessStatus,
} from '../../../../src/services/ai/AIProcessManager.types';
import {
  AIProcessCrashedError,
  AIProcessUnavailableError,
  AIRequestTimeoutError,
} from '../../../../src/services/ai/AIProcessManager.types';

// Mock Electron's utilityProcess and MessageChannelMain
const mockProcess = {
  pid: 12345,
  on: vi.fn(),
  kill: vi.fn(),
  postMessage: vi.fn(),
};

const mockPort1 = {
  on: vi.fn(),
  start: vi.fn(),
  close: vi.fn(),
  postMessage: vi.fn(),
};

const mockPort2 = {
  on: vi.fn(),
  start: vi.fn(),
  close: vi.fn(),
  postMessage: vi.fn(),
};

// Use class mock for MessageChannelMain (it's used with 'new' keyword)
class MockMessageChannelMain {
  port1 = mockPort1;
  port2 = mockPort2;
}

vi.mock('electron', () => ({
  utilityProcess: {
    fork: vi.fn(() => mockProcess),
  },
  MessageChannelMain: MockMessageChannelMain,
  app: {
    isPackaged: false,
    getAppPath: vi.fn(() => '/test/app/path'),
  },
}));

vi.mock('uuid', () => ({
  v4: vi.fn(() => 'test-uuid-123'),
}));

describe('AIProcessManager', () => {
  let AIProcessManager: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers();

    // Reset mocks
    mockProcess.on.mockClear();
    mockProcess.kill.mockClear();
    mockProcess.postMessage.mockClear();
    mockPort1.on.mockClear();
    mockPort1.start.mockClear();
    mockPort1.close.mockClear();
    mockPort1.postMessage.mockClear();
    mockPort2.on.mockClear();
    mockPort2.start.mockClear();
    mockPort2.close.mockClear();
    mockPort2.postMessage.mockClear();

    // Dynamic import to get fresh module
    const module = await import('../../../../src/services/ai/AIProcessManager');
    AIProcessManager = module.AIProcessManager;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  describe('Constructor & Configuration', () => {
    it('should initialize with default configuration', () => {
      const manager = new AIProcessManager();
      const status = manager.getStatus();

      expect(status.isRunning).toBe(false);
      expect(status.isHealthy).toBe(false);
      expect(status.restartAttempts).toBe(0);
    });

    it('should accept custom configuration', () => {
      const manager = new AIProcessManager({
        maxRestartAttempts: 5,
        healthCheckInterval: 5000,
        healthCheckTimeout: 2000,
        requestTimeout: 60000,
      });

      expect(manager).toBeDefined();
      const status = manager.getStatus();
      expect(status.isRunning).toBe(false);
    });
  });

  describe('Process Spawning', () => {
    it('should spawn utility process on spawn()', async () => {
      const manager = new AIProcessManager();

      // Setup mock for health check response
      mockPort2.on.mockImplementation((event: string, callback: Function) => {
        if (event === 'message') {
          // Simulate successful health check
          setTimeout(() => {
            callback({
              data: { id: 'test-uuid-123', success: true, result: 'pong' },
            });
          }, 10);
        }
      });

      const spawnPromise = manager.spawn();

      // Advance timers to trigger health check response
      await vi.advanceTimersByTimeAsync(100);

      await spawnPromise;

      const status = manager.getStatus();
      expect(status.isRunning).toBe(true);
      expect(status.processId).toBe(12345);
    });

    it('should not spawn if already running', async () => {
      const manager = new AIProcessManager();

      // Setup mock for health check response
      mockPort2.on.mockImplementation((event: string, callback: Function) => {
        if (event === 'message') {
          setTimeout(() => {
            callback({
              data: { id: 'test-uuid-123', success: true, result: 'pong' },
            });
          }, 10);
        }
      });

      const spawnPromise = manager.spawn();
      await vi.advanceTimersByTimeAsync(100);
      await spawnPromise;

      // Try to spawn again
      const { utilityProcess } = await import('electron');
      const forkCallCount = (utilityProcess.fork as any).mock.calls.length;

      await manager.spawn();

      // Should not have called fork again
      expect((utilityProcess.fork as any).mock.calls.length).toBe(
        forkCallCount
      );
    });

    it('should setup exit handler for crash recovery', async () => {
      const manager = new AIProcessManager();

      // Setup mock for health check response
      mockPort2.on.mockImplementation((event: string, callback: Function) => {
        if (event === 'message') {
          setTimeout(() => {
            callback({
              data: { id: 'test-uuid-123', success: true, result: 'pong' },
            });
          }, 10);
        }
      });

      const spawnPromise = manager.spawn();
      await vi.advanceTimersByTimeAsync(100);
      await spawnPromise;

      // Verify exit handler was registered
      expect(mockProcess.on).toHaveBeenCalledWith('exit', expect.any(Function));
    });
  });

  describe('Request Handling', () => {
    it('should throw AIProcessUnavailableError when not running', async () => {
      const manager = new AIProcessManager();

      const request: AIRequest = {
        id: 'req-1',
        type: 'health',
        payload: null,
      };

      await expect(manager.sendRequest(request)).rejects.toThrow(
        AIProcessUnavailableError
      );
    });
  });

  describe('Crash Recovery', () => {
    it('should calculate exponential backoff correctly', () => {
      const manager = new AIProcessManager({
        baseRestartDelay: 1000,
      });

      // Access private method via any
      const calculateBackoff = (manager as any).calculateBackoffDelay.bind(
        manager
      );

      // First attempt: 1000 * 2^0 = 1000
      (manager as any).restartAttempts = 0;
      expect(calculateBackoff()).toBe(1000);

      // Second attempt: 1000 * 2^1 = 2000
      (manager as any).restartAttempts = 1;
      expect(calculateBackoff()).toBe(2000);

      // Third attempt: 1000 * 2^2 = 4000
      (manager as any).restartAttempts = 2;
      expect(calculateBackoff()).toBe(4000);
    });
  });

  describe('Status Reporting', () => {
    it('should report correct initial status', () => {
      const manager = new AIProcessManager();
      const status = manager.getStatus();

      expect(status).toMatchObject({
        isRunning: false,
        isHealthy: false,
        restartAttempts: 0,
      });
      expect(status.processId).toBeUndefined();
      expect(status.lastHealthCheck).toBeUndefined();
    });
  });

  describe('Shutdown', () => {
    it('should shutdown gracefully', async () => {
      const manager = new AIProcessManager();

      // Setup mock for health check response
      mockPort2.on.mockImplementation((event: string, callback: Function) => {
        if (event === 'message') {
          setTimeout(() => {
            callback({
              data: { id: 'test-uuid-123', success: true, result: 'pong' },
            });
          }, 10);
        }
      });

      const spawnPromise = manager.spawn();
      await vi.advanceTimersByTimeAsync(100);
      await spawnPromise;

      await manager.shutdown();

      const status = manager.getStatus();
      expect(status.isRunning).toBe(false);
      expect(mockProcess.kill).toHaveBeenCalled();
    });

    it('should handle shutdown when not running', async () => {
      const manager = new AIProcessManager();

      // Should not throw
      await expect(manager.shutdown()).resolves.toBeUndefined();
    });
  });

  describe('Convenience Methods', () => {
    it('should have generateEmbedding method', () => {
      const manager = new AIProcessManager();
      expect(typeof manager.generateEmbedding).toBe('function');
    });

    it('should have extractEntities method', () => {
      const manager = new AIProcessManager();
      expect(typeof manager.extractEntities).toBe('function');
    });

    it('should have inference method', () => {
      const manager = new AIProcessManager();
      expect(typeof manager.inference).toBe('function');
    });
  });
});

describe('AIProcessManager Error Types', () => {
  describe('AIProcessCrashedError', () => {
    it('should have correct name and message', () => {
      const error = new AIProcessCrashedError();
      expect(error.name).toBe('AIProcessCrashedError');
      expect(error.message).toBe('AI process crashed unexpectedly');
    });
  });

  describe('AIProcessUnavailableError', () => {
    it('should have correct name and custom message', () => {
      const error = new AIProcessUnavailableError('Custom message');
      expect(error.name).toBe('AIProcessUnavailableError');
      expect(error.message).toBe('Custom message');
    });
  });

  describe('AIRequestTimeoutError', () => {
    it('should have correct name and message with request ID', () => {
      const error = new AIRequestTimeoutError('req-123', 5000);
      expect(error.name).toBe('AIRequestTimeoutError');
      expect(error.message).toBe('AI request req-123 timed out after 5000ms');
      expect(error.requestId).toBe('req-123');
      expect(error.timeout).toBe(5000);
    });
  });
});

describe('AI Worker Request Types', () => {
  it('should support health request type', () => {
    const request: AIRequest = {
      id: 'health-1',
      type: 'health',
      payload: null,
    };

    expect(request.type).toBe('health');
  });

  it('should support embedding request type', () => {
    const request: AIRequest = {
      id: 'embed-1',
      type: 'embedding',
      payload: { text: 'Test text' },
    };

    expect(request.type).toBe('embedding');
    expect((request.payload as any).text).toBe('Test text');
  });

  it('should support extraction request type', () => {
    const request: AIRequest = {
      id: 'extract-1',
      type: 'extraction',
      payload: {
        text: 'John Doe works at Acme Corp',
        entityTypes: ['Contact', 'Company'],
      },
    };

    expect(request.type).toBe('extraction');
  });

  it('should support inference request type', () => {
    const request: AIRequest = {
      id: 'infer-1',
      type: 'inference',
      payload: {
        prompt: 'Summarize this text',
        options: { max_new_tokens: 100 },
      },
    };

    expect(request.type).toBe('inference');
  });
});

describe('AI Worker Response Types', () => {
  it('should handle successful response', () => {
    const response: AIResponse = {
      id: 'req-1',
      success: true,
      result: {
        embedding: [0.1, 0.2, 0.3],
        dimensions: 384,
        model: 'test-model',
      },
    };

    expect(response.success).toBe(true);
    expect(response.result).toBeDefined();
    expect(response.error).toBeUndefined();
  });

  it('should handle error response', () => {
    const response: AIResponse = {
      id: 'req-1',
      success: false,
      error: 'Failed to generate embedding',
    };

    expect(response.success).toBe(false);
    expect(response.error).toBe('Failed to generate embedding');
    expect(response.result).toBeUndefined();
  });
});
