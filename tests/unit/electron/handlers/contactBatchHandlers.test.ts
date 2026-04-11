/**
 * Unit tests for Contact Batch IPC Handlers
 * Tests batch operations (create, import, export, add contact methods)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactBatchHandlers } from '../../../../src/electron/handlers/migrated/contact/contactBatchHandlers';
import type { Services } from '../../../../src/types/serviceManager';

describe('contactBatchHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create mock services
    mockServices = {
      kgContactWorkflowService: {
        createContact: vi.fn(),
      } as any,
      kgEntityService: {
        getEntity: vi.fn(),
        queryEntities: vi.fn(),
      } as any,
      kgContactRelationService: {
        createEmailEntity: vi.fn(),
        createPhoneEntity: vi.fn(),
        createVideoAccountEntity: vi.fn(),
        createContactRelation: vi.fn(),
      } as any,
    };

    // Create factory and capture registered handlers
    registeredHandlers = new Map();
    factory = {
      register: vi.fn((config: any) => {
        registeredHandlers.set(config.channel, config);
      }),
    } as any;

    // Register handlers
    registerContactBatchHandlers(factory, mockServices as Services);

    vi.clearAllMocks();
  });

  describe('contact:batch:create', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:batch:create');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 5, windowMs: 60000 });
    });

    it('should batch create contacts in parallel', async () => {
      const handler = registeredHandlers.get('contact:batch:create');

      const mockContacts = [
        { first_name: 'John', last_name: 'Doe' },
        { first_name: 'Jane', last_name: 'Smith' },
        { first_name: 'Bob', last_name: 'Johnson' },
      ];

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      const result = await handler.handler({ contacts: mockContacts });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(3);
      expect(result.data.successful).toBe(3);
      expect(result.data.failed).toBe(0);
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledTimes(3);

      // Verify each contact was created with correct parameters
      mockContacts.forEach((contactData) => {
        expect(
          mockServices.kgContactWorkflowService!.createContact
        ).toHaveBeenCalledWith({
          contact_data: contactData,
          create_relations: true,
        });
      });
    });

    it('should handle mixed success and failure results', async () => {
      const handler = registeredHandlers.get('contact:batch:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: {} })
        .mockResolvedValueOnce({ success: false, error: 'Duplicate found' })
        .mockResolvedValueOnce({ success: true, data: {} });

      const result = await handler.handler({
        contacts: [
          { first_name: 'A' },
          { first_name: 'B' },
          { first_name: 'C' },
        ],
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(3);
      expect(result.data.successful).toBe(2);
      expect(result.data.failed).toBe(1);
      expect(result.data.results).toHaveLength(3);
    });

    it('should handle empty contacts array', async () => {
      const handler = registeredHandlers.get('contact:batch:create');

      const result = await handler.handler({ contacts: [] });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(0);
      expect(result.data.successful).toBe(0);
      expect(result.data.failed).toBe(0);
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).not.toHaveBeenCalled();
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('contact:batch:create');

      const servicesWithout = {};
      registerContactBatchHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('contact:batch:create');

      const result = await newHandler.handler({
        contacts: [{ first_name: 'John' }],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact workflow service is not available');
    });
  });

  describe('contact:export', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:export');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 5, windowMs: 60000 });
    });

    it('should export contacts as JSON by default', async () => {
      const handler = registeredHandlers.get('contact:export');

      const mockContacts = [
        {
          id: 'c1',
          type: 'Contact',
          properties: { first_name: 'John', last_name: 'Doe' },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: { first_name: 'Jane', last_name: 'Smith' },
        },
      ];

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: mockContacts,
          total: 2,
        },
      });

      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(result.data.format).toBe('json');
      expect(result.data.contacts).toEqual(mockContacts);
      expect(result.data.total).toBe(2);
    });

    it('should export contacts as CSV when requested', async () => {
      const handler = registeredHandlers.get('contact:export');

      const mockContacts = [
        {
          id: 'c1',
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone: '123-456-7890',
            company: 'Acme Corp',
            job_title: 'Engineer',
          },
        },
        {
          id: 'c2',
          type: 'Contact',
          properties: {
            first_name: 'Jane',
            last_name: 'Smith',
          },
        },
      ];

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: mockContacts, total: 2 },
      });

      const result = await handler.handler({ format: 'csv' });

      expect(result.success).toBe(true);
      expect(result.data.format).toBe('csv');
      expect(result.data.headers).toEqual([
        'id',
        'first_name',
        'last_name',
        'email',
        'phone',
        'company',
        'job_title',
      ]);
      expect(result.data.rows).toHaveLength(2);
      expect(result.data.rows[0]).toEqual([
        'c1',
        'John',
        'Doe',
        'john@example.com',
        '123-456-7890',
        'Acme Corp',
        'Engineer',
      ]);
      expect(result.data.rows[1]).toEqual([
        'c2',
        'Jane',
        'Smith',
        '',
        '',
        '',
        '',
      ]);
    });

    it('should respect limit and offset parameters', async () => {
      const handler = registeredHandlers.get('contact:export');

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0 },
      });

      await handler.handler({
        limit: 100,
        offset: 50,
      });

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith({
        type: 'Contact',
        limit: 100,
        offset: 50,
      });
    });

    it('should use default limit of 10000 when not specified', async () => {
      const handler = registeredHandlers.get('contact:export');

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [], total: 0 },
      });

      await handler.handler({});

      expect(mockServices.kgEntityService!.queryEntities).toHaveBeenCalledWith({
        type: 'Contact',
        limit: 10000,
        offset: 0,
      });
    });

    it('should return error when query fails', async () => {
      const handler = registeredHandlers.get('contact:export');

      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch contacts');
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('contact:export');

      const servicesWithout = {};
      registerContactBatchHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('contact:export');

      const result = await newHandler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service is not available');
    });
  });

  describe('contact:import', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:import');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 5, windowMs: 60000 });
    });

    it('should import contacts using same logic as batch create', async () => {
      const handler = registeredHandlers.get('contact:import');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      const result = await handler.handler({
        contacts: [{ first_name: 'John' }, { first_name: 'Jane' }],
        format: 'csv',
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(2);
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledTimes(2);
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('contact:import');

      const servicesWithout = {};
      registerContactBatchHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('contact:import');

      const result = await newHandler.handler({
        contacts: [{ first_name: 'John' }],
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact workflow service is not available');
    });
  });

  describe('contact:addContactMethod', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should add email contact method', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      const mockContact = { id: 'contact-123', type: 'Contact' };
      const mockEmail = { id: 'email-123', type: 'Email' };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      mockServices.kgContactRelationService!.createEmailEntity = vi
        .fn()
        .mockResolvedValue(mockEmail);

      mockServices.kgContactRelationService!.createContactRelation = vi
        .fn()
        .mockResolvedValue({ success: true });

      const result = await handler.handler({
        contact_id: 'contact-123',
        method_type: 'email',
        method_data: {
          address: 'john@example.com',
          is_primary: true,
          type: 'work',
        },
        user_id: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data.contact).toEqual(mockContact);
      expect(result.data.method).toEqual(mockEmail);
      expect(result.data.methodType).toBe('email');

      expect(
        mockServices.kgContactRelationService!.createEmailEntity
      ).toHaveBeenCalledWith(
        {
          address: 'john@example.com',
          is_primary: true,
          type: 'work',
        },
        'user-1'
      );

      expect(
        mockServices.kgContactRelationService!.createContactRelation
      ).toHaveBeenCalledWith(
        'contact-123',
        'email-123',
        'has_email',
        { is_primary: true },
        'user-1'
      );
    });

    it('should add phone contact method', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      const mockContact = { id: 'contact-123', type: 'Contact' };
      const mockPhone = { id: 'phone-123', type: 'Phone' };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      mockServices.kgContactRelationService!.createPhoneEntity = vi
        .fn()
        .mockResolvedValue(mockPhone);

      mockServices.kgContactRelationService!.createContactRelation = vi
        .fn()
        .mockResolvedValue({ success: true });

      const result = await handler.handler({
        contact_id: 'contact-123',
        method_type: 'phone',
        method_data: {
          number: '123-456-7890',
          is_primary: false,
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.methodType).toBe('phone');

      expect(
        mockServices.kgContactRelationService!.createPhoneEntity
      ).toHaveBeenCalled();
      expect(
        mockServices.kgContactRelationService!.createContactRelation
      ).toHaveBeenCalledWith(
        'contact-123',
        'phone-123',
        'has_phone',
        { is_primary: false },
        undefined
      );
    });

    it('should add video account contact method', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      const mockContact = { id: 'contact-123', type: 'Contact' };
      const mockVideo = { id: 'video-123', type: 'VideoAccount' };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContact,
      });

      mockServices.kgContactRelationService!.createVideoAccountEntity = vi
        .fn()
        .mockResolvedValue(mockVideo);

      mockServices.kgContactRelationService!.createContactRelation = vi
        .fn()
        .mockResolvedValue({ success: true });

      const result = await handler.handler({
        contact_id: 'contact-123',
        method_type: 'video',
        method_data: {
          platform: 'zoom',
          account_id: 'zoom-123',
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.methodType).toBe('video');

      expect(
        mockServices.kgContactRelationService!.createVideoAccountEntity
      ).toHaveBeenCalled();
      expect(
        mockServices.kgContactRelationService!.createContactRelation
      ).toHaveBeenCalledWith(
        'contact-123',
        'video-123',
        'has_video_account',
        { is_primary: false },
        undefined
      );
    });

    it('should return error for unknown method type', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'contact-123', type: 'Contact' },
      });

      const result = await handler.handler({
        contact_id: 'contact-123',
        method_type: 'unknown',
        method_data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Unknown contact method type: unknown');
    });

    it('should return error when contact not found', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: false,
        error: 'Not found',
      });

      const result = await handler.handler({
        contact_id: 'nonexistent',
        method_type: 'email',
        method_data: { address: 'test@example.com' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should return error when contact relation service not available', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      const servicesWithout = {
        kgEntityService: mockServices.kgEntityService,
        kgContactRelationService: null,
      };

      registerContactBatchHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('contact:addContactMethod');

      const result = await newHandler.handler({
        contact_id: 'contact-123',
        method_type: 'email',
        method_data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact relation service is not available');
    });

    it('should return error when entity service not available', async () => {
      const handler = registeredHandlers.get('contact:addContactMethod');

      const servicesWithout = {
        kgContactRelationService: mockServices.kgContactRelationService,
        kgEntityService: null,
      };

      registerContactBatchHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('contact:addContactMethod');

      const result = await newHandler.handler({
        contact_id: 'contact-123',
        method_type: 'email',
        method_data: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity service is not available');
    });
  });
});
