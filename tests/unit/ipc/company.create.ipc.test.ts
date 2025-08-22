import { describe, it, expect, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerAllHandlers } from '../../../src/electron/handlers/indexHandlers';
import type { Services } from '../../../src/types/services';

const mainWindowStub = {} as any;

describe('IPC | company:create (KG-first path)', () => {
  it('creates a company and returns a ServiceResult', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const companyService = {
      create: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'co_1', name: 'Analytical Engines Ltd' },
      }),
    } as any;

    const services = {
      companyService,
      knowledgeGraphService: {} as any,
      settingsService: {},
      db: {},
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const payload = { name: 'Analytical Engines Ltd' };
    const res = await invoke('company:create', payload);

    expect(companyService.create).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.id).toBe('co_1');
  });
});


