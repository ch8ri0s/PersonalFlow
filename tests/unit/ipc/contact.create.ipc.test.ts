import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerAllHandlers } from '../../../src/electron/handlers/indexHandlers';
import type { Services } from '../../../src/types/services';

// Mock electron module to avoid real Electron runtime in Vitest
vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

// Minimal mainWindow stub
const mainWindowStub = {} as any;

describe('IPC | contact:create (KG-first path)', () => {
  it('creates a contact and returns a ServiceResult with data', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Mocks for KG-first service path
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
      // If your ContactService calls KG explicitly, provide the methods used there
      createEntity: vi.fn().mockResolvedValue({ id: 'kg_c_1' }),
    } as any;

    // Only the services required by registration branch need to be present
    const services = {
      contactService,
      knowledgeGraphService,
      // Required by early branches we skip via requires checks
      settingsService: {},
      db: {},
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const payload = {
      first_name: 'Ada',
      last_name: 'Lovelace',
      emails: [{ email: 'ada@example.com', label: 'work' }],
    };

    const res = await invoke('contact:create', payload);

    expect(contactService.create).toHaveBeenCalledTimes(1);
    expect(contactService.create).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('c_1');

    // Read-after-write sanity: getById returns the created DTO
    const read = await invoke('contact:getById', 'c_1');
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe('c_1');
  });

  it('rejects invalid payloads via handler schema', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const contactService = {
      create: vi.fn(),
    };

    const services = {
      contactService,
      knowledgeGraphService: {} as any,
      settingsService: {},
      db: {},
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    await expect(
      invoke('contact:create', { first_name: 123 }) // invalid type
    ).resolves.toMatchObject({ success: false });

    expect(contactService.create).not.toHaveBeenCalled();
  });
});


