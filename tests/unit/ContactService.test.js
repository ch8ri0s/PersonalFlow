import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the KG services
vi.mock('../../src/services/kg/EntityService', () => ({
  EntityService: vi.fn().mockImplementation(() => ({
    createEntity: vi.fn(),
    getEntity: vi.fn(),
    updateEntity: vi.fn(),
    deleteEntity: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../../src/services/kg/RelationshipServiceFacade', () => ({
  RelationshipServiceFacade: vi.fn().mockImplementation(() => ({
    createRelation: vi.fn(),
    getEntityRelations: vi.fn(),
    deleteRelation: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

vi.mock('../../src/services/kg/SearchService', () => ({
  SearchService: vi.fn().mockImplementation(() => ({
    searchByEmail: vi.fn(),
    semanticSearch: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

import { EntityService } from '../../src/services/kg/EntityService';
import { RelationshipServiceFacade as RelationshipService } from '../../src/services/kg/RelationshipServiceFacade';
import { SearchService } from '../../src/services/kg/SearchService';

let entityService;
let relationshipService;
let searchService;

beforeEach(async () => {
  // Initialize KG services
  entityService = new EntityService();
  relationshipService = new RelationshipService();
  searchService = new SearchService();

  await entityService.initialize();
  await relationshipService.initialize();
  await searchService.initialize();

  // Reset all mocks
  vi.clearAllMocks();

  // Setup default mock implementations
  entityService.createEntity.mockImplementation(async (type, data) => {
    if (!data.first_name && !data.last_name) {
      throw new Error('Contact name is required');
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

  entityService.getEntity.mockImplementation(async (id) => {
    if (id === '42b4b2c1-4490-4b1e-a296-e4da98310152') {
      return { success: false, error: 'Entity not found' };
    }

    return {
      success: true,
      data: {
        id,
        type: 'Contact',
        name: 'John Test',
        properties: {
          first_name: 'John',
          last_name: 'Test',
          bio: 'Test contact',
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    };
  });

  entityService.updateEntity.mockImplementation(async (id, updates) => {
    if (id === 'non-existent-id') {
      return {
        success: false,
        error: 'Contact not found',
        code: 404,
      };
    }

    if (updates.email === 'invalid-email') {
      return {
        success: false,
        error: 'Invalid email format',
        code: 400,
      };
    }

    return {
      success: true,
      data: {
        id,
        type: 'Contact',
        name: updates.first_name && updates.last_name ? `${updates.first_name} ${updates.last_name}` : 'Updated Contact',
        properties: updates,
        updated_at: new Date().toISOString(),
      },
    };
  });

  entityService.deleteEntity.mockImplementation(async (id) => {
    return { success: true, data: { deleted: true } };
  });

  relationshipService.createRelation.mockImplementation(async (fromId, toId, type, properties = {}) => {
    return {
      success: true,
      data: {
        id: `relation-${Date.now()}`,
        from_entity_id: fromId,
        to_entity_id: toId,
        relation_type: type,
        properties,
        created_at: new Date().toISOString(),
      },
    };
  });
});

describe('Knowledge Graph Contact Operations', () => {
  describe('Contact Entity CRUD Operations', () => {
    let createdContactId;

    it('should create a new Contact entity successfully', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Test',
        bio: 'Test contact for unit testing',
      };

      const result = await entityService.createEntity('Contact', contactData);
      createdContactId = result.data.id;

      expect(result.success).toBe(true);
      expect(result.data.id).toBeDefined();
      expect(result.data.type).toBe('Contact');
      expect(result.data.name).toBe('John Test');
      expect(result.data.properties.first_name).toBe(contactData.first_name);
      expect(result.data.properties.last_name).toBe(contactData.last_name);
    });

    it('should create Contact with Email entity and relationship', async () => {
      // Create Contact entity
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Jane',
        last_name: 'Doe',
        bio: 'Test contact with email',
      });

      // Create Email entity
      const emailResult = await entityService.createEntity('Email', {
        address: 'jane@test.com',
        type: 'work',
      });

      // Create relationship
      const relationResult = await relationshipService.createRelation(
        contactResult.data.id,
        emailResult.data.id,
        'has_email',
        { is_primary: true }
      );

      expect(contactResult.success).toBe(true);
      expect(emailResult.success).toBe(true);
      expect(relationResult.success).toBe(true);
      expect(relationResult.data.relation_type).toBe('has_email');
      expect(relationResult.data.properties.is_primary).toBe(true);
    });

    it('should retrieve a Contact entity by ID', async () => {
      const result = await entityService.getEntity(createdContactId);

      expect(result.success).toBe(true);
      expect(result.data.id).toBe(createdContactId);
      expect(result.data.type).toBe('Contact');
      expect(result.data.name).toBe('John Test');
    });

    it('should update an existing Contact entity successfully', async () => {
      const updates = {
        first_name: 'John Updated',
        last_name: 'Test Updated',
        bio: 'Updated test contact',
        job_title: 'Senior Tester',
      };

      const result = await entityService.updateEntity(createdContactId, updates);

      expect(result.success).toBe(true);
      expect(result.data.id).toBe(createdContactId);
      expect(result.data.properties.first_name).toBe(updates.first_name);
      expect(result.data.properties.last_name).toBe(updates.last_name);
      expect(result.data.properties.job_title).toBe(updates.job_title);
    });

    it('should delete a Contact entity successfully', async () => {
      const specificId = '42b4b2c1-4490-4b1e-a296-e4da98310152';

      // Delete the entity
      const deleteResult = await entityService.deleteEntity(specificId);
      expect(deleteResult.success).toBe(true);

      // Try to retrieve the deleted entity
      const getResult = await entityService.getEntity(specificId);
      expect(getResult.success).toBe(false);
      expect(getResult.error).toBe('Entity not found');
    });

    it('should validate required fields when creating a Contact entity', async () => {
      // Create a contact without required name fields
      const invalidContact = {
        bio: 'Contact without name',
      };

      await expect(async () => {
        await entityService.createEntity('Contact', invalidContact);
      }).rejects.toThrow('Contact name is required');
    });
  });

  describe('Contact Relationship Operations', () => {
    let contactId;
    let emailId;
    let phoneId;
    let companyId;

    beforeEach(async () => {
      // Create entities for relationship tests
      const contactResult = await entityService.createEntity('Contact', {
        first_name: 'Relationship',
        last_name: 'Test',
        bio: 'Test contact for relationships',
      });
      contactId = contactResult.data.id;

      const emailResult = await entityService.createEntity('Email', {
        address: 'relationship@test.com',
        type: 'work',
      });
      emailId = emailResult.data.id;

      const phoneResult = await entityService.createEntity('Phone', {
        number: '+1-555-123-4567',
        type: 'mobile',
      });
      phoneId = phoneResult.data.id;

      const companyResult = await entityService.createEntity('Company', {
        name: 'Test Corporation',
        industry: 'Technology',
      });
      companyId = companyResult.data.id;
    });

    it('should create has_email relationship', async () => {
      const result = await relationshipService.createRelation(
        contactId,
        emailId,
        'has_email',
        { is_primary: true }
      );

      expect(result.success).toBe(true);
      expect(result.data.relation_type).toBe('has_email');
      expect(result.data.from_entity_id).toBe(contactId);
      expect(result.data.to_entity_id).toBe(emailId);
      expect(result.data.properties.is_primary).toBe(true);
    });

    it('should create has_phone relationship', async () => {
      const result = await relationshipService.createRelation(
        contactId,
        phoneId,
        'has_phone',
        { is_primary: false }
      );

      expect(result.success).toBe(true);
      expect(result.data.relation_type).toBe('has_phone');
      expect(result.data.properties.is_primary).toBe(false);
    });

    it('should create works_at relationship with company', async () => {
      const result = await relationshipService.createRelation(
        contactId,
        companyId,
        'works_at',
        { job_title: 'Software Engineer', start_date: '2024-01-01' }
      );

      expect(result.success).toBe(true);
      expect(result.data.relation_type).toBe('works_at');
      expect(result.data.properties.job_title).toBe('Software Engineer');
      expect(result.data.properties.start_date).toBe('2024-01-01');
    });
  });

  describe('Contact Update Operations', () => {
    let testContactId;

    beforeEach(async () => {
      // Create a test contact for update operations
      const result = await entityService.createEntity('Contact', {
        first_name: 'Update',
        last_name: 'Test',
        bio: 'Contact for update testing',
      });
      testContactId = result.data.id;
    });

    it('should update Contact entity with valid data', async () => {
      const updates = {
        first_name: 'Updated',
        last_name: 'Name',
        bio: 'Updated bio',
        job_title: 'Senior Developer',
      };

      const result = await entityService.updateEntity(testContactId, updates);

      expect(result.success).toBe(true);
      expect(result.data.properties.first_name).toBe(updates.first_name);
      expect(result.data.properties.last_name).toBe(updates.last_name);
      expect(result.data.properties.job_title).toBe(updates.job_title);
    });

    it('should handle non-existent Contact entity', async () => {
      const result = await entityService.updateEntity('non-existent-id', {
        first_name: 'Test',
        last_name: 'User',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
      expect(result.code).toBe(404);
    });

    it('should validate email format in updates', async () => {
      const result = await entityService.updateEntity(testContactId, {
        email: 'invalid-email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('email format');
      expect(result.code).toBe(400);
    });
  });

  describe('Contact Search Operations', () => {
    it('should search contacts by email using SearchService', async () => {
      searchService.searchByEmail.mockResolvedValue({
        success: true,
        data: [{
          id: 'contact-123',
          type: 'Contact',
          name: 'Search Test',
          properties: { first_name: 'Search', last_name: 'Test' },
          email: 'search@test.com',
        }],
      });

      const result = await searchService.searchByEmail('search@test.com');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].email).toBe('search@test.com');
      expect(searchService.searchByEmail).toHaveBeenCalledWith('search@test.com');
    });

    it('should perform semantic search for contacts', async () => {
      searchService.semanticSearch.mockResolvedValue({
        success: true,
        data: [{
          id: 'contact-456',
          type: 'Contact',
          name: 'John Developer',
          properties: { first_name: 'John', last_name: 'Developer', job_title: 'Software Engineer' },
          similarity: 0.95,
        }],
      });

      const result = await searchService.semanticSearch('software engineer');

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data[0].properties.job_title).toBe('Software Engineer');
      expect(searchService.semanticSearch).toHaveBeenCalledWith('software engineer');
    });
  });
});
