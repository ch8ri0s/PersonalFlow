import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerAllHandlers } from '../../../src/electron/handlers/indexHandlers';
import type { Services } from '../../../src/types/services';

// Mock electron to avoid real runtime and provide app.getPath for services needing it
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

const mainWindowStub = {} as any;

describe('IPC | contact:create (KG-first path)', () => {
  it('creates a contact and supports read-after-write', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = {
      create: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'c_1', first_name: 'Ada', last_name: 'Lovelace' },
      }),
      getById: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'c_1', first_name: 'Ada', last_name: 'Lovelace' },
      }),
    };

    const knowledgeGraphService = {
      createEntity: vi.fn().mockResolvedValue({ id: 'kg_c_1' }),
    } as any;

    // Only provide services needed so unrelated handler groups are skipped
    const services = {
      contactService,
      knowledgeGraphService,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const payload = {
      first_name: 'Ada',
      last_name: 'Lovelace',
      emails: [{ email: 'ada@example.com', label: 'work' }],
    };

    const res = await invoke('contact:create', payload);
    expect(contactService.create).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('c_1');

    const read = await invoke('contact:getById', 'c_1');
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe('c_1');
  });

  it('rejects invalid payloads via strict schema', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = { create: vi.fn() };

    const services = {
      contactService,
      knowledgeGraphService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const invalid = await invoke('contact:create', { first_name: 123 });
    expect(invalid?.success).toBe(false);
    expect(contactService.create).not.toHaveBeenCalled();
  });
});


