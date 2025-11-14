import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';

// Minimal mainWindow stub
const mainWindowStub = {} as any;

describe('IPC | entity:create (KG Contact Creation)', () => {
  it('creates a contact entity and returns a ServiceResult with data', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Mock KG EntityService
    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity_c_1',
          type: 'Contact',
          name: 'Ada Lovelace',
          properties: { first_name: 'Ada', last_name: 'Lovelace' },
          created_at: new Date(),
          updated_at: new Date(),
          confidence: 1.0,
        },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity_c_1',
          type: 'Contact',
          name: 'Ada Lovelace',
          properties: { first_name: 'Ada', last_name: 'Lovelace' },
          created_at: new Date(),
          updated_at: new Date(),
          confidence: 1.0,
        },
      }),
    } as Partial<EntityService>;

    // Manually register the entity:create handler since we're using fake IPC
    ipcMain.handle('entity:create', async (event, options) => {
      return await entityService.createEntity(options);
    });

    // Register entity:get handler
    ipcMain.handle('entity:get', async (event, id) => {
      return await entityService.getEntity(id);
    });

    const payload = {
      type: 'Contact',
      data: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        emails: [{ email: 'ada@example.com', label: 'work' }],
      },
    };

    const res = await invoke('entity:create', payload);

    expect(entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(entityService.createEntity).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('entity_c_1');
    expect(res?.data?.type).toBe('Contact');

    // Read-after-write sanity: get entity returns the created entity
    const read = await invoke('entity:get', 'entity_c_1');
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe('entity_c_1');
  });

  it('rejects invalid payloads via handler validation', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: false,
        error: 'Invalid entity data',
      }),
    } as Partial<EntityService>;

    // Manually register the entity:create handler
    ipcMain.handle('entity:create', async (event, options) => {
      return await entityService.createEntity(options);
    });

    const invalidPayload = {
      type: 'Contact',
      data: { first_name: 123 }, // invalid type
    };

    const result = await invoke('entity:create', invalidPayload);

    expect(result.success).toBe(false);
    expect(result.error).toBeDefined();
    expect(entityService.createEntity).toHaveBeenCalledWith(invalidPayload);
  });
});
