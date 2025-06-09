import { jest } from '@jest/globals';

// CRITICAL: Integration tests must use REAL better-sqlite3, not the Jest mock
jest.unmock('better-sqlite3');

import TestDatabaseService from '../utils/TestDatabaseService';
import OrganizationService from '../../src/services/OrganizationService';
import { createMockContact } from '@tests/utils/factories';

// Mock organization factory
const createMockOrganization = (overrides = {}) => ({
  id: `org-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  name: 'Test Organization',
  domain: 'test.com',
  industry: 'Technology',
  size: 'Medium',
  description: 'A test organization',
  website: 'https://test.com',
  linkedInUrl: 'https://linkedin.com/company/test',
  address: '123 Test St',
  city: 'Test City',
  state: 'Test State',
  country: 'Test Country',
  zipCode: '12345',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

describe('OrganizationService Integration Tests', () => {
  let dbService: TestDatabaseService;
  let organizationService: OrganizationService;

  beforeEach(async () => {
    // Use in-memory database for each test (no filesystem operations needed)
    dbService = new TestDatabaseService(':memory:');
    await dbService.initialize();
    
    // Create real OrganizationService with real database
    organizationService = new OrganizationService(dbService);
    await organizationService.initialize();
    
    // Setup database schema
    await setupOrganizationSchema();
  });

  afterEach(async () => {
    // Clean up
    if (dbService && dbService.isConnected()) {
      await dbService.shutdown();
    }
  });

  async function setupOrganizationSchema() {
    // Use TestDatabaseService built-in schema creation
    await dbService.createOrganizationsSchema();
    await dbService.createContactsSchema(); // For relationship testing
  }

  describe('Organization CRUD Operations', () => {
    test('should create a new organization successfully', async () => {
      const orgData = createMockOrganization({
        name: 'Tech Innovators Inc',
        domain: 'techinnovators.com',
        industry: 'Software Development',
        size: 'Large',
      });

      const result = await organizationService.create(orgData);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data.id).toBeDefined();
      expect(result.data.name).toBe('Tech Innovators Inc');
      expect(result.data.domain).toBe('techinnovators.com');

      // Verify in database
      const savedOrg = await dbService.dbGet(
        'SELECT * FROM organizations WHERE id = ?',
        [result.data.id]
      );

      expect(savedOrg).toBeDefined();
      expect(savedOrg.name).toBe('Tech Innovators Inc');
      expect(savedOrg.domain).toBe('techinnovators.com');
    });

    test('should retrieve organization by ID', async () => {
      // Create organization first
      const orgData = createMockOrganization({
        name: 'Retrieve Test Corp',
        domain: 'retrieve.com',
      });

      const createResult = await organizationService.create(orgData);
      expect(createResult.success).toBe(true);

      // Retrieve it
      const retrieved = await organizationService.getById(createResult.data.id);

      expect(retrieved).toBeDefined();
      expect(retrieved.id).toBe(createResult.data.id);
      expect(retrieved.name).toBe('Retrieve Test Corp');
      expect(retrieved.domain).toBe('retrieve.com');
    });

    test('should return null for non-existent organization', async () => {
      const org = await organizationService.getById('non-existent-id');
      expect(org).toBeNull();
    });

    test('should update existing organization', async () => {
      // Create initial organization
      const initialData = createMockOrganization({
        name: 'Original Name Corp',
        domain: 'original.com',
        industry: 'Finance',
      });

      const createResult = await organizationService.create(initialData);
      expect(createResult.success).toBe(true);

      // Update the organization
      const updates = {
        name: 'Updated Name Corp',
        domain: 'updated.com',
        industry: 'Financial Technology',
        size: 'Large',
      };

      const updateResult = await organizationService.update(createResult.data.id, updates);

      expect(updateResult.success).toBe(true);
      expect(updateResult.data.name).toBe('Updated Name Corp');
      expect(updateResult.data.domain).toBe('updated.com');
      expect(updateResult.data.industry).toBe('Financial Technology');

      // Verify in database
      const dbOrg = await dbService.dbGet(
        'SELECT * FROM organizations WHERE id = ?',
        [createResult.data.id]
      );

      expect(dbOrg.name).toBe('Updated Name Corp');
      expect(dbOrg.domain).toBe('updated.com');
    });

    test('should fail to update non-existent organization', async () => {
      const result = await organizationService.update('non-existent-id', {
        name: 'Updated Name',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Organization not found');
    });

    test('should delete organization successfully', async () => {
      // Create organization to delete
      const orgData = createMockOrganization({
        name: 'Delete Me Corp',
        domain: 'deleteme.com',
      });

      const createResult = await organizationService.create(orgData);
      expect(createResult.success).toBe(true);

      // Delete the organization
      const deleteResult = await organizationService.delete(createResult.data.id);

      expect(deleteResult.success).toBe(true);

      // Verify it's gone
      const deletedOrg = await organizationService.getById(createResult.data.id);
      expect(deletedOrg).toBeNull();

      // Verify in database
      const dbOrg = await dbService.dbGet(
        'SELECT * FROM organizations WHERE id = ?',
        [createResult.data.id]
      );
      expect(dbOrg).toBeNull();
    });

    test('should fail to delete non-existent organization', async () => {
      const result = await organizationService.delete('non-existent-id');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Organization not found');
    });
  });

  describe('Search and Query Operations', () => {
    beforeEach(async () => {
      // Create test organizations for search
      const testOrgs = [
        createMockOrganization({
          name: 'Alpha Tech Solutions',
          domain: 'alphatech.com',
          industry: 'Software Development',
          size: 'Large',
        }),
        createMockOrganization({
          name: 'Beta Design Studio',
          domain: 'betadesign.com',
          industry: 'Design',
          size: 'Small',
        }),
        createMockOrganization({
          name: 'Gamma Financial Services',
          domain: 'gammafinance.com',
          industry: 'Finance',
          size: 'Medium',
        }),
        createMockOrganization({
          name: 'Delta Tech Innovations',
          domain: 'deltatech.com',
          industry: 'Software Development',
          size: 'Medium',
        }),
      ];

      for (const org of testOrgs) {
        const result = await organizationService.create(org);
        expect(result.success).toBe(true);
      }
    });

    test('should search organizations by name', async () => {
      const results = await organizationService.search('Tech');

      expect(results).toHaveLength(2);
      expect(results.every(org => org.name.includes('Tech'))).toBe(true);
    });

    test('should search organizations by domain', async () => {
      const results = await organizationService.search('alphatech.com');

      expect(results).toHaveLength(1);
      expect(results[0].domain).toBe('alphatech.com');
    });

    test('should search organizations by industry', async () => {
      const results = await organizationService.search('Software Development');

      expect(results).toHaveLength(2);
      expect(results.every(org => org.industry === 'Software Development')).toBe(true);
    });

    test('should return empty array for no matches', async () => {
      const results = await organizationService.search('NonexistentTerm');

      expect(results).toEqual([]);
    });

    test('should handle case-insensitive search', async () => {
      const results = await organizationService.search('TECH');

      expect(results).toHaveLength(2);
    });

    test('should get all organizations', async () => {
      const allOrgs = await organizationService.getAll();

      expect(allOrgs).toHaveLength(4);
      expect(allOrgs.find(o => o.name === 'Alpha Tech Solutions')).toBeDefined();
      expect(allOrgs.find(o => o.name === 'Beta Design Studio')).toBeDefined();
      expect(allOrgs.find(o => o.name === 'Gamma Financial Services')).toBeDefined();
      expect(allOrgs.find(o => o.name === 'Delta Tech Innovations')).toBeDefined();
    });

    test('should filter organizations by industry', async () => {
      const results = await organizationService.getByIndustry('Software Development');

      expect(results).toHaveLength(2);
      expect(results.every(org => org.industry === 'Software Development')).toBe(true);
    });

    test('should filter organizations by size', async () => {
      const results = await organizationService.getBySize('Medium');

      expect(results).toHaveLength(2);
      expect(results.every(org => org.size === 'Medium')).toBe(true);
    });
  });

  describe('Organization-Contact Relationships', () => {
    let testOrgId: string;

    beforeEach(async () => {
      // Create a test organization
      const orgData = createMockOrganization({
        name: 'Relationship Test Corp',
        domain: 'relationshiptest.com',
      });

      const createResult = await organizationService.create(orgData);
      expect(createResult.success).toBe(true);
      testOrgId = createResult.data.id;
    });

    test('should get contacts for an organization', async () => {
      // Create contacts associated with the organization
      const contacts = [
        createMockContact({
          firstName: 'John',
          lastName: 'Employee1',
          email: 'john@relationshiptest.com',
          organizationId: testOrgId,
        }),
        createMockContact({
          firstName: 'Jane',
          lastName: 'Employee2',
          email: 'jane@relationshiptest.com',
          organizationId: testOrgId,
        }),
        createMockContact({
          firstName: 'Bob',
          lastName: 'Other',
          email: 'bob@other.com',
          organizationId: 'different-org-id',
        }),
      ];

      // Insert contacts directly into database for this test
      for (const contact of contacts) {
        await dbService.dbRun(
          `INSERT INTO contacts (id, first_name, last_name, email, organization_id) 
           VALUES (?, ?, ?, ?, ?)`,
          [contact.id, contact.firstName, contact.lastName, contact.email, contact.organizationId]
        );
      }

      // Get contacts for our test organization
      const orgContacts = await organizationService.getContacts(testOrgId);

      expect(orgContacts).toHaveLength(2);
      expect(orgContacts.every(c => c.organization_id === testOrgId)).toBe(true);
      expect(orgContacts.find(c => c.first_name === 'John')).toBeDefined();
      expect(orgContacts.find(c => c.first_name === 'Jane')).toBeDefined();
    });

    test('should return empty array for organization with no contacts', async () => {
      const contacts = await organizationService.getContacts(testOrgId);
      expect(contacts).toEqual([]);
    });

    test('should get contact count for organization', async () => {
      // Insert test contacts
      const contactIds = ['contact1', 'contact2', 'contact3'];
      
      for (const contactId of contactIds) {
        await dbService.dbRun(
          `INSERT INTO contacts (id, first_name, last_name, email, organization_id) 
           VALUES (?, ?, ?, ?, ?)`,
          [contactId, 'Test', 'Contact', `${contactId}@test.com`, testOrgId]
        );
      }

      const count = await organizationService.getContactCount(testOrgId);
      expect(count).toBe(3);
    });

    test('should handle cascade deletion of contacts when organization is deleted', async () => {
      // Insert test contacts
      const contactIds = ['contact1', 'contact2'];
      
      for (const contactId of contactIds) {
        await dbService.dbRun(
          `INSERT INTO contacts (id, first_name, last_name, email, organization_id) 
           VALUES (?, ?, ?, ?, ?)`,
          [contactId, 'Test', 'Contact', `${contactId}@test.com`, testOrgId]
        );
      }

      // Verify contacts exist
      const initialContacts = await organizationService.getContacts(testOrgId);
      expect(initialContacts).toHaveLength(2);

      // Delete the organization
      const deleteResult = await organizationService.delete(testOrgId);
      expect(deleteResult.success).toBe(true);

      // Verify contacts still exist but organization_id is updated or handled
      // (depending on your business logic - you might want to set it to null,
      // cascade delete, or handle differently)
      const remainingContacts = await dbService.dbAll(
        'SELECT * FROM contacts WHERE organization_id = ?',
        [testOrgId]
      );

      // This test depends on your deletion strategy
      expect(remainingContacts).toHaveLength(0); // Assuming cascade delete
    });
  });

  describe('Data Validation', () => {
    test('should validate required organization name', async () => {
      const invalidData = createMockOrganization({
        name: '', // Empty name
        domain: 'test.com',
      });

      const result = await organizationService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('name');
    });

    test('should validate domain format', async () => {
      const invalidData = createMockOrganization({
        name: 'Test Corp',
        domain: 'not-a-valid-domain',
      });

      const result = await organizationService.create(invalidData);

      // Depending on your validation logic
      expect(result.success).toBe(false);
      expect(result.error).toContain('domain');
    });

    test('should handle duplicate domain constraint', async () => {
      const domain = 'unique-domain.com';
      
      // Create first organization
      const firstOrg = createMockOrganization({ 
        name: 'First Corp',
        domain 
      });
      const result1 = await organizationService.create(firstOrg);
      expect(result1.success).toBe(true);

      // Try to create second organization with same domain
      const secondOrg = createMockOrganization({ 
        name: 'Second Corp',
        domain 
      });
      
      const result2 = await organizationService.create(secondOrg);

      expect(result2.success).toBe(false);
      expect(result2.error).toContain('domain');
    });

    test('should validate website URL format', async () => {
      const invalidData = createMockOrganization({
        name: 'Test Corp',
        website: 'not-a-url',
      });

      const result = await organizationService.create(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('website');
    });
  });

  describe('Analytics and Statistics', () => {
    beforeEach(async () => {
      // Create organizations with different characteristics for analytics
      const analyticsOrgs = [
        createMockOrganization({
          name: 'Small Tech 1',
          industry: 'Technology',
          size: 'Small',
        }),
        createMockOrganization({
          name: 'Small Tech 2',
          industry: 'Technology',
          size: 'Small',
        }),
        createMockOrganization({
          name: 'Medium Finance',
          industry: 'Finance',
          size: 'Medium',
        }),
        createMockOrganization({
          name: 'Large Healthcare',
          industry: 'Healthcare',
          size: 'Large',
        }),
      ];

      for (const org of analyticsOrgs) {
        const result = await organizationService.create(org);
        expect(result.success).toBe(true);
      }
    });

    test('should get organization count by industry', async () => {
      const industryStats = await organizationService.getIndustryStatistics();

      expect(industryStats).toBeDefined();
      expect(industryStats['Technology']).toBe(2);
      expect(industryStats['Finance']).toBe(1);
      expect(industryStats['Healthcare']).toBe(1);
    });

    test('should get organization count by size', async () => {
      const sizeStats = await organizationService.getSizeStatistics();

      expect(sizeStats).toBeDefined();
      expect(sizeStats['Small']).toBe(2);
      expect(sizeStats['Medium']).toBe(1);
      expect(sizeStats['Large']).toBe(1);
    });

    test('should get total organization count', async () => {
      const totalCount = await organizationService.getTotalCount();
      expect(totalCount).toBe(4);
    });

    test('should get organizations created in date range', async () => {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);

      const recentOrgs = await organizationService.getCreatedInDateRange(
        yesterday.toISOString(),
        tomorrow.toISOString()
      );

      expect(recentOrgs).toHaveLength(4); // All organizations created today
    });
  });

  describe('Performance with Real Database', () => {
    test('should handle large number of organizations efficiently', async () => {
      const startTime = Date.now();
      
      // Create 50 organizations
      const createPromises = [];
      for (let i = 0; i < 50; i++) {
        const org = createMockOrganization({
          name: `Performance Test Corp ${i}`,
          domain: `performance${i}.com`,
          industry: i % 2 === 0 ? 'Technology' : 'Finance',
        });
        createPromises.push(organizationService.create(org));
      }

      const results = await Promise.all(createPromises);
      const createTime = Date.now() - startTime;

      expect(results).toHaveLength(50);
      expect(results.every(r => r.success)).toBe(true);

      // Test search performance
      const searchStart = Date.now();
      const searchResults = await organizationService.search('Performance');
      const searchTime = Date.now() - searchStart;

      expect(searchResults).toHaveLength(50);
      
      // Performance assertions
      expect(createTime).toBeLessThan(15000); // 15 seconds for 50 creates
      expect(searchTime).toBeLessThan(1000); // 1 second for search
    });

    test('should handle concurrent operations safely', async () => {
      // Create multiple organizations concurrently
      const concurrentCreates = Array.from({ length: 10 }, (_, i) => 
        organizationService.create(createMockOrganization({
          name: `Concurrent Corp ${i}`,
          domain: `concurrent${i}.com`,
        }))
      );

      const results = await Promise.all(concurrentCreates);

      expect(results).toHaveLength(10);
      expect(results.every(r => r.success)).toBe(true);

      // Verify all organizations exist
      const allOrgs = await organizationService.getAll();
      expect(allOrgs).toHaveLength(10);
    });
  });

  describe('Transaction Safety', () => {
    test('should handle create operation in transaction', async () => {
      await dbService.beginTransaction();

      try {
        const orgData = createMockOrganization({
          name: 'Transaction Test Corp',
          domain: 'transaction.com',
        });

        const result = await organizationService.create(orgData);
        expect(result.success).toBe(true);

        await dbService.commitTransaction();

        // Verify organization exists after commit
        const org = await organizationService.getById(result.data.id);
        expect(org).toBeDefined();
      } catch (error) {
        await dbService.rollbackTransaction();
        throw error;
      }
    });

    test('should handle rollback on transaction failure', async () => {
      await dbService.beginTransaction();

      try {
        // Create a valid organization
        const orgData = createMockOrganization({
          name: 'Valid Corp',
          domain: 'valid.com',
        });

        const result = await organizationService.create(orgData);
        expect(result.success).toBe(true);

        // Force an error by violating constraints
        await dbService.dbRun(
          'INSERT INTO organizations (id, name, domain) VALUES (?, ?, ?)',
          [result.data.id, 'Duplicate', 'different.com'] // Same ID should cause error
        );

        await dbService.commitTransaction();
      } catch (error) {
        await dbService.rollbackTransaction();

        // Verify the organization was not saved due to rollback
        const allOrgs = await organizationService.getAll();
        expect(allOrgs).toHaveLength(0);
      }
    });
  });
});
