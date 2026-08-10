/**
 * Unit tests for Contact Detail IPC Handlers
 * Tests contact:getDetail handler for fetching hydrated contact with employment and notes
 *
 * Feature: 006-contact-details-page
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import { registerContactDetailHandlers } from '../../../../src/electron/handlers/migrated/contact/contactDetailHandlers';
import type { Services } from '../../../../src/types/serviceManager';
import type { Entity } from '../../../../src/types/kg';

describe('contactDetailHandlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Partial<Services>;
  let registeredHandlers: Map<string, any>;

  // Mock contact entity
  const mockContactEntity: Entity = {
    id: 'contact-123',
    type: 'Contact',
    name: 'John Doe',
    properties: {
      first_name: 'John',
      last_name: 'Doe',
      job_title: 'Engineer',
      emails: [{ address: 'john@example.com', type: 'work', is_primary: true }],
      phones: [{ number: '+1234567890', type: 'mobile', is_primary: true }],
      tags: ['important', 'client'],
      linkedin_url: 'https://linkedin.com/in/johndoe',
    },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
  };

  // Mock company entity
  const mockCompanyEntity: Entity = {
    id: 'company-456',
    type: 'Company',
    name: 'Acme Corp',
    properties: {
      name: 'Acme Corp',
      industry: 'Technology',
    },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-02T00:00:00Z',
  };

  // Mock works_at relation
  const mockWorksAtRelation = {
    id: 'rel-789',
    from_entity_id: 'contact-123',
    to_entity_id: 'company-456',
    relation_type: 'works_at',
    properties: {
      position: 'Senior Engineer',
      start_date: '2023-01-01',
      is_current: true,
    },
    created_at: '2024-01-01T00:00:00Z',
  };

  // Mock note entity
  const mockNoteEntity: Entity = {
    id: 'note-abc',
    type: 'Note',
    name: 'Meeting notes',
    properties: {
      content: 'Great meeting today',
      title: 'Q1 Planning',
    },
    confidence: 1.0,
    is_current: true,
    created_at: '2024-01-03T00:00:00Z',
  };

  beforeEach(() => {
    // Create mock services
    mockServices = {
      kgEntityService: {
        getEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
      } as any,
      kgRelationshipService: {
        queryRelations: vi.fn(),
        getRelation: vi.fn(),
      } as any,
      contactHydrationService: {
        hydrateContact: vi.fn(),
      } as any,
      kgContactRelationService: {
        updateWorksAtRelation: vi.fn(),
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
    registerContactDetailHandlers(factory, mockServices as Services);
  });

  describe('contact:getDetail', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:getDetail');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 100, windowMs: 60000 });
    });

    it('should fetch contact with hydrated emails and phones', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      // Mock entity service
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      // Mock hydration service
      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Mock relationship service (no employment)
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_notes: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.contact).toBeDefined();
      expect(result.data.contact.id).toBe('contact-123');
      expect(result.data.contact.firstName).toBe('John');
      expect(result.data.contact.lastName).toBe('Doe');
      expect(result.data.employment).toEqual([]);
    });

    it('should include employment history when requested', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      // Mock entity service
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      // Mock hydration service
      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Mock relationship service with works_at relation
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [mockWorksAtRelation],
        });

      // Mock getEntitiesByIds for company
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [mockCompanyEntity],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_notes: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.employment).toHaveLength(1);
      expect(result.data.employment[0].companyId).toBe('company-456');
      expect(result.data.employment[0].companyName).toBe('Acme Corp');
      expect(result.data.employment[0].position).toBe('Senior Engineer');
      expect(result.data.employment[0].isCurrent).toBe(true);
    });

    it('employment position prefers the canonical works_at title key over legacy keys', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });
      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({ success: true, data: mockContactEntity });
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            {
              ...mockWorksAtRelation,
              properties: {
                // Canonical writer key must win over the legacy keys.
                title: 'Chief Rocketeer',
                position: 'Stale Position',
                job_title: 'Stale Legacy Title',
                start_date: '2023-01-01',
                is_current: true,
              },
            },
          ],
        });
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({ success: true, data: [mockCompanyEntity] });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_notes: false,
      });

      expect(result.success).toBe(true);
      expect(result.data.employment[0].position).toBe('Chief Rocketeer');
    });

    it('should include notes when requested', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      // Mock entity service
      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      // Mock hydration service
      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Mock relationship service - employment, notes, and last interaction
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [] }) // employment
        .mockResolvedValueOnce({
          // notes
          success: true,
          data: [{ id: 'rel-note', to_entity_id: 'note-abc' }],
        })
        .mockResolvedValueOnce({ success: true, data: [] }); // last interaction

      // Mock getEntitiesByIds for notes
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [mockNoteEntity],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_notes: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.notes).toBeDefined();
      expect(result.data.notes).toHaveLength(1);
      expect(result.data.notes[0].content).toBe('Great meeting today');
    });

    it('should return error when contact not found', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const result = await handler.handler({
        id: 'non-existent',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact not found');
    });

    it('should return error when entity is not a Contact', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: { ...mockContactEntity, type: 'Company' },
      });

      const result = await handler.handler({
        id: 'contact-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Entity is not a Contact');
    });

    it('should return error when services not available', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      // Register with empty services
      const emptyServices = {} as Services;
      registerContactDetailHandlers(factory, emptyServices);
      const newHandler = registeredHandlers.get('contact:getDetail');

      const result = await newHandler.handler({
        id: 'contact-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should transform snake_case to camelCase in response', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const result = await handler.handler({
        id: 'contact-123',
      });

      expect(result.success).toBe(true);
      const contact = result.data.contact;

      // Verify camelCase transformation
      expect(contact.firstName).toBeDefined();
      expect(contact.lastName).toBeDefined();
      expect(contact.jobTitle).toBeDefined();
      expect(contact.linkedinUrl || contact.linkedin).toBeDefined();
      expect(contact.createdAt).toBeDefined();
      expect(contact.updatedAt).toBeDefined();

      // Verify arrays are transformed
      expect(contact.emails).toBeDefined();
      expect(contact.phones).toBeDefined();
      expect(contact.tags).toEqual(['important', 'client']);
    });

    it('should sort employment with current positions first', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Multiple employment records
      const pastRelation = {
        ...mockWorksAtRelation,
        id: 'rel-past',
        to_entity_id: 'company-past',
        properties: {
          position: 'Junior Developer',
          start_date: '2020-01-01',
          end_date: '2022-12-31',
          is_current: false,
        },
      };

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [pastRelation, mockWorksAtRelation], // Past first, current second
        });

      const pastCompany: Entity = {
        id: 'company-past',
        type: 'Company',
        name: 'Old Corp',
        properties: { name: 'Old Corp' },
        confidence: 1.0,
        is_current: true,
        created_at: '2020-01-01T00:00:00Z',
      };

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [pastCompany, mockCompanyEntity],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.employment).toHaveLength(2);
      // Current should be first
      expect(result.data.employment[0].isCurrent).toBe(true);
      expect(result.data.employment[1].isCurrent).toBe(false);
    });
  });

  // Story 3-4: Last Interaction Tests
  describe('fetchLastInteraction (Story 3-4)', () => {
    // Mock interaction entities
    const mockNoteInteraction: Entity = {
      id: 'note-interaction-1',
      type: 'Note',
      name: 'Follow-up call notes',
      properties: {
        content: 'Discussed Q1 roadmap',
        title: 'Roadmap Discussion',
      },
      confidence: 1.0,
      is_current: true,
      created_at: '2026-02-05T10:00:00Z',
    };

    const mockMeetingInteraction: Entity = {
      id: 'meeting-interaction-1',
      type: 'Meeting',
      name: 'Sprint Planning',
      properties: {
        subject: 'Sprint Planning Session',
      },
      confidence: 1.0,
      is_current: true,
      created_at: '2026-02-08T14:00:00Z', // Most recent
    };

    const mockCallInteraction: Entity = {
      id: 'call-interaction-1',
      type: 'Call',
      name: 'Quick sync',
      properties: {
        subject: 'Quick sync call',
      },
      confidence: 1.0,
      is_current: true,
      created_at: '2026-02-07T09:00:00Z',
    };

    it('should return last interaction when contact has notes', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Mock relationship queries
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [] }) // employment (works_at)
        .mockResolvedValueOnce({
          // last interaction relations
          success: true,
          data: [
            {
              id: 'rel-note-1',
              to_entity_id: 'note-interaction-1',
              relation_type: 'has_note',
            },
          ],
        });

      // Mock getEntitiesByIds for interactions
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [mockNoteInteraction],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_last_interaction: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.lastInteraction).toBeDefined();
      expect(result.data.lastInteraction.date).toBe('2026-02-05T10:00:00Z');
      expect(result.data.lastInteraction.type).toBe('Note');
      expect(result.data.lastInteraction.summary).toBe('Roadmap Discussion');
    });

    it('should return most recent interaction when multiple exist', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Mock relationship queries with multiple interaction types
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [] }) // employment
        .mockResolvedValueOnce({
          // last interaction relations
          success: true,
          data: [
            {
              id: 'rel-note-1',
              to_entity_id: 'note-interaction-1',
              relation_type: 'has_note',
            },
            {
              id: 'rel-meeting-1',
              to_entity_id: 'meeting-interaction-1',
              relation_type: 'participated_in',
            },
            {
              id: 'rel-call-1',
              to_entity_id: 'call-interaction-1',
              relation_type: 'participated_in',
            },
          ],
        });

      // Mock getEntitiesByIds - return all interactions
      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [
            mockNoteInteraction, // Feb 5
            mockMeetingInteraction, // Feb 8 (most recent)
            mockCallInteraction, // Feb 7
          ],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_last_interaction: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.lastInteraction).toBeDefined();
      // Should return the Meeting (most recent - Feb 8)
      expect(result.data.lastInteraction.date).toBe('2026-02-08T14:00:00Z');
      expect(result.data.lastInteraction.type).toBe('Meeting');
      expect(result.data.lastInteraction.summary).toBe(
        'Sprint Planning Session'
      );
    });

    it('should return null date/type when contact has no interactions', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // No relations of any type
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_employment: true,
        include_last_interaction: true,
      });

      expect(result.success).toBe(true);
      expect(result.data.lastInteraction).toBeDefined();
      expect(result.data.lastInteraction.date).toBeNull();
      expect(result.data.lastInteraction.type).toBeNull();
    });

    it('should filter out non-interaction entity types', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      // Relations that include non-interaction types
      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [] }) // employment
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'rel-note-1',
              to_entity_id: 'note-interaction-1',
              relation_type: 'has_note',
            },
            {
              id: 'rel-tag-1',
              to_entity_id: 'tag-entity-1',
              relation_type: 'has_tag',
            },
          ],
        });

      // Return a mix of entity types
      const mockTagEntity: Entity = {
        id: 'tag-entity-1',
        type: 'Tag', // Should be filtered out
        name: 'Important',
        properties: {},
        confidence: 1.0,
        is_current: true,
        created_at: '2026-02-10T00:00:00Z', // Most recent but not an interaction type
      };

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [mockNoteInteraction, mockTagEntity],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_last_interaction: true,
      });

      expect(result.success).toBe(true);
      // Should return Note, not Tag (Tag is filtered out)
      expect(result.data.lastInteraction.type).toBe('Note');
      expect(result.data.lastInteraction.date).toBe('2026-02-05T10:00:00Z');
    });

    it('should use content snippet as summary when no title/subject', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      const noteWithContentOnly: Entity = {
        id: 'note-content-only',
        type: 'Note',
        name: 'Untitled note',
        properties: {
          content:
            'This is a very long note content that should be truncated to first 100 characters for the summary display in the UI component.',
        },
        confidence: 1.0,
        is_current: true,
        created_at: '2026-02-08T10:00:00Z',
      };

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [] })
        .mockResolvedValueOnce({
          success: true,
          data: [
            {
              id: 'rel-1',
              to_entity_id: 'note-content-only',
              relation_type: 'has_note',
            },
          ],
        });

      mockServices.kgEntityService!.getEntitiesByIds = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [noteWithContentOnly],
        });

      const result = await handler.handler({
        id: 'contact-123',
        include_last_interaction: true,
      });

      expect(result.success).toBe(true);
      // Summary is truncated to 100 characters from content
      expect(result.data.lastInteraction.summary).toBeDefined();
      expect(result.data.lastInteraction.summary!.length).toBeLessThanOrEqual(
        100
      );
      expect(result.data.lastInteraction.summary).toContain(
        'This is a very long note content'
      );
    });

    it('should not include lastInteraction when includeLastInteraction is false', async () => {
      const handler = registeredHandlers.get('contact:getDetail');

      mockServices.kgEntityService!.getEntity = vi.fn().mockResolvedValue({
        success: true,
        data: mockContactEntity,
      });

      mockServices.contactHydrationService!.hydrateContact = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockContactEntity,
        });

      mockServices.kgRelationshipService!.queryRelations = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const result = await handler.handler({
        id: 'contact-123',
        include_last_interaction: false,
      });

      expect(result.success).toBe(true);
      // Should not have lastInteraction in response
      expect(result.data.lastInteraction).toBeUndefined();
    });
  });

  describe('contact:updateEmployment', () => {
    it('should be registered with correct schema and rate limit', () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      expect(handler).toBeDefined();
      expect(handler.schema).toBeDefined();
      expect(handler.rateLimit).toEqual({ maxRequests: 50, windowMs: 60000 });
    });

    it('should update employment when relation belongs to contact', async () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      // Mock getRelation to return relation owned by this contact
      mockServices.kgRelationshipService!.getRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockWorksAtRelation, // from_entity_id: 'contact-123'
        });

      // Mock successful update
      mockServices.kgContactRelationService!.updateWorksAtRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...mockWorksAtRelation,
            properties: {
              ...mockWorksAtRelation.properties,
              title: 'Lead Engineer',
            },
          },
        });

      const result = await handler.handler({
        contact_id: 'contact-123',
        relation_id: 'rel-789',
        job_title: 'Lead Engineer',
      });

      expect(result.success).toBe(true);
      expect(
        mockServices.kgContactRelationService!.updateWorksAtRelation
      ).toHaveBeenCalledWith(
        'rel-789',
        {
          startDate: undefined,
          endDate: undefined,
          isCurrent: undefined,
          jobTitle: 'Lead Engineer',
        },
        'contact-123'
      );
    });

    it('should reject update when relation does not belong to contact (SECURITY)', async () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      // Mock getRelation to return relation owned by DIFFERENT contact
      mockServices.kgRelationshipService!.getRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...mockWorksAtRelation,
            from_entity_id: 'other-contact-456', // Different contact!
          },
        });

      const result = await handler.handler({
        contact_id: 'contact-123', // Trying to update as if it belongs to this contact
        relation_id: 'rel-789',
        job_title: 'Hacked Title',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'Employment record does not belong to this contact'
      );
      // updateWorksAtRelation should NOT have been called
      expect(
        mockServices.kgContactRelationService!.updateWorksAtRelation
      ).not.toHaveBeenCalled();
    });

    it('should reject update when relation is not works_at type (SECURITY)', async () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      // Mock getRelation to return a different relation type
      mockServices.kgRelationshipService!.getRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {
            ...mockWorksAtRelation,
            relation_type: 'has_email', // Not a works_at relation!
          },
        });

      const result = await handler.handler({
        contact_id: 'contact-123',
        relation_id: 'rel-789',
        job_title: 'Hacked Title',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid employment record');
      expect(
        mockServices.kgContactRelationService!.updateWorksAtRelation
      ).not.toHaveBeenCalled();
    });

    it('should return error when relation not found', async () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      // Mock getRelation to return not found
      mockServices.kgRelationshipService!.getRelation = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Not found',
        });

      const result = await handler.handler({
        contact_id: 'contact-123',
        relation_id: 'non-existent',
        job_title: 'Title',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Employment record not found');
    });

    it('should return error when services not available', async () => {
      // Register with empty services
      const emptyServices = {} as Services;
      registerContactDetailHandlers(factory, emptyServices);
      const handler = registeredHandlers.get('contact:updateEmployment');

      const result = await handler.handler({
        contact_id: 'contact-123',
        relation_id: 'rel-789',
        job_title: 'Title',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Required services not available');
    });

    it('should pass all update fields to service', async () => {
      const handler = registeredHandlers.get('contact:updateEmployment');

      mockServices.kgRelationshipService!.getRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockWorksAtRelation,
        });

      mockServices.kgContactRelationService!.updateWorksAtRelation = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: mockWorksAtRelation,
        });

      await handler.handler({
        contact_id: 'contact-123',
        relation_id: 'rel-789',
        job_title: 'VP Engineering',
        start_date: '2024-01-01',
        end_date: '2024-12-31',
        is_current: false,
      });

      expect(
        mockServices.kgContactRelationService!.updateWorksAtRelation
      ).toHaveBeenCalledWith(
        'rel-789',
        {
          jobTitle: 'VP Engineering',
          startDate: '2024-01-01',
          endDate: '2024-12-31',
          isCurrent: false,
        },
        'contact-123'
      );
    });
  });
});
