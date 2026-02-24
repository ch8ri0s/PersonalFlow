import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ipcMain } from 'electron';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { registerHandlersWithFactory } from '../../../src/electron/handlers/registerHandlers';
import type { Services } from '../../../src/types/services';

// Use valid UUIDs for test IDs
const TEST_CONTACT_ID_1 = '550e8400-e29b-41d4-a716-446655440001';
const TEST_CONTACT_ID_2 = '550e8400-e29b-41d4-a716-446655440002';
const TEST_CONTACT_ID_3 = '550e8400-e29b-41d4-a716-446655440003';
const TEST_EMAIL_ID_1 = '550e8400-e29b-41d4-a716-446655440011';
const TEST_EMAIL_ID_2 = '550e8400-e29b-41d4-a716-446655440012';
const TEST_EMAIL_ID_3 = '550e8400-e29b-41d4-a716-446655440013';
const TEST_RELATION_ID_1 = '550e8400-e29b-41d4-a716-446655440021';
const TEST_RELATION_ID_2 = '550e8400-e29b-41d4-a716-446655440022';
const TEST_RELATION_ID_3 = '550e8400-e29b-41d4-a716-446655440023';

const mainWindowStub = {} as any;

describe('IPC | entity:create (KG-first Contact Creation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a Contact entity and supports read-after-write', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    // Mock KG services (the only services that should exist)
    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_CONTACT_ID_1,
          type: 'Contact',
          name: 'Ada Lovelace',
          properties: { first_name: 'Ada', last_name: 'Lovelace' },
          created_at: new Date().toISOString(),
        },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_CONTACT_ID_1,
          type: 'Contact',
          name: 'Ada Lovelace',
          properties: { first_name: 'Ada', last_name: 'Lovelace' },
        },
      }),
    };

    const relationshipService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: TEST_RELATION_ID_1,
          from_entity_id: TEST_CONTACT_ID_1,
          to_entity_id: TEST_EMAIL_ID_1,
          relation_type: 'has_email',
        },
      }),
    };

    const workflowService = {
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: {
          contact: {
            id: TEST_CONTACT_ID_1,
            type: 'Contact',
            name: 'Ada Lovelace',
          },
          email: {
            id: TEST_EMAIL_ID_1,
            type: 'Email',
            properties: { address: 'ada@example.com' },
          },
          relations: [{ id: TEST_RELATION_ID_1, relation_type: 'has_email' }],
        },
      }),
    };

    // KG services only - no legacy services
    const services = {
      kgEntityService: entityService,
      kgRelationshipService: relationshipService,
      kgWorkflowService: workflowService,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    const payload = {
      first_name: 'Ada',
      last_name: 'Lovelace',
      bio: 'Mathematician and programmer',
    };

    // Test entity creation
    const res = await invoke('kg:entity:create', {
      type: 'Contact',
      data: payload,
    });
    expect(entityService.createEntity).toHaveBeenCalledWith('Contact', payload);
    expect(res?.success).toBe(true);
    expect(res?.data?.type).toBe('Contact');
    expect(res?.data?.name).toBe('Ada Lovelace');

    // Test read-after-write
    const read = await invoke('kg:entity:get', { id: TEST_CONTACT_ID_1 });
    expect(entityService.getEntity).toHaveBeenCalledWith(TEST_CONTACT_ID_1);
    expect(read?.success).toBe(true);
    expect(read?.data?.id).toBe(TEST_CONTACT_ID_1);
  });

  it('creates Contact with Email relationship using WorkflowService', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const workflowService = {
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: {
          contact: {
            id: TEST_CONTACT_ID_2,
            type: 'Contact',
            name: 'Grace Hopper',
            properties: {
              first_name: 'Grace',
              last_name: 'Hopper',
              bio: 'Computer scientist',
            },
          },
          email: {
            id: TEST_EMAIL_ID_2,
            type: 'Email',
            properties: { address: 'grace@example.com', type: 'work' },
          },
          relations: [
            {
              id: TEST_RELATION_ID_2,
              from_entity_id: TEST_CONTACT_ID_2,
              to_entity_id: TEST_EMAIL_ID_2,
              relation_type: 'has_email',
              properties: { is_primary: true },
            },
          ],
        },
      }),
    };

    const services = {
      kgEntityService: {} as any,
      kgRelationshipService: {} as any,
      kgWorkflowService: {} as any,
      kgContactWorkflowService: workflowService,
      kgSearchService: {} as any,
      kgIntelligenceService: {} as any,
      kgSettingsService: {} as any,
      kgUserService: {} as any,
    } as unknown as Services;

    await registerHandlersWithFactory(services, mainWindowStub);

    const payload = {
      contact: {
        first_name: 'Grace',
        last_name: 'Hopper',
        bio: 'Computer scientist',
      },
      email: {
        address: 'grace@example.com',
        type: 'work',
        is_primary: true,
      },
    };

    const res = await invoke('kg:workflow:createContact', payload);

    // The handler transforms the payload before calling the service
    expect(workflowService.createContact).toHaveBeenCalledWith(
      expect.objectContaining({
        contact_data: expect.any(Object),
        create_relations: true,
      })
    );
    expect(res?.success).toBe(true);
    expect(res?.data?.contact?.name).toBe('Grace Hopper');
    expect(res?.data?.email?.properties?.address).toBe('grace@example.com');
    expect(res?.data?.relations[0]?.relation_type).toBe('has_email');
  });

  it('rejects invalid Contact entity creation via validation', async () => {
    const { ipcMain: fakeIpcMain, invoke } = createFakeIpc();

    // Mock the global ipcMain to use our fake IPC
    vi.mocked(ipcMain.handle).mockImplementation(fakeIpcMain.handle as any);
    vi.mocked(ipcMain.removeHandler).mockImplementation(
      fakeIpcMain.removeHandler as any
    );

    const entityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: false,
        error: 'Validation failed: Contact requires first_name or last_name',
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

    const invalidPayload = { bio: 'Person without a name' };

    const res = await invoke('kg:entity:create', {
      type: 'Contact',
      data: invalidPayload,
    });
    expect(res).toMatchObject({
      success: false,
      error: expect.stringContaining('first_name or last_name'),
    });
    expect(entityService.createEntity).toHaveBeenCalledWith(
      'Contact',
      invalidPayload
    );
  });

  it('creates Email entity separately from Contact', async () => {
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
          id: TEST_EMAIL_ID_3,
          type: 'Email',
          name: 'test@example.com',
          properties: { address: 'test@example.com', type: 'personal' },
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

    const emailPayload = {
      address: 'test@example.com',
      type: 'personal',
    };

    const res = await invoke('kg:entity:create', {
      type: 'Email',
      data: emailPayload,
    });
    expect(entityService.createEntity).toHaveBeenCalledWith(
      'Email',
      emailPayload
    );
    expect(res?.success).toBe(true);
    expect(res?.data?.type).toBe('Email');
    expect(res?.data?.name).toBe('test@example.com');
  });

  it('creates relationship between Contact and Email entities', async () => {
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
          id: TEST_RELATION_ID_3,
          from_entity_id: TEST_CONTACT_ID_3,
          to_entity_id: TEST_EMAIL_ID_3,
          relation_type: 'has_email',
          properties: { is_primary: true, type: 'work' },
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
      from_entity_id: '550e8400-e29b-41d4-a716-446655440003', // UUID for contact-c_3
      to_entity_id: '550e8400-e29b-41d4-a716-446655440013', // UUID for email-e_3
      relation_type: 'has_email',
      properties: { is_primary: true, type: 'work' },
    };

    const res = await invoke('kg:relation:create', relationPayload);
    expect(relationshipService.createRelation).toHaveBeenCalledWith({
      from: '550e8400-e29b-41d4-a716-446655440003',
      to: '550e8400-e29b-41d4-a716-446655440013',
      type: 'has_email',
      properties: { is_primary: true, type: 'work' },
    });
    expect(res?.success).toBe(true);
    expect(res?.data?.relation_type).toBe('has_email');
    expect(res?.data?.properties?.is_primary).toBe(true);
  });
});
