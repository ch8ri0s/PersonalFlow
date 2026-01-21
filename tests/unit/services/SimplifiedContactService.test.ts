/**
 * Knowledge Graph Contact Operations Unit Tests
 * Tests the KG-first contact operations in the new architecture
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock KG services
vi.mock('../../../src/services/kg/EntityService', () => ({
  EntityService: vi.fn().mockImplementation(() => ({
    createEntity: vi.fn(),
    getEntity: vi.fn(),
    updateEntity: vi.fn(),
    deleteEntity: vi.fn(),
    searchEntities: vi.fn(),
    getAllEntities: vi.fn(),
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

vi.mock('../../../src/services/kg/SearchService', () => ({
  SearchService: vi.fn().mockImplementation(() => ({
    searchByName: vi.fn(),
    searchByEmail: vi.fn(),
    semanticSearch: vi.fn(),
    initialize: vi.fn().mockResolvedValue(undefined),
  })),
}));

import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { RelationshipServiceFacade as RelationshipService } from '../../../src/services/kg/RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../../../src/services/kg/SearchServiceFacade';

describe('Knowledge Graph Contact Operations Unit Tests', () => {
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;

  beforeEach(() => {
    vi.clearAllMocks();
    entityService = new EntityService();
    relationshipService = new RelationshipService();
    searchService = new SearchService();
  });

  describe('Service Initialization', () => {
    it('should initialize with database service', () => {
      expect(contactService).toBeDefined();
      expect(contactService).toBeInstanceOf(ContactService);
    });

    it('should handle null database service gracefully', () => {
      expect(() => new ContactService(null as any)).not.toThrow();
    });
  });

  describe('Contact Retrieval', () => {
    describe('getAll', () => {
      it('should retrieve all contacts successfully', async () => {
        const mockContacts = [
          { id: '1', first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
          { id: '2', first_name: 'Jane', last_name: 'Smith', email: 'jane@example.com' }
        ];

        mockDb.all.mockResolvedValue(mockContacts);

        const result = await contactService.getAll();

        expect(result.success).toBe(true);
        expect(result.data).toEqual(mockContacts);
        expect(mockDb.all).toHaveBeenCalledWith(
          expect.stringContaining('SELECT'),
          expect.any(Array)
        );
      });

      it('should handle database errors in getAll', async () => {
        mockDb.all.mockRejectedValue(new Error('Database error'));

        const result = await contactService.getAll();

        expect(result.success).toBe(false);
        expect(result.error).toContain('Database error');
      });

      it('should apply filters when provided', async () => {
        const filters = { searchTerm: 'John' };
        mockDb.all.mockResolvedValue([]);

        await contactService.getAll(filters);

        expect(mockDb.all).toHaveBeenCalledWith(
          expect.stringContaining('WHERE'),
          expect.arrayContaining(['%John%'])
        );
      });
    });

    describe('getById', () => {
      it('should retrieve contact by ID successfully', async () => {
        const mockContact = {
          id: '1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        };

        mockDb.get.mockResolvedValue(mockContact);

        const result = await contactService.getById('1');

        expect(result.success).toBe(true);
        expect(result.data).toEqual(mockContact);
        expect(mockDb.get).toHaveBeenCalledWith(
          expect.stringContaining('SELECT'),
          ['1']
        );
      });

      it('should handle non-existent contact', async () => {
        mockDb.get.mockResolvedValue(null);

        const result = await contactService.getById('999');

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });

      it('should validate ID parameter', async () => {
        const result = await contactService.getById('');

        expect(result.success).toBe(false);
        expect(result.error).toContain('ID is required');
      });
    });
  });

  describe('Contact Creation', () => {
    it('should create contact successfully', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      const mockCreatedContact = {
        id: 'new-id-123',
        ...contactData,
        created_at: new Date().toISOString()
      };

      mockDb.run.mockResolvedValue({ lastID: 'new-id-123' });
      mockDb.get.mockResolvedValue(mockCreatedContact);

      const result = await contactService.create(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockCreatedContact);
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('INSERT'),
        expect.arrayContaining([contactData.first_name, contactData.last_name, contactData.email])
      );
    });

    it('should validate required fields', async () => {
      const invalidData = {
        last_name: 'Doe' // Missing first_name
      };

      const result = await contactService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('first_name is required');
    });

    it('should handle duplicate email addresses', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      mockDb.run.mockRejectedValue(new Error('UNIQUE constraint failed: contacts.email'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Email already exists');
    });

    it('should handle database errors during creation', async () => {
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'
      };

      mockDb.run.mockRejectedValue(new Error('Database connection lost'));

      const result = await contactService.create(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection lost');
    });
  });

  describe('Contact Updates', () => {
    it('should update contact successfully', async () => {
      const updateData = {
        first_name: 'Jane',
        email: 'jane@example.com'
      };

      const mockUpdatedContact = {
        id: '1',
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane@example.com',
        updated_at: new Date().toISOString()
      };

      mockDb.run.mockResolvedValue({ changes: 1 });
      mockDb.get.mockResolvedValue(mockUpdatedContact);

      const result = await contactService.update('1', updateData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockUpdatedContact);
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE'),
        expect.arrayContaining([updateData.first_name, updateData.email, '1'])
      );
    });

    it('should handle non-existent contact update', async () => {
      mockDb.run.mockResolvedValue({ changes: 0 });

      const result = await contactService.update('999', { first_name: 'John' });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
    });

    it('should validate update data', async () => {
      const result = await contactService.update('1', {});

      expect(result.success).toBe(false);
      expect(result.error).toContain('No update data provided');
    });

    it('should handle partial updates', async () => {
      const updateData = { first_name: 'Jane' }; // Only updating first name

      mockDb.run.mockResolvedValue({ changes: 1 });
      mockDb.get.mockResolvedValue({
        id: '1',
        first_name: 'Jane',
        last_name: 'Doe', // Unchanged
        email: 'john@example.com' // Unchanged
      });

      const result = await contactService.update('1', updateData);

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('Jane');
      expect(result.data.last_name).toBe('Doe'); // Should remain unchanged
    });
  });

  describe('Contact Deletion', () => {
    it('should delete contact successfully', async () => {
      mockDb.run.mockResolvedValue({ changes: 1 });

      const result = await contactService.delete('1');

      expect(result.success).toBe(true);
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('DELETE'),
        ['1']
      );
    });

    it('should handle non-existent contact deletion', async () => {
      mockDb.run.mockResolvedValue({ changes: 0 });

      const result = await contactService.delete('999');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact not found');
    });

    it('should validate ID parameter for deletion', async () => {
      const result = await contactService.delete('');

      expect(result.success).toBe(false);
      expect(result.error).toContain('ID is required');
    });

    it('should handle cascade deletion of related data', async () => {
      // Test that related emails, phones, etc. are deleted
      mockDb.run.mockResolvedValue({ changes: 1 });

      await contactService.delete('1');

      // Verify that related data deletion queries are called
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM contact_emails'),
        ['1']
      );
      expect(mockDb.run).toHaveBeenCalledWith(
        expect.stringContaining('DELETE FROM contact_phones'),
        ['1']
      );
    });
  });

  describe('Contact Search', () => {
    it('should search contacts by term', async () => {
      const mockSearchResults = [
        { id: '1', first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { id: '2', first_name: 'Johnny', last_name: 'Smith', email: 'johnny@example.com' }
      ];

      mockDb.all.mockResolvedValue(mockSearchResults);

      const result = await contactService.search('John');

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockSearchResults);
      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringContaining('WHERE'),
        expect.arrayContaining(['%John%', '%John%', '%John%']) // first_name, last_name, email
      );
    });

    it('should handle empty search term', async () => {
      const result = await contactService.search('');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Search term is required');
    });

    it('should handle search with no results', async () => {
      mockDb.all.mockResolvedValue([]);

      const result = await contactService.search('NonExistent');

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('should search case-insensitively', async () => {
      mockDb.all.mockResolvedValue([]);

      await contactService.search('JOHN');

      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringContaining('LOWER'),
        expect.arrayContaining(['%john%', '%john%', '%john%'])
      );
    });
  });

  describe('Error Handling and Edge Cases', () => {
    it('should handle database unavailable', async () => {
      const contactServiceWithNullDb = new ContactService(null as any);

      const result = await contactServiceWithNullDb.getAll();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database not available');
    });

    it('should handle database connection errors', async () => {
      mockDb.all.mockRejectedValue(new Error('SQLITE_BUSY'));

      const result = await contactService.getAll();

      expect(result.success).toBe(false);
      expect(result.error).toContain('SQLITE_BUSY');
    });

    it('should handle malformed data gracefully', async () => {
      const malformedData = {
        first_name: null,
        last_name: undefined,
        email: 123 // Wrong type
      };

      const result = await contactService.create(malformedData as any);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle SQL injection attempts', async () => {
      const maliciousSearch = "'; DROP TABLE contacts; --";

      // Should use parameterized queries to prevent SQL injection
      await contactService.search(maliciousSearch);

      expect(mockDb.all).toHaveBeenCalledWith(
        expect.any(String),
        expect.arrayContaining([expect.stringContaining(maliciousSearch)])
      );
    });
  });

  describe('Performance Considerations', () => {
    it('should handle large result sets efficiently', async () => {
      const largeDataset = Array(1000).fill(null).map((_, i) => ({
        id: i.toString(),
        first_name: `User${i}`,
        last_name: `Test${i}`,
        email: `user${i}@example.com`
      }));

      mockDb.all.mockResolvedValue(largeDataset);

      const start = Date.now();
      const result = await contactService.getAll();
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1000);
      expect(duration).toBeLessThan(1000); // Should process within 1 second
    });

    it('should implement query optimization', async () => {
      await contactService.getAll();

      // Verify that optimized queries are used (with proper indexes, etc.)
      expect(mockDb.all).toHaveBeenCalledWith(
        expect.stringMatching(/SELECT.*FROM contacts/),
        expect.any(Array)
      );
    });
  });

  describe('Service State Management', () => {
    it('should maintain consistent state across operations', async () => {
      // Test that multiple operations don't interfere with each other
      const promises = [
        contactService.getAll(),
        contactService.getById('1'),
        contactService.search('John')
      ];

      mockDb.all.mockResolvedValue([]);
      mockDb.get.mockResolvedValue(null);

      const results = await Promise.all(promises);

      expect(results).toHaveLength(3);
      results.forEach(result => {
        expect(result).toHaveProperty('success');
      });
    });
  });
});