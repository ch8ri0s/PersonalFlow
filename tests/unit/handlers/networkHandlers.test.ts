/**
 * Unit tests for networkHandlers
 * Story 6-8: Offline Operation
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('electron', () => ({
  net: { isOnline: vi.fn().mockReturnValue(true) },
  ipcMain: { handle: vi.fn(), on: vi.fn(), removeHandler: vi.fn(), removeAllListeners: vi.fn() },
  BrowserWindow: vi.fn(),
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/utils/logging', () => ({
  logIPC: vi.fn(),
  structuredLogger: {
    ipc: { request: vi.fn(), response: vi.fn() },
  },
}));

vi.mock('../../../src/utils/metrics', () => ({
  trackIPCRequest: vi.fn(),
}));

vi.mock('../../../src/electron/windowManager', () => ({
  getMainWindow: vi.fn().mockReturnValue({
    isDestroyed: () => false,
    webContents: { send: vi.fn() },
  }),
}));

import { registerNetworkHandlers } from '../../../src/electron/handlers/migrated/networkHandlers';
import { NetworkStatusService } from '../../../src/services/NetworkStatusService';
import type { Services } from '../../../src/types/serviceManager';

describe('networkHandlers', () => {
  let registeredHandlers: Map<string, (params: any) => Promise<any>>;
  let mockNetworkService: NetworkStatusService;
  let statusChangeCallback: ((is_online: boolean) => void) | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    registeredHandlers = new Map();
    statusChangeCallback = null;

    mockNetworkService = {
      isOnline: vi.fn().mockReturnValue(true),
      onStatusChange: vi.fn((cb: (is_online: boolean) => void) => {
        statusChangeCallback = cb;
        return () => { statusChangeCallback = null; };
      }),
      start: vi.fn(),
      stop: vi.fn(),
    } as unknown as NetworkStatusService;

    const mockFactory = {
      register: vi.fn(({ channel, handler }: any) => {
        registeredHandlers.set(channel, handler);
      }),
    };

    const mockServices: Services = {
      networkStatusService: mockNetworkService,
    } as Services;

    registerNetworkHandlers(mockFactory as any, mockServices);
  });

  describe('app:getNetworkStatus', () => {
    it('should return online status', async () => {
      const handler = registeredHandlers.get('app:getNetworkStatus')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ is_online: true });
    });

    it('should return offline status', async () => {
      (mockNetworkService.isOnline as ReturnType<typeof vi.fn>).mockReturnValue(false);
      const handler = registeredHandlers.get('app:getNetworkStatus')!;
      const result = await handler({});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ is_online: false });
    });
  });

  describe('network status push events', () => {
    it('should register an onStatusChange callback', () => {
      expect(mockNetworkService.onStatusChange).toHaveBeenCalled();
      expect(statusChangeCallback).not.toBeNull();
    });
  });
});
