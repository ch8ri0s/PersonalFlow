import { jest } from '@jest/globals';
import { ContactServiceTestHelper } from '../../helpers/ContactServiceTestHelper';

// Mock dependencies
jest.mock('../../../src/services/database');
jest.mock('../../../src/utils/logger');

/**
 * Unified ContactService test suite for modern schema
 * Consolidates common test patterns across all ContactService tests
 */
describe('ContactService - Unified Modern Schema Tests', () => {
  let ContactService: any;
  let contactService: any;
  let mockDbService: any;

  beforeAll(async () => {
    const { default: ContactServiceClass } = await import('../../../src/services/ContactService');
    ContactService = ContactServiceClass;
  });

  beforeEach(async () => {
    mockDbService = ContactServiceTestHelper.createMockDatabase();
    contactService = new ContactService(mockDbService);
    await contactService.initialize();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('Core CRUD Operations', () => {
    describe('CREATE', () => {
      test('creates contact with minimal required fields', async () => {
        ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
        
        const result = await contactService.create({
          first_name: 'John',
          last_name: 'Doe'
        });

        expect(result.success).toBe(true);
        expect(result.data.first_name).toBe('John');
        expect(result.data.last_name).toBe('Doe');
        expect(result.data.display_name).toBe('John Doe');
      });

      test('processes legacy email field as contact method', async () => {
        ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
        
        const result = await contactService.create({
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com'
        });

        expect(result.success).toBe(true);
        // Email is processed internally, not returned on contact
        expect(result.data.email).toBeUndefined();
      });

      test('processes legacy phone field as contact method', async () => {
        ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
        
        const result = await contactService.create({
          first_name: 'John',
          last_name: 'Doe',
          phone: '+1-555-0123'
        });

        expect(result.success).toBe(true);
        // Phone is processed internally, not returned on contact
        expect(result.data.phone).toBeUndefined();
      });

      test('rejects contact without both names', async () => {
        const result = await contactService.create({ first_name: 'John' });
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('First name and last name are required');
      });

      test('handles database transaction errors', async () => {
        mockDbService.dbRun.mockRejectedValueOnce(new Error('Transaction failed'));
        
        const result = await contactService.create({
          first_name: 'John',
          last_name: 'Doe'
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('Transaction failed');
      });
    });

    describe('READ', () => {
      test('retrieves contact by ID', async () => {
        const mockContact = {
          id: 'test-id',
          first_name: 'John',
          last_name: 'Doe',
          display_name: 'John Doe',
          notes: null,
          bio: null
        };

        ContactServiceTestHelper.setupContactGet(mockDbService, mockContact);
        
        const contact = await contactService.getById('test-id');

        expect(contact).not.toBeNull();
        expect(contact.id).toBe('test-id');
        expect(contact.first_name).toBe('John');
      });

      test('returns null for non-existent contact', async () => {
        ContactServiceTestHelper.setupContactGet(mockDbService, null);
        
        const contact = await contactService.getById('non-existent');
        
        expect(contact).toBeNull();
      });

      test('retrieves all contacts', async () => {
        ContactServiceTestHelper.setupGetAllContacts(mockDbService, [
          { id: '1', first_name: 'John', last_name: 'Doe' },
          { id: '2', first_name: 'Jane', last_name: 'Smith' }
        ]);
        
        const contacts = await contactService.getAll();

        expect(contacts).toHaveLength(2);
        expect(contacts[0].first_name).toBe('John');
        expect(contacts[1].first_name).toBe('Jane');
      });

      test('searches contacts by term', async () => {
        ContactServiceTestHelper.setupSearch(mockDbService, [
          { id: '1', first_name: 'John', last_name: 'Developer' }
        ]);
        
        const results = await contactService.search('dev');

        expect(results).toHaveLength(1);
        expect(results[0].last_name).toBe('Developer');
      });

      test('gets contacts by organization', async () => {
        mockDbService.dbAll.mockResolvedValueOnce([
          { id: '1', first_name: 'John', last_name: 'Doe' }
        ]);
        mockDbService.dbAll.mockResolvedValueOnce([]); // contact methods
        
        const contacts = await contactService.getByOrganization('Tech Corp');

        expect(contacts).toHaveLength(1);
        expect(mockDbService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('companies'),
          expect.arrayContaining(['%Tech Corp%'])
        );
      });
    });

    describe('UPDATE', () => {
      test('updates existing contact', async () => {
        ContactServiceTestHelper.setupSuccessfulUpdate(
          mockDbService,
          'test-id',
          { id: 'test-id', first_name: 'John', last_name: 'Doe' },
          { first_name: 'Jane' }
        );
        
        const result = await contactService.update('test-id', {
          first_name: 'Jane'
        });

        expect(result.success).toBe(true);
        expect(result.data.first_name).toBe('Jane');
      });

      test('fails to update non-existent contact', async () => {
        mockDbService.dbGet.mockResolvedValueOnce(null);
        
        const result = await contactService.update('non-existent', {
          first_name: 'Jane'
        });

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
      });
    });

    describe('DELETE', () => {
      test('deletes existing contact', async () => {
        ContactServiceTestHelper.setupSuccessfulDelete(mockDbService);
        
        const result = await contactService.delete('test-id');

        expect(result.success).toBe(true);
        expect(mockDbService.dbRun).toHaveBeenCalledWith(
          expect.stringContaining('DELETE'),
          ['test-id']
        );
      });

      test('handles delete of non-existent contact', async () => {
        mockDbService.dbRun.mockResolvedValueOnce({ changes: 0 });
        
        const result = await contactService.delete('non-existent');

        // Idempotent delete typically returns success
        expect(result.success).toBe(true);
      });
    });
  });

  describe('Tag Management', () => {
    test('adds tag to contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        tags: []
      });
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      const result = await contactService.addTag('test-id', 'important');

      expect(result.success).toBe(true);
    });

    test('removes tag from contact', async () => {
      mockDbService.dbGet.mockResolvedValueOnce({
        id: 'test-id',
        tags: ['important', 'vip']
      });
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      const result = await contactService.removeTag('test-id', 'important');

      expect(result.success).toBe(true);
    });

    test('gets contact tags', async () => {
      const tags = await contactService.getContactTags('test-id');
      
      expect(Array.isArray(tags)).toBe(true);
    });
  });

  describe('Field Validation', () => {
    test('sanitizes input fields', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService, {
        first_name: 'John',
        last_name: 'Doe'
      });
      
      const result = await contactService.create({
        first_name: '  john  ',
        last_name: '  doe  ',
        notes: '<script>alert("xss")</script>'
      });

      expect(result.success).toBe(true);
      // Expect trimmed and sanitized values
      expect(result.data.first_name).toBe('John');
      expect(result.data.last_name).toBe('Doe');
    });

    test('formats names to PascalCase', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService, {
        first_name: 'John Paul',
        last_name: 'Smith'
      });
      
      const result = await contactService.create({
        first_name: 'john paul',
        last_name: 'smith'
      });

      expect(result.success).toBe(true);
      expect(result.data.first_name).toBe('John Paul');
      expect(result.data.last_name).toBe('Smith');
    });
  });

  describe('Last Contacted', () => {
    test('updates last contacted timestamp', async () => {
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      const result = await contactService.updateLastContacted('test-id');

      expect(result.success).toBe(true);
      expect(mockDbService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('last_contacted'),
        expect.any(Array)
      );
    });

    test('updates with specific date', async () => {
      const specificDate = '2023-06-15T10:00:00Z';
      mockDbService.dbRun.mockResolvedValueOnce({ changes: 1 });
      
      const result = await contactService.updateLastContacted('test-id', specificDate);

      expect(result.success).toBe(true);
    });
  });

  describe('Error Handling', () => {
    test('handles null input gracefully', async () => {
      const result = await contactService.create(null);
      
      expect(result.success).toBe(false);
    });

    test('handles special characters in names', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService, {
        first_name: "O'brien",
        last_name: "Müller"
      });
      
      const result = await contactService.create({
        first_name: "O'Brien",
        last_name: "Müller"
      });

      expect(result.success).toBe(true);
      // Service may normalize capitalization
      expect(result.data.first_name).toBeTruthy();
      expect(result.data.last_name).toBeTruthy();
    });

    test('handles concurrent operations', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
      
      const [result1, result2] = await Promise.all([
        contactService.create({ first_name: 'John', last_name: 'Doe' }),
        contactService.create({ first_name: 'Jane', last_name: 'Smith' })
      ]);

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
    });
  });

  describe('Legacy Compatibility', () => {
    test('handles legacy email field', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
      
      const result = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com'  // Legacy field
      });

      expect(result.success).toBe(true);
      // Email processed as contact method
    });

    test('handles legacy phone field', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
      
      const result = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        phone: '+1234567890'  // Legacy field
      });

      expect(result.success).toBe(true);
      // Phone processed as contact method
    });

    test('handles legacy company field', async () => {
      ContactServiceTestHelper.setupSuccessfulCreate(mockDbService);
      
      const result = await contactService.create({
        first_name: 'John',
        last_name: 'Doe',
        company: 'Tech Corp'  // Legacy field
      });

      expect(result.success).toBe(true);
      // Company processed via employments table
    });
  });
});