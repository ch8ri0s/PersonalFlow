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

describe('IPC | entity:create Company (KG-first)', () => {
  it('creates a Company entity and retrieves it by id', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    // Mock KG services only - no legacy services
    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-co_1',
          type: 'Company',
          name: 'Analytical Engines',
          properties: {
            name: 'Analytical Engines',
            industry: 'Technology',
            founded: '1837',
          },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'company-co_1',
          type: 'Company',
          name: 'Analytical Engines',
          properties: {
            name: 'Analytical Engines',
            industry: 'Technology',
            founded: '1837',
          },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    };

    const workflowService = {
      createCompany: vi.fn().mockResolvedValue({
        success: true,
        data: {
          company: {
            id: 'company-co_1',
            type: 'Company',
            name: 'Analytical Engines',
            properties: {
              name: 'Analytical Engines',
              industry: 'Technology',
              founded: '1837',
            },
          },
          relations: [],
        },
      }),
    };

    // KG services only
    const services = {
      entityService,
      relationshipService: {} as any,
      workflowService,
      searchService: {} as any,
      intelligenceService: {} as any,
      settingsService: {} as any,
      userService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    // Test entity creation
    const res = await invoke('entity:create', {
      type: 'Company',
      data: {
        name: 'Analytical Engines',
        industry: 'Technology',
        founded: '1837',
      },
    });

    expect(entityService.createEntity).toHaveBeenCalledWith('Company', {
      name: 'Analytical Engines',
      industry: 'Technology',
      founded: '1837',
    });
    expect(res?.success).toBe(true);
    expect(res?.data?.type).toBe('Company');
    expect(res?.data?.name).toBe('Analytical Engines');

    // Test entity retrieval
    const read = await invoke('entity:get', { id: 'company-co_1' });

    expect(entityService.getEntity).toHaveBeenCalledWith('company-co_1');
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe('company-co_1');
    expect(read?.data?.name).toBe('Analytical Engines');
  });

  it('creates Company using WorkflowService with additional processing', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const workflowService = {
      createCompany: vi.fn().mockResolvedValue({
        success: true,
        data: {
          company: {
            id: 'company-co_2',
            type: 'Company',
            name: 'Ada Corp',
            properties: {
              name: 'Ada Corp',
              industry: 'Software',
              website: 'https://ada-corp.com',
              size: '50-100 employees',
            },
          },
          website: {
            id: 'website-w_1',
            type: 'Website',
            properties: {
              url: 'https://ada-corp.com',
              is_primary: true,
            },
          },
          relations: [{
            id: 'relation-1',
            from_entity_id: 'company-co_2',
            to_entity_id: 'website-w_1',
            relation_type: 'has_website',
            properties: { is_primary: true },
          }],
        },
      }),
    };

    const services = {
      entityService: {} as any,
      relationshipService: {} as any,
      workflowService,
      searchService: {} as any,
      intelligenceService: {} as any,
      settingsService: {} as any,
      userService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const payload = {
      company: {
        name: 'Ada Corp',
        industry: 'Software',
        size: '50-100 employees',
      },
      website: {
        url: 'https://ada-corp.com',
        is_primary: true,
      },
    };

    const res = await invoke('workflow:create-company', payload);

    expect(workflowService.createCompany).toHaveBeenCalledWith(payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.company?.name).toBe('Ada Corp');
    expect(res?.data?.website?.properties?.url).toBe('https://ada-corp.com');
    expect(res?.data?.relations).toHaveLength(1);
    expect(res?.data?.relations[0]?.relation_type).toBe('has_website');
  });

  it('handles Company entity creation validation errors', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: false,
        error: 'Validation failed: Company name is required',
      }),
    };

    const services = {
      entityService,
      relationshipService: {} as any,
      workflowService: {} as any,
      searchService: {} as any,
      intelligenceService: {} as any,
      settingsService: {} as any,
      userService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const invalidPayload = {
      industry: 'Technology',
      // Missing required name field
    };

    const res = await invoke('entity:create', {
      type: 'Company',
      data: invalidPayload,
    });

    expect(res?.success).toBe(false);
    expect(res?.error).toContain('name is required');
    expect(entityService.createEntity).toHaveBeenCalledWith('Company', invalidPayload);
  });

  it('creates Company with Contact relationship', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const relationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'relation-2',
          from_entity_id: 'contact-c_1',
          to_entity_id: 'company-co_3',
          relation_type: 'works_at',
          properties: {
            job_title: 'CEO',
            start_date: '2024-01-01',
          },
        },
      }),
    };

    const services = {
      entityService: {} as any,
      relationshipService,
      workflowService: {} as any,
      searchService: {} as any,
      intelligenceService: {} as any,
      settingsService: {} as any,
      userService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    const relationPayload = {
      from_entity_id: 'contact-c_1',
      to_entity_id: 'company-co_3',
      relation_type: 'works_at',
      properties: {
        job_title: 'CEO',
        start_date: '2024-01-01',
      },
    };

    const res = await invoke('relation:create', relationPayload);

    expect(relationshipService.createRelation).toHaveBeenCalledWith(
      'contact-c_1',
      'company-co_3',
      'works_at',
      { job_title: 'CEO', start_date: '2024-01-01' }
    );
    expect(res?.success).toBe(true);
    expect(res?.data?.relation_type).toBe('works_at');
    expect(res?.data?.properties?.job_title).toBe('CEO');
  });

  it('creates various Company entity types', async () => {
    const { ipcMain, invoke } = createFakeIpc();

    const entityService = {
      createEntity: vi.fn()
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-startup',
            type: 'Company',
            name: 'StartupCorp',
            properties: { name: 'StartupCorp', industry: 'FinTech', stage: 'Series A' },
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-enterprise',
            type: 'Company',
            name: 'Enterprise Inc',
            properties: { name: 'Enterprise Inc', industry: 'Manufacturing', size: '1000+ employees' },
          },
        }),
    };

    const services = {
      entityService,
      relationshipService: {} as any,
      workflowService: {} as any,
      searchService: {} as any,
      intelligenceService: {} as any,
      settingsService: {} as any,
      userService: {} as any,
    } as unknown as Services;

    await registerAllHandlers(ipcMain as any, services, mainWindowStub);

    // Test startup company
    const startup = await invoke('entity:create', {
      type: 'Company',
      data: {
        name: 'StartupCorp',
        industry: 'FinTech',
        stage: 'Series A',
      },
    });

    expect(startup?.success).toBe(true);
    expect(startup?.data?.name).toBe('StartupCorp');
    expect(startup?.data?.properties?.stage).toBe('Series A');

    // Test enterprise company
    const enterprise = await invoke('entity:create', {
      type: 'Company',
      data: {
        name: 'Enterprise Inc',
        industry: 'Manufacturing',
        size: '1000+ employees',
      },
    });

    expect(enterprise?.success).toBe(true);
    expect(enterprise?.data?.name).toBe('Enterprise Inc');
    expect(enterprise?.data?.properties?.size).toBe('1000+ employees');
  });
});
