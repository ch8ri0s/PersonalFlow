import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerContactCRUDHandlers } from '../../../src/electron/handlers/migrated/contact/contactCRUDHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
    isReady: vi.fn().mockReturnValue(true),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

describe('IPC | contact CRUD (KG-first)', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create a mock factory that stores handlers
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    // Create mock services
    mockServices = {
      kgContactWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
      },
    } as any;

    // Register handlers
    registerContactCRUDHandlers(factory, mockServices);
  });

  it('updates a contact', async () => {
    const mockResult = {
      success: true,
      data: {
        contact: {
          id: 'c_1',
          properties: {
            first_name: 'Ada',
            last_name: 'Lovelace',
            job_title: 'Analyst',
          },
        },
      },
    };

    mockServices.kgContactWorkflowService!.updateContact = vi
      .fn()
      .mockResolvedValue(mockResult);

    const handlerConfig = registeredHandlers.get('kg:workflow:updateContact');
    const result = await handlerConfig.handler({
      contact_id: 'c_1',
      contact_data: { job_title: 'Analyst' },
    });

    expect(result.success).toBe(true);
    expect(
      mockServices.kgContactWorkflowService!.updateContact
    ).toHaveBeenCalledWith(
      'c_1',
      expect.objectContaining({
        contact_data: { job_title: 'Analyst' },
      })
    );
  });

  it('creates a contact', async () => {
    const mockResult = {
      success: true,
      data: {
        contact: {
          id: 'c_2',
          properties: {
            first_name: 'Grace',
            last_name: 'Hopper',
          },
        },
      },
    };

    mockServices.kgContactWorkflowService!.createContact = vi
      .fn()
      .mockResolvedValue(mockResult);

    const handlerConfig = registeredHandlers.get('kg:workflow:createContact');
    const result = await handlerConfig.handler({
      contact_data: { first_name: 'Grace', last_name: 'Hopper' },
    });

    expect(result.success).toBe(true);
    expect(
      mockServices.kgContactWorkflowService!.createContact
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_data: { first_name: 'Grace', last_name: 'Hopper' },
        create_relations: true,
      })
    );
  });
});
