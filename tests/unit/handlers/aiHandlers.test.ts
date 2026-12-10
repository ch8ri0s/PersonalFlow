/**
 * AI IPC Handlers Unit Tests
 * Tests for AI and Machine Learning IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { registerAiHandlers } from '../../../src/electron/handlers/migrated/aiHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('AI IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    ({ factory, registeredHandlers } = makeMockFactory());

    mockServices = { kgSettingsService: null } as any;

    // Register handlers
    registerAiHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'ai:getLocalModelInfo',
        'ai:checkHardware',
        'ai:getHardwareProfile',
        'ai:resetHardwareProfile',
        'ai:getPendingHardwareRecommendation',
      ]);
    });
  });

  describe('ai:getLocalModelInfo Handler', () => {
    it('should return local model information', async () => {
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        textGeneration: {
          model: 'onnx-community/gemma-3-1b-it-ONNX',
          parameters: '1B',
          status: 'loaded',
          description: expect.any(String),
        },
        embeddings: {
          model: 'Xenova/all-MiniLM-L6-v2',
          dimensions: 384,
          status: 'loaded',
          description: expect.any(String),
        },
        localFirst: true,
        privacyCompliant: true,
        offlineCapable: true,
      });
    });

    it('should not require any parameters', async () => {
      const handler = registeredHandlers.get('ai:getLocalModelInfo');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
    });
  });
});
