/**
 * Export IPC Handlers Unit Tests
 * Story 6-7: Export Contact Graph
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Use the global electron mock from vitest.setup.base.ts
// (local vi.mock('electron') creates a separate instance that the factory doesn't see)

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock metrics and logging
vi.mock('../../../src/utils/metrics', () => ({
  trackIPCRequest: vi.fn(),
}));
vi.mock('../../../src/utils/logging', () => ({
  logIPC: { request: vi.fn(), response: vi.fn(), error: vi.fn() },
  structuredLogger: { error: vi.fn() },
}));

// Mock userSessionManager
vi.mock('../../../src/utils/userSessionManager', () => ({
  UserSessionManager: vi.fn().mockImplementation(() => ({
    getCurrentUserId: vi.fn().mockReturnValue('user_1'),
  })),
  userSessionManager: {
    getCurrentUserId: vi.fn().mockReturnValue('user_1'),
  },
}));

// Mock requestContext
vi.mock('../../../src/utils/requestContext', () => ({
  createRequestContext: vi.fn().mockReturnValue({
    requestId: 'req_1',
    correlationId: 'cor_1',
    userId: 'user_1',
    timestamp: new Date().toISOString(),
  }),
}));

import { ipcMain } from 'electron';
import { registerExportHandlers } from '../../../src/electron/handlers/migrated/exportHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { userSessionManager } from '../../../src/utils/userSessionManager';
import type { Services } from '../../../src/types/serviceManager';

describe('Export Handlers', () => {
  let factory: IPCHandlerFactory;
  let services: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    vi.clearAllMocks();
    registeredHandlers = new Map();

    // Capture handlers registered via factory
    vi.mocked(ipcMain.handle).mockImplementation(
      (channel: string, handler: any) => {
        registeredHandlers.set(channel, handler);
      }
    );

    factory = new IPCHandlerFactory(userSessionManager as any);

    services = {
      db: { isConnected: vi.fn().mockReturnValue(true) } as any,
      kgEntityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            type: 'Contact',
            name: 'John Doe',
            properties: { first_name: 'John', last_name: 'Doe', bio: '' },
            created_at: '2026-02-16T10:00:00.000Z',
            updated_at: '2026-02-16T10:00:00.000Z',
          },
        }),
        queryEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { entities: [], total: 0 },
        }),
        createEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'audit_1', type: 'AuditLog' },
        }),
        countEntities: vi.fn().mockResolvedValue({ success: true, data: 0 }),
      } as any,
      kgRelationshipService: {
        getEntityRelations: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
      } as any,
    } as any;

    registerExportHandlers(factory, services);
  });

  it('should register export:getFields handler', () => {
    expect(registeredHandlers.has('export:getFields')).toBe(true);
  });

  it('should register export:toVCard handler', () => {
    expect(registeredHandlers.has('export:toVCard')).toBe(true);
  });

  it('should register export:toCsv handler', () => {
    expect(registeredHandlers.has('export:toCsv')).toBe(true);
  });

  it('should register 3 export handler channels', () => {
    const exportChannels = Array.from(registeredHandlers.keys()).filter((c) =>
      c.startsWith('export:')
    );
    expect(exportChannels).toHaveLength(3);
  });

  // Story 10.2 AC #4 / W5: default filename must carry the personalflow- prefix.
  // Bypass the factory wrapper (which adds whitelist + rate-limit checks) and
  // invoke the raw handler config directly so we can assert the dialog options.
  it('should use "personalflow-contacts-YYYY-MM-DD.csv" as default export filename', async () => {
    const { dialog } = await import('electron');
    const showSaveDialog = vi.mocked(dialog.showSaveDialog);
    showSaveDialog.mockResolvedValue({
      canceled: true,
      filePath: undefined,
    } as any);

    // Access the internal handler map to bypass the IPC whitelist/validation
    // wrapper — this is intentional for unit-level testing of handler bodies.
    const handlerConfig = (factory as any).handlers.get('export:toCsv');
    expect(handlerConfig).toBeDefined();
    expect(typeof handlerConfig.handler).toBe('function');

    await handlerConfig.handler({
      contact_ids: ['11111111-1111-1111-1111-111111111111'],
      selected_fields: ['first_name'],
    });

    expect(showSaveDialog).toHaveBeenCalledTimes(1);
    const dialogArgs = showSaveDialog.mock.calls[0][0] as any;
    expect(dialogArgs.defaultPath).toMatch(
      /personalflow-contacts-\d{4}-\d{2}-\d{2}\.csv$/
    );
  });
});
