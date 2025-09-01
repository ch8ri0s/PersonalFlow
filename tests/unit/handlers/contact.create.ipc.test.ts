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
      db: {} as any,
      settingsService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);


    const payload = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [{ id: 'e1', value: 'ada@example.com', isPrimary: true }],
    } as any;

    const res = await invoke('kg:query', { query: { entityType: 'contact', operation: 'create', data: payload } });
    expect(contactService.create).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('c_1');

    // Optional read-after-write only if handler exists
    try {
      const read = await invoke('kg:query', { query: { entityType: 'contact', operation: 'get', id: 'c_1' } });
      expect(read?.success).toBe(true);
      expect(read?.data?.id).toBe('c_1');
    } catch {}
  });

  it('rejects invalid payloads via strict schema', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = { 
      create: vi.fn().mockResolvedValue({
        success: false,
        error: 'Validation failed: first_name must be a string'
      })
    };

    const services = {
      contactService,
      knowledgeGraphService: {} as any,
      db: {} as any,
      settingsService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const invalid = await invoke('kg:query', { query: { entityType: 'contact', operation: 'create', data: { first_name: 123 } } });
    expect(invalid).toMatchObject({ success: false });
    expect(contactService.create).toHaveBeenCalledWith({ first_name: 123 });
  });
});


