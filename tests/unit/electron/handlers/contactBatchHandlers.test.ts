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

});
