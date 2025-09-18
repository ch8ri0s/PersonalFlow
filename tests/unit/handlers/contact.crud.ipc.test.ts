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

describe('IPC | contact CRUD (KG-first)', () => {
  it('updates a contact and gets by id', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = {
      update: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'c_1',
          firstName: 'Ada',
          lastName: 'Lovelace',
          jobTitle: 'Analyst',
        },
      }),
      getById: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'c_1',
          firstName: 'Ada',
          lastName: 'Lovelace',
          jobTitle: 'Analyst',
        },
      }),
    };

    const services = {
      contactService,
      knowledgeGraphService: {} as any,
      db: {} as any,
      settingsService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const res = await invoke('kg:query', {
      query: {
        entityType: 'contact',
        operation: 'update',
        id: 'c_1',
        data: { jobTitle: 'Analyst' },
      },
    });
    expect(contactService.update).toHaveBeenCalledWith('c_1', {
      jobTitle: 'Analyst',
    });
    expect(res?.success).toBe(true);

    const read = await invoke('kg:query', {
      query: { entityType: 'contact', operation: 'get', id: 'c_1' },
    });
    expect(contactService.getById).toHaveBeenCalledWith('c_1');
    expect(read?.success).toBe(true);
  });

  it('searches contacts', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = {
      search: vi
        .fn()
        .mockResolvedValue({ success: true, data: [{ id: 'c_1' }] }),
    };

    const services = {
      contactService,
      knowledgeGraphService: {} as any,
      db: {} as any,
      settingsService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const res = await invoke('kg:query', {
      query: { entityType: 'contact', operation: 'search', searchTerm: 'ada' },
    });
    expect(contactService.search).toHaveBeenCalledWith('ada');
    expect(res?.success).toBe(true);
  });
});






