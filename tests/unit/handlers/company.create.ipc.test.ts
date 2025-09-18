import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerAllHandlers } from '../../../src/electron/handlers/indexHandlers';
import type { Services } from '../../../src/types/services';

vi.mock('electron', () => ({
  app: { getPath: vi.fn().mockReturnValue('/tmp') },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

const mainWindowStub = {} as any;

describe('IPC | company:create/getById', () => {
  it('creates a company and retrieves it by id', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const companyService = {
      create: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'co_1', name: 'Analytical Engines' },
      }),
      getById: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'co_1', name: 'Analytical Engines' },
      }),
    } as any;

    const services = {
      companyService,
      contactService: {} as any, // Required for KG handler registration
      knowledgeGraphService: {} as any,
      db: {} as any,
      settingsService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const res = await invoke('kg:query', {
      query: {
        entityType: 'company',
        operation: 'create',
        data: { name: 'Analytical Engines' },
      },
    });
    expect(companyService.create).toHaveBeenCalled();
    expect(res?.success).toBe(true);

    const read = await invoke('kg:query', {
      query: { entityType: 'company', operation: 'get', id: 'co_1' },
    });
    expect(companyService.getById).toHaveBeenCalledWith('co_1');
    expect(read?.success).toBe(true);
  });
});






