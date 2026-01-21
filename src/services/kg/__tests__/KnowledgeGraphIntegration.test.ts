import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { EntityService } from '../EntityService.types';
import { RelationshipServiceFacade as RelationshipService } from '../RelationshipServiceFacade';
import { SearchServiceFacade as SearchService } from '../SearchServiceFacade';
import { ValidationService } from '../ValidationService';
import { TransactionService } from '../TransactionService';

/**
 * Comprehensive Knowledge Graph Integration Tests
 * Tests the 7-service architecture with real scenarios
 */
describe('Knowledge Graph Integration Tests', () => {
  let mockDb: any;
  let entityService: EntityService;
  let relationshipService: RelationshipService;
  let searchService: SearchService;
  let validationService: ValidationService;
  let transactionService: TransactionService;

  beforeEach(async () => {
    // Mock database
    mockDb = {
      db: {
        prepare: vi.fn().mockReturnValue({
          run: vi.fn().mockReturnValue({ changes: 1, lastInsertRowid: 1 }),
          get: vi.fn(),
          all: vi.fn().mockReturnValue([]),
        }),
        transaction: vi.fn().mockImplementation((fn) => fn),
      },
      isConnected: vi.fn().mockReturnValue(true),
      initialize: vi.fn(),
      dbGet: vi.fn().mockResolvedValue({ result: 1 }),
    };

    // Initialize services
    entityService = new EntityService(mockDb);
    relationshipService = new RelationshipService(mockDb);
    searchService = new SearchService(
      mockDb,
      entityService,
      relationshipService
    );
    validationService = new ValidationService();
    transactionService = new TransactionService(mockDb);

    // Initialize all services
    await entityService.initialize();
    await relationshipService.initialize();
    await searchService.initialize();
    await transactionService.initialize();
  });

  describe('Contact Creation Workflow', () => {
    it('should create a complete contact with validation, transactions, and relations', async () => {
      // Test complete contact creation with email and phone
      const contactData = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-123-4567',
        company: 'Tech Corp',
        title: 'Software Engineer',
      };

      // Mock successful entity creation
      mockDb.db.prepare().get.mockReturnValueOnce({
        id: 'contact-123',
        type: 'Contact',
        name: 'John Doe',
        properties: JSON.stringify(contactData),
        created_at: new Date().toISOString(),
      });

      const result = await transactionService.createContactWithRelations(
        contactData,
        [contactData.email],
        [contactData.phone],
        entityService,
        relationshipService,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('contact');
      expect(result.data).toHaveProperty('relations');

      // Verify transaction was used
      expect(mockDb.db.transaction).toHaveBeenCalled();

      // Verify contact creation was called with validated data
      expect(mockDb.db.prepare).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO entities')
      );
    });

    it('should validate and sanitize malicious input', async () => {
      const maliciousData = {
        first_name: 'John<script>alert("xss")</script>',
        last_name: 'Doe; DROP TABLE entities; --',
        email: 'john@example.com<script>',
        bio: 'Bio with <img src=x onerror=alert(1)> injection',
      };

      const validationResult = await validationService.validateEntity(
        'Contact',
        maliciousData
      );

      expect(validationResult.success).toBe(true);
      expect(validationResult.data?.first_name).toBe('John'); // Script tag removed
      expect(validationResult.data?.last_name).toBe(
        'Doe DROP TABLE entities --'
      ); // SQL chars removed
      expect(validationResult.data?.email).toBe('john@example.com'); // Script removed
      expect(validationResult.data?.bio).not.toContain('<img'); // HTML removed
    });

    it('should prevent SQL injection in search queries', async () => {
      const maliciousQuery = "'; DROP TABLE entities; --";

      const validationResult =
        await validationService.validateSearchQuery(maliciousQuery);

      expect(validationResult.success).toBe(true);
      expect(validationResult.data).not.toContain("';");
      expect(validationResult.data).not.toContain('DROP TABLE');
    });
  });

  describe('Entity Relationship Management', () => {
    it('should create and validate relationships properly', async () => {
      const contactId = 'contact-123';
      const emailId = 'email-456';

      const validationResult = await validationService.validateRelation(
        contactId,
        emailId,
        'has_email',
        { is_primary: true }
      );

      expect(validationResult.success).toBe(true);
      expect(validationResult.data?.from).toBe(contactId);
      expect(validationResult.data?.to).toBe(emailId);
      expect(validationResult.data?.type).toBe('has_email');
      expect(validationResult.data?.properties?.is_primary).toBe(true);
    });

    it('should prevent invalid self-relations', async () => {
      const entityId = 'entity-123';

      const validationResult = await validationService.validateRelation(
        entityId,
        entityId,
        'works_at', // Not allowed as self-relation
        {}
      );

      expect(validationResult.success).toBe(false);
      expect(validationResult.error).toContain(
        'Self-relations are not allowed'
      );
    });

    it('should allow valid self-relations', async () => {
      const entityId = 'entity-123';

      const validationResult = await validationService.validateRelation(
        entityId,
        entityId,
        'related_to', // Allowed as self-relation
        {}
      );

      expect(validationResult.success).toBe(true);
    });
  });

  describe('Entity Merging with Transactions', () => {
    it('should merge duplicate entities atomically', async () => {
      const primaryId = 'primary-123';
      const duplicateIds = ['dup-1', 'dup-2'];

      // Mock entity retrieval
      mockDb.db
        .prepare()
        .get.mockReturnValueOnce({
          id: primaryId,
          properties: JSON.stringify({
            name: 'John Doe',
            email: 'john@example.com',
          }),
        })
        .mockReturnValueOnce({
          id: 'dup-1',
          properties: JSON.stringify({
            phone: '+1-555-1234',
            company: 'TechCorp',
          }),
        })
        .mockReturnValueOnce({
          id: 'dup-2',
          properties: JSON.stringify({ title: 'Engineer' }),
        });

      const result = await transactionService.mergeEntities(
        primaryId,
        duplicateIds,
        entityService,
        relationshipService,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('mergedEntity');
      expect(result.data).toHaveProperty('transferredRelations');

      // Verify transaction was used for atomicity
      expect(mockDb.db.transaction).toHaveBeenCalled();
    });
  });

  describe('Validation Edge Cases', () => {
    it('should validate pagination parameters', () => {
      // Valid pagination
      const validResult = validationService.validatePagination(50, 0);
      expect(validResult.success).toBe(true);
      expect(validResult.data?.limit).toBe(50);
      expect(validResult.data?.offset).toBe(0);

      // Invalid pagination - too high limit
      const invalidResult = validationService.validatePagination(2000, 0);
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('Limit must be between');

      // Invalid pagination - negative offset
      const negativeResult = validationService.validatePagination(50, -10);
      expect(negativeResult.success).toBe(false);
      expect(negativeResult.error).toContain('Offset must be non-negative');
    });

    it('should validate entity schemas correctly', async () => {
      // Valid contact
      const validContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      };

      const validResult = await validationService.validateEntity(
        'Contact',
        validContact
      );
      expect(validResult.success).toBe(true);

      // Invalid contact - bad email
      const invalidContact = {
        first_name: 'John',
        last_name: 'Doe',
        email: 'not-an-email',
      };

      const invalidResult = await validationService.validateEntity(
        'Contact',
        invalidContact
      );
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('email');
    });

    it('should handle UUID validation', async () => {
      const validUuid = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
      const invalidUuid = 'not-a-uuid';

      const validResult = await validationService.validateRelation(
        validUuid,
        validUuid,
        'related_to'
      );
      expect(validResult.success).toBe(true);

      const invalidResult = await validationService.validateRelation(
        invalidUuid,
        validUuid,
        'related_to'
      );
      expect(invalidResult.success).toBe(false);
      expect(invalidResult.error).toContain('UUID');
    });
  });

  describe('Bulk Operations with Transaction Safety', () => {
    it('should handle bulk imports with transaction rollback on errors', async () => {
      const entities = [
        {
          type: 'Contact',
          data: { first_name: 'John', email: 'john@example.com' },
        },
        {
          type: 'Contact',
          data: { first_name: 'Jane', email: 'invalid-email' },
        },
        {
          type: 'Contact',
          data: { first_name: 'Bob', email: 'bob@example.com' },
        },
      ];

      // Mock partial success scenario
      let callCount = 0;
      entityService.createEntity = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 2) {
          return { success: false, error: 'Invalid email' };
        }
        return { success: true, data: { id: `entity-${callCount}` } };
      });

      const result = await transactionService.bulkImportEntities(
        entities,
        entityService,
        'user-123'
      );

      expect(result.success).toBe(true);
      expect(result.data?.created.length).toBe(2); // 2 successful
      expect(result.data?.errors.length).toBe(1); // 1 failed
      expect(result.data?.skipped).toBe(1);
    });
  });

  describe('Security and Performance', () => {
    it('should sanitize all text inputs', async () => {
      const maliciousInputs = {
        first_name: '<script>alert("xss")</script>',
        last_name: 'Name"; DROP TABLE users; --',
        company: 'Company<img src=x onerror=alert(1)>',
        bio: 'Bio with javascript:alert(1) and <iframe>',
      };

      const result = await validationService.validateEntity(
        'Contact',
        maliciousInputs
      );

      expect(result.success).toBe(true);
      expect(result.data?.first_name).toBe(''); // All malicious content removed
      expect(result.data?.company).toBe('Company');
      expect(result.data?.bio).not.toContain('<iframe>');
      expect(result.data?.bio).not.toContain('javascript:');
    });

    it('should limit query lengths to prevent DoS', async () => {
      const longQuery = 'a'.repeat(2000); // Over 1000 char limit

      const result = await validationService.validateSearchQuery(longQuery);

      expect(result.success).toBe(false);
      expect(result.error).toContain('too long');
    });

    it('should validate entity type boundaries', async () => {
      // Test with unknown entity type
      const unknownType = 'UnknownEntity' as any;

      try {
        await validationService.validateEntity(unknownType, {});
        expect.fail('Should have thrown for unknown entity type');
      } catch (error) {
        expect((error as Error).message).toContain(
          'No validation schema found'
        );
      }
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });
});

// Mock vi functions
const vi = {
  fn: () => ({
    mockReturnValue: function (value: any) {
      return this;
    },
    mockReturnValueOnce: function (value: any) {
      return this;
    },
    mockResolvedValue: function (value: any) {
      return this;
    },
    mockImplementation: function (fn: any) {
      return this;
    },
    toHaveBeenCalled: function () {
      return true;
    },
    toHaveBeenCalledWith: function () {
      return true;
    },
  }),
  clearAllMocks: () => {},
};
