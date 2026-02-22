import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ipcMain } from 'electron';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerHandlersWithFactory } from '../../../src/electron/handlers/registerHandlers';
import type { Services } from '../../../src/types/services';

// Use valid UUIDs for test IDs
const TEST_COMPANY_ID_1 = '550e8400-e29b-41d4-a716-446655440201';
const TEST_COMPANY_ID_2 = '550e8400-e29b-41d4-a716-446655440202';
const TEST_COMPANY_ID_3 = '550e8400-e29b-41d4-a716-446655440203';
const TEST_CONTACT_ID_1 = '550e8400-e29b-41d4-a716-446655440211';
const TEST_RELATION_ID_1 = '550e8400-e29b-41d4-a716-446655440221';
const TEST_RELATION_ID_2 = '550e8400-e29b-41d4-a716-446655440222';

const mainWindowStub = {} as any;

describe('IPC | entity:create Company (KG-first)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a Company entity and retrieves it by id', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    // Mock KG services only - no legacy services
    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_COMPANY_ID_1,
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
          id: TEST_COMPANY_ID_1,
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
            id: TEST_COMPANY_ID_1,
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
      kgEntityService: entityService,
      kgRelationshipService: {} as any,
      kgWorkflowService: workflowService,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    // Test entity creation
    const res = await invoke('kg:entity:create', {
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
    const read = await invoke('kg:entity:get', { id: TEST_COMPANY_ID_1 });

    expect(entityService.getEntity).toHaveBeenCalledWith(TEST_COMPANY_ID_1);
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe(TEST_COMPANY_ID_1);
    expect(read?.data?.name).toBe('Analytical Engines');
  });

  it('creates Company entity with basic properties', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_COMPANY_ID_2,
          type: 'Company',
          name: 'Ada Corp',
          properties: {
            name: 'Ada Corp',
            industry: 'Software',
            size: '50-100 employees',
          },
          created_at: new Date().toISOString(),
        },
      }),
    };

    const services = {
      kgEntityService: entityService,
      kgRelationshipService: {} as any,
      kgWorkflowService: {} as any,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    const payload = {
      name: 'Ada Corp',
      industry: 'Software',
      size: '50-100 employees',
    };

    const res = await invoke('kg:entity:create', {
      type: 'Company',
      data: payload,
    });

    expect(entityService.createEntity).toHaveBeenCalledWith('Company', payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.type).toBe('Company');
    expect(res?.data?.name).toBe('Ada Corp');
    expect(res?.data?.properties?.industry).toBe('Software');
  });

  it('handles Company entity creation validation errors', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: false,
        error: 'Validation failed: Company name is required',
      }),
    };

    const services = {
      kgEntityService: entityService,
      kgRelationshipService: {} as any,
      kgWorkflowService: {} as any,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    const invalidPayload = {
      industry: 'Technology',
      // Missing required name field
    };

    const res = await invoke('kg:entity:create', {
      type: 'Company',
      data: invalidPayload,
    });

    expect(res?.success).toBe(false);
    expect(res?.error).toContain('name is required');
    expect(entityService.createEntity).toHaveBeenCalledWith(
      'Company',
      invalidPayload
    );
  });

  it('creates Company with Contact relationship', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const relationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_RELATION_ID_2,
          from_entity_id: TEST_CONTACT_ID_1,
          to_entity_id: TEST_COMPANY_ID_3,
          relation_type: 'works_at',
          properties: {
            job_title: 'CEO',
            start_date: '2024-01-01',
          },
        },
      }),
    };

    const services = {
      kgEntityService: {} as any,
      kgRelationshipService: relationshipService,
      kgWorkflowService: {} as any,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    const relationPayload = {
      from_entity_id: '550e8400-e29b-41d4-a716-446655440001', // UUID for contact-c_1
      to_entity_id: '550e8400-e29b-41d4-a716-446655440003', // UUID for company-co_3
      relation_type: 'works_at',
      properties: {
        job_title: 'CEO',
        start_date: '2024-01-01',
      },
    };

    const res = await invoke('kg:relation:create', relationPayload);

    expect(relationshipService.createRelation).toHaveBeenCalledWith({
      from: '550e8400-e29b-41d4-a716-446655440001',
      to: '550e8400-e29b-41d4-a716-446655440003',
      type: 'works_at',
      properties: { job_title: 'CEO', start_date: '2024-01-01' },
    });
    expect(res?.success).toBe(true);
    expect(res?.data?.relation_type).toBe('works_at');
    expect(res?.data?.properties?.job_title).toBe('CEO');
  });

  it('creates various Company entity types', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const entityService = {
      createEntity: vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-startup',
            type: 'Company',
            name: 'StartupCorp',
            properties: {
              name: 'StartupCorp',
              industry: 'FinTech',
              stage: 'Series A',
            },
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-enterprise',
            type: 'Company',
            name: 'Enterprise Inc',
            properties: {
              name: 'Enterprise Inc',
              industry: 'Manufacturing',
              size: '1000+ employees',
            },
          },
        }),
    };

    const services = {
      kgEntityService: entityService,
      kgRelationshipService: {} as any,
      kgWorkflowService: {} as any,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    // Test startup company
    const startup = await invoke('kg:entity:create', {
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
    const enterprise = await invoke('kg:entity:create', {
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
