import { vi, describe, test, expect, beforeEach } from 'vitest';
import { registerSystemHandlers } from '../../../src/electron/handlers/migrated/systemHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('System settings handler validation', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;

  beforeEach(() => {
    ({ factory } = makeMockFactory());

    // Create mock services
    mockServices = {
      kgSettingsService: {
        getSettings: vi.fn(),
        saveSettings: vi.fn().mockResolvedValue({ success: true }),
      },
      db: {
        resetDatabase: vi.fn().mockResolvedValue({ success: true }),
      },
    } as any;
  });

  test('registerSystemHandlers completes without error', () => {
    expect(() => registerSystemHandlers(factory, mockServices)).not.toThrow();
  });

  test('registers system handlers', () => {
    registerSystemHandlers(factory, mockServices);
    expectRegisteredChannels(factory, [
      'system:openExternal',
      'kg:system:isReady',
      'kg:subscribe',
      'kg:unsubscribe',
      'kg:entity:getByType',
      'kg:system:operation',
      // 'kg:system:exportPlaintextDb' is dev-only (NODE_ENV==='development'
      // && !app.isPackaged), so it is not registered under the test env.
      'kg:system:storageStats',
      // Test-only reset channel: registered here because NODE_ENV==='test'
      // && !app.isPackaged satisfies isTestEnvironment.
      'kg:system:resetTestState',
      'kg:system:execTestSql',
    ]);
  });
});
