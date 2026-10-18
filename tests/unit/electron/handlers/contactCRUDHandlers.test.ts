/**
 * Unit tests for Contact CRUD IPC Handlers
 * Tests contact creation, updating, and streamlined workflows
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactCRUDHandlers } from '../../../../src/electron/handlers/migrated/contact/contactCRUDHandlers';
import type { Services } from '../../../../src/types/serviceManager';

describe('contactCRUDHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    // Create mock services
    mockServices = {
      kgContactWorkflowService: {
        createContact: vi.fn(),
        updateContact: vi.fn(),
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
    registerContactCRUDHandlers(factory, mockServices as Services);

    vi.clearAllMocks();
  });

  describe('kg:workflow:createContact', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('kg:workflow:createContact');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 10, windowMs: 60000 });
    });

    it('should create contact with workflow service', async () => {
      const handler = registeredHandlers.get('kg:workflow:createContact');

      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-123', type: 'Contact' },
          created_relations: [],
        },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const result = await handler.handler({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith({
        contact_data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        create_relations: true,
      });
    });

    it('should default create_relations to true when not specified', async () => {
      const handler = registeredHandlers.get('kg:workflow:createContact');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_data: { first_name: 'John' },
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          create_relations: true,
        })
      );
    });

    it('should respect create_relations when explicitly set to false', async () => {
      const handler = registeredHandlers.get('kg:workflow:createContact');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_data: { first_name: 'John' },
        create_relations: false,
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          create_relations: false,
        })
      );
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('kg:workflow:createContact');

      const servicesWithout = {};
      registerContactCRUDHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('kg:workflow:createContact');

      const result = await newHandler.handler({
        contact_data: { first_name: 'John' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact creation service is not available');
    });
  });

  describe('kg:workflow:updateContact', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should update contact with basic data', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { id: 'contact-123' },
        });

      const result = await handler.handler({
        contact_id: 'contact-123',
        contact_data: {
          first_name: 'Jane',
          last_name: 'Smith',
        },
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          contact_data: {
            first_name: 'Jane',
            last_name: 'Smith',
          },
        })
      );
    });

    it('records the edit as a user edit for the field_update log (Story 40.2)', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');
      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: 'contact-123' } });

      await handler.handler({
        contact_id: 'contact-123',
        contact_data: { job_title: 'CTO' },
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({ source: 'user' })
      );
    });

    it('should handle adding emails', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        add_emails: [
          { address: 'john@example.com', is_primary: true, type: 'work' },
        ],
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          add_emails: [
            { address: 'john@example.com', is_primary: true, type: 'work' },
          ],
        })
      );
    });

    it('should handle removing emails', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        remove_emails: ['email-123'],
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          remove_emails: ['email-123'],
        })
      );
    });

    it('should handle updating emails', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        update_emails: [{ id: 'email-123', is_primary: false }],
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          update_emails: [{ id: 'email-123', is_primary: false }],
        })
      );
    });

    it('should handle adding phones', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        add_phones: [
          { number: '123-456-7890', is_primary: true, type: 'mobile' },
        ],
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          add_phones: [
            { number: '123-456-7890', is_primary: true, type: 'mobile' },
          ],
        })
      );
    });

    it('should handle video accounts operations', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        add_video_accounts: [{ platform: 'zoom', account_id: 'zoom-123' }],
        remove_video_accounts: ['video-456'],
        update_video_accounts: [{ id: 'video-789', platform: 'teams' }],
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          add_video_accounts: [{ platform: 'zoom', account_id: 'zoom-123' }],
          remove_video_accounts: ['video-456'],
          update_video_accounts: [{ id: 'video-789', platform: 'teams' }],
        })
      );
    });

    it('should pass user_id when provided', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      mockServices.kgContactWorkflowService!.updateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      await handler.handler({
        contact_id: 'contact-123',
        contact_data: { first_name: 'John' },
        user_id: 'user-1',
      });

      expect(
        mockServices.kgContactWorkflowService!.updateContact
      ).toHaveBeenCalledWith(
        'contact-123',
        expect.objectContaining({
          user_id: 'user-1',
        })
      );
    });

    it('should return error when service not available', async () => {
      const handler = registeredHandlers.get('kg:workflow:updateContact');

      const servicesWithout = {};
      registerContactCRUDHandlers(factory, servicesWithout as any);
      const newHandler = registeredHandlers.get('kg:workflow:updateContact');

      const result = await newHandler.handler({
        contact_id: 'contact-123',
        contact_data: { first_name: 'John' },
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact update service is not available');
    });
  });

  describe('contact:streamlined:create', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 30, windowMs: 60000 });
    });

    it('should create contact with streamlined data', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-123' },
          created_relations: [],
          was_merged: false,
        },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const result = await handler.handler({
        streamlined_data: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john@example.com', is_primary: true, type: 'work' },
          ],
          phones: [
            { number: '123-456-7890', is_primary: true, type: 'mobile' },
          ],
        },
        workflow_options: {
          skip_duplicate_check: false,
          background_mode: false,
        },
      });

      expect(result.success).toBe(true);
      expect(result.data.contactId).toBe('contact-123');
      expect(result.data.contact).toBeDefined();
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalled();
    });

    it('should reject oversized payloads (DoS prevention)', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      // Create a payload larger than 100KB
      const largeNotes = 'x'.repeat(101 * 1024);

      const result = await handler.handler({
        streamlined_data: {
          first_name: 'John',
          notes: largeNotes,
        },
        workflow_options: {},
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('too large');
      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).not.toHaveBeenCalled();
    });

    it('should handle skipDuplicateCheck option', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      await handler.handler({
        streamlined_data: {
          first_name: 'John',
        },
        workflow_options: {
          skip_duplicate_check: true,
        },
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          auto_deduplicate: false,
          skip_deduplication: true,
        })
      );
    });

    it('should handle backgroundMode option', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      await handler.handler({
        streamlined_data: {
          first_name: 'John',
        },
        workflow_options: {
          background_mode: true,
        },
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          background_mode: true,
        })
      );
    });

    it('should handle skipCompanyExtraction option', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      await handler.handler({
        streamlined_data: {
          first_name: 'John',
        },
        workflow_options: {
          skip_company_extraction: true,
        },
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          skip_company_extraction: true,
        })
      );
    });

    it('should transform response to frontend format', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      const mockResult = {
        success: true,
        data: {
          contact: { id: 'contact-123', name: 'John Doe' },
          was_merged: true,
          created_relations: ['rel-1', 'rel-2'],
          duplicates_found: [{ id: 'dup-1' }],
          warnings: ['Warning message'],
        },
      };

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue(mockResult);

      const result = await handler.handler({
        streamlined_data: { first_name: 'John' },
        workflow_options: {},
      });

      expect(result).toEqual({
        success: true,
        data: {
          contactId: 'contact-123',
          contact: { id: 'contact-123', name: 'John Doe' },
          wasMerged: true,
          createdRelations: ['rel-1', 'rel-2'],
          duplicatesFound: [{ id: 'dup-1' }],
          warnings: ['Warning message'],
        },
      });
    });

    it('should preserve emails and phones in correct format', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      const emails = [
        { address: 'john@work.com', is_primary: true, type: 'work' },
        { address: 'john@personal.com', is_primary: false, type: 'personal' },
      ];

      const phones = [
        {
          number: '123-456-7890',
          is_primary: true,
          type: 'mobile',
          country_code: '+1',
        },
      ];

      await handler.handler({
        streamlined_data: {
          first_name: 'John',
          emails,
          phones,
        },
        workflow_options: {},
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            emails,
            phones,
          }),
        })
      );
    });

    it('should handle empty emails and phones arrays', async () => {
      const handler = registeredHandlers.get('contact:streamlined:create');

      mockServices.kgContactWorkflowService!.createContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: { contact: { id: 'contact-123' } },
        });

      await handler.handler({
        streamlined_data: {
          first_name: 'John',
          // No emails or phones
        },
        workflow_options: {},
      });

      expect(
        mockServices.kgContactWorkflowService!.createContact
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          contact_data: expect.objectContaining({
            emails: [],
            phones: [],
          }),
        })
      );
    });
  });
});
