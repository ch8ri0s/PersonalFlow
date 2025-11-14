import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';

const mainWindowStub = {} as any;

describe('IPC | entity:create (KG Company Creation)', () => {
  it('creates a company entity and returns a ServiceResult', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'entity_co_1',
          type: 'Company',
          name: 'Analytical Engines Ltd',
          properties: { name: 'Analytical Engines Ltd' },
          created_at: new Date(),
          updated_at: new Date(),
          confidence: 1.0,
        },
      }),
    } as Partial<EntityService>;

    // Manually register the entity:create handler
    ipcMain.handle('entity:create', async (event, options) => {
      return await entityService.createEntity(options);
    });

    const payload = {
      type: 'Company',
      data: { name: 'Analytical Engines Ltd' },
    };
    const res = await invoke('entity:create', payload);

    expect(entityService.createEntity).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('entity_co_1');
    expect(res?.data?.type).toBe('Company');
  });
});
