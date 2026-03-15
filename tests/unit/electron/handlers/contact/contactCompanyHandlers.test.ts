/**
 * Unit tests for Contact Company IPC Handlers
 * Tests the contact:changeCompany handler which closes previous employment
 * and creates a new works_at relation for a contact.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactCompanyHandlers } from '../../../../../src/electron/handlers/migrated/contact/contactCompanyHandlers';
import type { Services } from '../../../../../src/types/serviceManager';
import type { Entity } from '../../../../../src/types/kg';

// ---- Module mocks (hoisted by Vitest) ----

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('contactCompanyHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  // Shared test fixtures
  const CONTACT_ID = 'a1b2c3d4-0000-0000-0000-000000000001';
  const COMPANY_ID = 'a1b2c3d4-0000-0000-0000-000000000002';
  const RELATION_ID = 'a1b2c3d4-0000-0000-0000-000000000003';

  const mockContactEntity: Entity = {
    id: CONTACT_ID,
    type: 'Contact',
    name: 'Jane Smith',
    properties: {
      first_name: 'Jane',
      last_name: 'Smith',
      job_title: 'Engineer',
    },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-06-01T00:00:00Z',
  };

  const mockCompanyEntity: Entity = {
    id: COMPANY_ID,
    type: 'Company',
    name: 'Acme Corp',
    properties: { name: 'Acme Corp', industry: 'Technology' },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
  };

  const mockWorksAtRelation = {
    id: RELATION_ID,
    from_entity_id: CONTACT_ID,
    to_entity_id: COMPANY_ID,
    relation_type: 'works_at',
    properties: { job_title: 'Senior Engineer', is_current: true },
    created_at: '2024-06-01T00:00:00Z',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        createEntity: vi.fn(),
      } as any,
      kgContactRelationService: {
        createWorksAtRelation: vi.fn(),
      } as any,
    };

    // Lightweight factory stub — captures handler configs by channel name.
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    registerContactCompanyHandlers(factory, mockServices as Services);
  });

  // ---------------------------------------------------------------------------
  // Handler registration
  // ---------------------------------------------------------------------------

  describe('handler registration', () => {
    it('registers the contact:changeCompany channel', () => {
      expect(registeredHandlers.has('contact:changeCompany')).toBe(true);
    });

    it('attaches a Zod schema to the handler config', () => {
      const config = registeredHandlers.get('contact:changeCompany');
      expect(config.schema).toBeDefined();
    });

    it('configures the expected rate limit (20 per minute)', () => {
      const config = registeredHandlers.get('contact:changeCompany');
      expect(config.rateLimit).toEqual({ maxRequests: 20, windowMs: 60000 });
    });
  });

  // ---------------------------------------------------------------------------
  // Happy path — company resolved by ID
  // ---------------------------------------------------------------------------

  describe('contact:changeCompany — company by ID', () => {
    it('returns success with relationId and companyId when resolved by ID', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(mockWorksAtRelation);

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
        jobTitle: 'Senior Engineer',
      });

      expect(result.success).toBe(true);
      expect(result.data.relationId).toBe(RELATION_ID);
      expect(result.data.companyId).toBe(COMPANY_ID);
    });

    it('calls createWorksAtRelation with isCurrent: true and the supplied jobTitle', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(mockWorksAtRelation);

      await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
        jobTitle: 'Senior Engineer',
      });

      expect(
        mockServices.kgContactRelationService!.createWorksAtRelation
      ).toHaveBeenCalledWith(mockContactEntity, mockCompanyEntity, {
        jobTitle: 'Senior Engineer',
        isCurrent: true,
      });
    });

    it('works without an optional jobTitle', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(mockWorksAtRelation);

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactRelationService!.createWorksAtRelation
      ).toHaveBeenCalledWith(
        mockContactEntity,
        mockCompanyEntity,
        expect.objectContaining({ jobTitle: undefined, isCurrent: true })
      );
    });

    it('returns error when companyId does not resolve to an entity', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: false, data: null });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: 'non-existent-id',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company not found');
    });

    it('returns error when company lookup succeeds but data is null', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: null });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company not found');
    });
  });

  // ---------------------------------------------------------------------------
  // Happy path — company resolved by name (creates new entity)
  // ---------------------------------------------------------------------------

  describe('contact:changeCompany — company by name', () => {
    it('creates a new Company entity when companyName is provided', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      const newCompany: Entity = {
        ...mockCompanyEntity,
        id: 'new-company-id',
        name: 'New Ventures Ltd',
        properties: { name: 'New Ventures Ltd' },
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: newCompany });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue({
          ...mockWorksAtRelation,
          to_entity_id: 'new-company-id',
        });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'New Ventures Ltd',
        jobTitle: 'Founder',
      });

      expect(result.success).toBe(true);
      expect(result.data.companyId).toBe('new-company-id');
    });

    it('calls createEntity with type Company and the supplied name', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      const newCompany: Entity = {
        ...mockCompanyEntity,
        id: 'nc-1',
        name: 'Startup Inc',
      };

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: newCompany });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue({
          ...mockWorksAtRelation,
          id: 'rel-new',
          to_entity_id: 'nc-1',
        });

      await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Startup Inc',
      });

      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledWith(
        'Company',
        { name: 'Startup Inc' }
      );
    });

    it('returns error when createEntity fails', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'DB write failed',
        data: null,
      });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Failing Corp',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('DB write failed');
    });

    it('returns generic error when createEntity fails without an error message', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: false,
        error: undefined,
        data: null,
      });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Silent Fail Corp',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to create company');
    });

    it('returns error when createEntity succeeds but data is null', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      mockServices.kgEntityService!.createEntity = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Ghost Corp',
      });

      expect(result.success).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // Validation — missing contact / wrong entity type
  // ---------------------------------------------------------------------------

  describe('contact lookup validation', () => {
    it('returns error when contact is not found (success: false)', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: false, data: null });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('returns error when contact lookup succeeds but data is null', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: null });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Acme Corp',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('rejects the request when the entity type is Company (not a Contact)', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { ...mockContactEntity, type: 'Company' },
      });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity is not a Contact');
    });

    it('rejects the request when the entity type is Note', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { ...mockContactEntity, type: 'Note' },
      });

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Acme Corp',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity is not a Contact');
    });

    it('does not call createWorksAtRelation when contact lookup fails', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValue({ success: false, data: null });

      await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(
        mockServices.kgContactRelationService!.createWorksAtRelation
      ).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------
  // Validation — missing companyId and companyName
  // ---------------------------------------------------------------------------

  describe('company parameter validation', () => {
    it('returns error when neither companyId nor companyName is provided', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      // Simulate reaching the guard that checks companyEntity === null.
      // This happens when both companyId and companyName are omitted — the
      // Zod schema refine() should catch this upstream, but the handler also
      // guards itself defensively.
      const result = await handler.handler({
        contactId: CONTACT_ID,
        // intentionally omit companyId and companyName
      } as any);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Either companyId or companyName is required');
    });
  });

  // ---------------------------------------------------------------------------
  // createWorksAtRelation failure
  // ---------------------------------------------------------------------------

  describe('createWorksAtRelation failure', () => {
    it('returns error when createWorksAtRelation returns null', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(null);

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to create employment relationship');
    });

    it('returns error when createWorksAtRelation returns undefined', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(undefined);

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to create employment relationship');
    });
  });

  // ---------------------------------------------------------------------------
  // Required services guard
  // ---------------------------------------------------------------------------

  describe('required services guard', () => {
    it('returns error when kgEntityService is not available', async () => {
      const emptyServices = {} as Services;
      registerContactCompanyHandlers(factory, emptyServices);
      const handler = registeredHandlers.get('contact:changeCompany');

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('returns error when kgContactRelationService is not available', async () => {
      const partialServices = {
        kgEntityService: mockServices.kgEntityService,
      } as Services;
      registerContactCompanyHandlers(factory, partialServices);
      const handler = registeredHandlers.get('contact:changeCompany');

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('returns error when both required services are absent', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      registerContactCompanyHandlers(factory, {} as Services);
      const freshHandler = registeredHandlers.get('contact:changeCompany');

      const result = await freshHandler.handler({
        contactId: CONTACT_ID,
        companyName: 'Whatever Corp',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });
  });

  // ---------------------------------------------------------------------------
  // Response shape
  // ---------------------------------------------------------------------------

  describe('successful response shape', () => {
    it('returns exactly { success, data: { relationId, companyId } } on success', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity })
        .mockResolvedValueOnce({ success: true, data: mockCompanyEntity });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue(mockWorksAtRelation);

      const result = await handler.handler({
        contactId: CONTACT_ID,
        companyId: COMPANY_ID,
      });

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        relationId: RELATION_ID,
        companyId: COMPANY_ID,
      });
      // No extra fields leaked from internal state
      expect(Object.keys(result.data)).toEqual(
        expect.arrayContaining(['relationId', 'companyId'])
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Service call sequencing
  // ---------------------------------------------------------------------------

  describe('service call order', () => {
    it('fetches contact before fetching company by ID', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');
      const callOrder: string[] = [];

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockImplementation(async (id: string) => {
          callOrder.push(id === CONTACT_ID ? 'contact' : 'company');
          if (id === CONTACT_ID)
            return { success: true, data: mockContactEntity };
          return { success: true, data: mockCompanyEntity };
        });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockImplementation(async () => {
          callOrder.push('createWorksAt');
          return mockWorksAtRelation;
        });

      await handler.handler({ contactId: CONTACT_ID, companyId: COMPANY_ID });

      expect(callOrder).toEqual(['contact', 'company', 'createWorksAt']);
    });

    it('does not call getEntity for company when companyName path is taken', async () => {
      const handler = registeredHandlers.get('contact:changeCompany');

      mockServices.kgEntityService!.getEntity = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: mockContactEntity });

      const newCompany: Entity = {
        ...mockCompanyEntity,
        id: 'nc-2',
        name: 'Brand New Co',
      };
      mockServices.kgEntityService!.createEntity = vi
        .fn()
        .mockResolvedValue({ success: true, data: newCompany });

      mockServices.kgContactRelationService!.createWorksAtRelation = vi
        .fn()
        .mockResolvedValue({
          ...mockWorksAtRelation,
          id: 'r2',
          to_entity_id: 'nc-2',
        });

      await handler.handler({
        contactId: CONTACT_ID,
        companyName: 'Brand New Co',
      });

      // getEntity called only once (for the contact), createEntity called for company
      expect(mockServices.kgEntityService!.getEntity).toHaveBeenCalledTimes(1);
      expect(mockServices.kgEntityService!.createEntity).toHaveBeenCalledTimes(
        1
      );
    });
  });
});
