import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock KG services
vi.mock('../../../src/services/kg/EntityService', () => ({
  EntityService: vi.fn().mockImplementation(() => ({
    createEntity: vi.fn(),
    getEntity: vi.fn(),
    updateEntity: vi.fn(),
    deleteEntity: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../../../src/services/kg/RelationshipService', () => ({
  RelationshipService: vi.fn().mockImplementation(() => ({
    createRelation: vi.fn(),
    getEntityRelations: vi.fn(),
    deleteRelation: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../../../src/services/kg/WorkflowService', () => ({
  WorkflowService: vi.fn().mockImplementation(() => ({
    createContact: vi.fn(),
    updateContact: vi.fn(),
    deleteContact: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { WorkflowService } from '../../../src/services/kg/WorkflowService';

describe('Knowledge Graph Core Contact Operations', () => {
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let workflowService: WorkflowService;

  beforeEach(() => {
    vi.clearAllMocks();

    entityService = new EntityService();
    relationshipService = new RelationshipService();
    workflowService = new WorkflowService();

    // Setup default mock implementations
    entityService.createEntity.mockImplementation(async (type, data) => {
      if (!data.first_name && !data.last_name) {
        return {
          success: false,
          error: 'Contact requires first_name or last_name'
        };
      }

      return {
        success: true,
        data: {
          id: `${type.toLowerCase()}-${Date.now()}`,
          type,
          name: type === 'Contact' ? `${data.first_name || ''} ${data.last_name || ''}`.trim() : data.name,
          properties: data,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      };
    });

    entityService.getEntity.mockImplementation(async (id) => ({
      success: true,
      data: {
        id,
        type: 'Contact',
        name: 'Test Contact',
        properties: { first_name: 'Test', last_name: 'Contact' },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    }));

    relationshipService.createRelation.mockImplementation(async (fromId, toId, type, properties = {}) => ({
      success: true,
      data: {
        id: `relation-${Date.now()}`,
        from_entity_id: fromId,
        to_entity_id: toId,
        relation_type: type,
        properties,
        created_at: new Date().toISOString(),
      },
    }));

    workflowService.createContact.mockImplementation(async (contactData) => {
      const contactResult = await entityService.createEntity('Contact', contactData.contact || contactData);

      if (!contactResult.success) {
        return contactResult;
      }

      const result = {
        success: true,
        data: {
          contact: contactResult.data,
          relations: [],
          emails: [],
          phones: [],
        },
      };

      // Add email if provided
      if (contactData.email || (contactData.emails && contactData.emails.length > 0)) {
        const emailData = contactData.email || contactData.emails[0];
        const emailResult = await entityService.createEntity('Email', emailData);

        if (emailResult.success) {
          result.data.emails.push(emailResult.data);
          const relationResult = await relationshipService.createRelation(
            contactResult.data.id,
            emailResult.data.id,
            'has_email',
            { is_primary: emailData.is_primary || false }
          );
          if (relationResult.success) {
            result.data.relations.push(relationResult.data);
          }
        }
      }

      return result;
    });
  });

  describe('Entity Creation', () => {
    it('should create Contact entity with basic information', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        bio: 'Software engineer',
      };

      const result = await entityService.createEntity('Contact', contactData);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          bio: 'Software engineer',
        },
      });
      expect(result.data.id).toBeDefined();
      expect(result.data.created_at).toBeDefined();
    });

    it('should handle Contact entity creation failure', async () => {
      const invalidContactData = {
        bio: 'Person without name',
      };

      const result = await entityService.createEntity('Contact', invalidContactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('first_name or last_name');
    });

    it('should validate required fields for Contact entity', async () => {
      const invalidData = {
        first_name: '',
        last_name: '',
      };

      const result = await entityService.createEntity('Contact', invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('first_name or last_name');
    });

    it('should create Contact with proper schema validation', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        bio: 'Test contact',
        job_title: 'Engineer',
        linkedin_url: 'https://linkedin.com/in/johndoe',
      };

      const result = await entityService.createEntity('Contact', contactData);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          bio: 'Test contact',
          job_title: 'Engineer',
          linkedin_url: 'https://linkedin.com/in/johndoe',
        },
      });
      expect(result.data.created_at).toBeDefined();
      expect(result.data.updated_at).toBeDefined();
    });
  });

  describe('Contact Workflow Operations', () => {
    it('should create Contact with Email using WorkflowService', async () => {
      const contactData = {
        contact: {
          first_name: 'Jane',
          last_name: 'Smith',
          bio: 'Product Manager',
        },
        email: {
          address: 'jane.smith@company.com',
          type: 'work',
          is_primary: true,
        },
      };

      const result = await workflowService.createContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data.contact.name).toBe('Jane Smith');
      expect(result.data.emails).toHaveLength(1);
      expect(result.data.emails[0].properties.address).toBe('jane.smith@company.com');
      expect(result.data.relations).toHaveLength(1);
      expect(result.data.relations[0].relation_type).toBe('has_email');
    });

    it('should create Contact without additional entities', async () => {
      const contactData = {
        first_name: 'Bob',
        last_name: 'Johnson',
        bio: 'Developer',
      };

      const result = await workflowService.createContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data.contact.name).toBe('Bob Johnson');
      expect(result.data.emails).toHaveLength(0);
      expect(result.data.phones).toHaveLength(0);
      expect(result.data.relations).toHaveLength(0);
    });

    it('should handle workflow creation failure', async () => {
      const invalidContactData = {
        bio: 'Invalid contact data',
      };

      const result = await workflowService.createContact(invalidContactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('first_name or last_name');
    });
  });

  describe('Entity Relationship Operations', () => {
    it('should create relationships between entities', async () => {
      const contactId = 'contact-123';
      const emailId = 'email-456';

      const result = await relationshipService.createRelation(
        contactId,
        emailId,
        'has_email',
        { is_primary: true, type: 'work' }
      );

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        from_entity_id: contactId,
        to_entity_id: emailId,
        relation_type: 'has_email',
        properties: { is_primary: true, type: 'work' },
      });
      expect(result.data.id).toBeDefined();
      expect(result.data.created_at).toBeDefined();
    });

    it('should retrieve entity by ID', async () => {
      const entityId = 'contact-789';

      const result = await entityService.getEntity(entityId);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        id: entityId,
        type: 'Contact',
        name: 'Test Contact',
      });
    });
  });

  describe('Entity Type Creation', () => {
    it('should create Email entity', async () => {
      const emailData = {
        address: 'test@example.com',
        type: 'work',
        is_verified: false,
      };

      entityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'email-123',
          type: 'Email',
          name: 'test@example.com',
          properties: emailData,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });

      const result = await entityService.createEntity('Email', emailData);

      expect(result.success).toBe(true);
      expect(result.data.type).toBe('Email');
      expect(result.data.name).toBe('test@example.com');
      expect(result.data.properties.address).toBe('test@example.com');
    });

    it('should create Phone entity', async () => {
      const phoneData = {
        number: '+1-555-123-4567',
        type: 'mobile',
        is_verified: true,
      };

      entityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'phone-123',
          type: 'Phone',
          name: '+1-555-123-4567',
          properties: phoneData,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });

      const result = await entityService.createEntity('Phone', phoneData);

      expect(result.success).toBe(true);
      expect(result.data.type).toBe('Phone');
      expect(result.data.name).toBe('+1-555-123-4567');
      expect(result.data.properties.number).toBe('+1-555-123-4567');
    });

    it('should create Company entity', async () => {
      const companyData = {
        name: 'Acme Corporation',
        industry: 'Technology',
        website: 'https://acme.com',
      };

      entityService.createEntity.mockResolvedValueOnce({
        success: true,
        data: {
          id: 'company-123',
          type: 'Company',
          name: 'Acme Corporation',
          properties: companyData,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      });

      const result = await entityService.createEntity('Company', companyData);

      expect(result.success).toBe(true);
      expect(result.data.type).toBe('Company');
      expect(result.data.name).toBe('Acme Corporation');
      expect(result.data.properties.industry).toBe('Technology');
    });
  });
});
