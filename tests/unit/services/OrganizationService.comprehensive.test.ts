import { v4 as uuidv4 } from 'uuid';
import { Organization } from '../../../src/types/database';
import { ServiceResult } from '../../../src/types/services';

// Mock uuid
jest.mock('uuid', () => ({
  v4: jest.fn(() => 'test-uuid-123'),
}));

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Create mock DatabaseService
const mockDatabaseService = {
  dbAll: jest.fn(),
  dbGet: jest.fn(),
  dbRun: jest.fn(),
  dbExec: jest.fn(),
  isConnected: jest.fn(() => true),
  beginTransaction: jest.fn(),
  commitTransaction: jest.fn(),
  rollbackTransaction: jest.fn(),
};

// Import service after mocks
import OrganizationService from '../../../src/services/OrganizationService';

describe('OrganizationService - Comprehensive Test Suite', () => {
  let organizationService: OrganizationService;
  const mockOrganization: Organization = {
    id: 'test-org-id',
    name: 'Test Organization',
    domain: 'test.com',
    description: 'A test organization',
    industry: 'Technology',
    size: '50-100',
    location: 'San Francisco',
    logo: 'https://test.com/logo.png',
    website: 'https://test.com',
    linkedin: 'https://linkedin.com/company/test',
    twitter: 'https://twitter.com/test',
    facebook: 'https://facebook.com/test',
    user_id: 'test-user-id',
    created_at: '2023-01-01T00:00:00.000Z',
    updated_at: '2023-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Create fresh service instance
    organizationService = new OrganizationService(mockDatabaseService as any);
  });

  describe('Initialization', () => {
    it('should initialize successfully and create tables', async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      
      await organizationService.initialize();
      
      expect(mockDatabaseService.dbExec).toHaveBeenCalledTimes(2);
      expect(mockDatabaseService.dbExec).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS organizations')
      );
      expect(mockDatabaseService.dbExec).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS user_organizations')
      );
    });

    it('should not initialize twice', async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      
      await organizationService.initialize();
      await organizationService.initialize(); // Second call
      
      expect(mockDatabaseService.dbExec).toHaveBeenCalledTimes(2); // Still only 2 calls
    });

    it('should handle initialization errors', async () => {
      const error = new Error('Database error');
      mockDatabaseService.dbExec.mockRejectedValue(error);
      
      await expect(organizationService.initialize()).rejects.toThrow('Database error');
    });

    it('should shutdown gracefully', async () => {
      await organizationService.shutdown();
      // No assertions needed - just ensuring it doesn't throw
    });
  });

  describe('CRUD Operations', () => {
    beforeEach(async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      await organizationService.initialize();
      jest.clearAllMocks();
    });

    describe('getAll', () => {
      it('should return all organizations ordered by name', async () => {
        const expectedOrgs = [mockOrganization];
        mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
        
        const result = await organizationService.getAll();
        
        expect(result).toEqual(expectedOrgs);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          'SELECT * FROM organizations ORDER BY name'
        );
      });

      it('should handle database errors', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(organizationService.getAll()).rejects.toThrow('Database error');
      });
    });

    describe('getById', () => {
      it('should return organization when found', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        
        const result = await organizationService.getById('test-org-id');
        
        expect(result).toEqual(mockOrganization);
        expect(mockDatabaseService.dbGet).toHaveBeenCalledWith(
          'SELECT * FROM organizations WHERE id = ?',
          ['test-org-id']
        );
      });

      it('should return null when organization not found', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        
        const result = await organizationService.getById('non-existent');
        
        expect(result).toBeNull();
      });

      it('should handle database errors', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbGet.mockRejectedValue(error);
        
        await expect(organizationService.getById('test-id')).rejects.toThrow('Database error');
      });
    });

    describe('getByUser', () => {
      it('should return organizations for a user', async () => {
        const expectedOrgs = [mockOrganization];
        mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
        
        const result = await organizationService.getByUser('user-123');
        
        expect(result).toEqual(expectedOrgs);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('JOIN user_organizations uo ON'),
          ['user-123']
        );
      });

      it('should handle database errors', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(organizationService.getByUser('user-123')).rejects.toThrow('Database error');
      });
    });

    describe('create', () => {
      const validOrgData = {
        name: 'New Organization',
        domain: 'neworg.com',
        description: 'A new organization',
        industry: 'Technology',
        user_id: 'test-user'
      };

      it('should create organization successfully', async () => {
        // Mock domain check (no existing org)
        mockDatabaseService.dbGet.mockResolvedValue(null);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
        
        const result = await organizationService.create(validOrgData);
        
        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('New Organization');
        expect(result.data?.id).toBe('test-uuid-123');
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          expect.stringContaining('INSERT INTO organizations'),
          expect.any(Array)
        );
      });

      it('should validate required name field', async () => {
        const invalidData = { ...validOrgData, name: '' };
        
        const result = await organizationService.create(invalidData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Organization name is required');
      });

      it('should validate domain format', async () => {
        const invalidData = { ...validOrgData, domain: 'invalid-domain' };
        
        const result = await organizationService.create(invalidData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid domain format');
      });

      it('should validate website URL format', async () => {
        const invalidData = { ...validOrgData, website: 'invalid-url' };
        
        const result = await organizationService.create(invalidData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Invalid website URL format (must start with http:// or https://)');
      });

      it('should prevent duplicate domains', async () => {
        // Mock existing organization with same domain
        mockDatabaseService.dbGet.mockResolvedValue({ id: 'existing-org' });
        
        const result = await organizationService.create(validOrgData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('An organization with this domain already exists');
      });

      it('should handle database errors', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        const error = new Error('Database insert error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await organizationService.create(validOrgData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Database insert error');
      });

      it('should create organization with minimal data', async () => {
        const minimalData = { name: 'Minimal Org' };
        mockDatabaseService.dbGet.mockResolvedValue(null);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
        
        const result = await organizationService.create(minimalData);
        
        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('Minimal Org');
        expect(result.data?.user_id).toBe('default-user');
      });
    });

    describe('update', () => {
      const updateData = {
        name: 'Updated Organization',
        description: 'Updated description'
      };

      it('should update organization successfully', async () => {
        // Mock existing organization
        mockDatabaseService.dbGet
          .mockResolvedValueOnce(mockOrganization) // getById check
          .mockResolvedValueOnce({ ...mockOrganization, ...updateData }); // Updated org
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await organizationService.update('test-org-id', updateData);
        
        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('Updated Organization');
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          expect.stringMatching(/UPDATE organizations SET.*WHERE id = \?/),
          expect.any(Array)
        );
      });

      it('should return error when organization not found', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        
        const result = await organizationService.update('non-existent', updateData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Organization not found');
      });

      it('should validate update data', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        const invalidUpdate = { name: '' }; // Invalid name
        
        const result = await organizationService.update('test-org-id', invalidUpdate);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Organization name is required');
      });

      it('should handle database errors', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        const error = new Error('Database update error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await organizationService.update('test-org-id', updateData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Database update error');
      });

      it('should update with empty object gracefully', async () => {
        mockDatabaseService.dbGet
          .mockResolvedValueOnce(mockOrganization)
          .mockResolvedValueOnce(mockOrganization);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await organizationService.update('test-org-id', {});
        
        expect(result.success).toBe(true);
      });
    });

    describe('delete', () => {
      it('should delete organization successfully', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await organizationService.delete('test-org-id');
        
        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
        expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
          'DELETE FROM organizations WHERE id = ?',
          ['test-org-id']
        );
      });

      it('should return error when organization not found', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(null);
        
        const result = await organizationService.delete('non-existent');
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Organization not found');
      });

      it('should handle database errors', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        const error = new Error('Database delete error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await organizationService.delete('test-org-id');
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Database delete error');
      });

      it('should return false when no changes made', async () => {
        mockDatabaseService.dbGet.mockResolvedValue(mockOrganization);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 0 });
        
        const result = await organizationService.delete('test-org-id');
        
        expect(result.success).toBe(true);
        expect(result.data).toBe(false);
      });
    });
  });

  describe('Search and Filter Operations', () => {
    beforeEach(async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      await organizationService.initialize();
      jest.clearAllMocks();
    });

    describe('search', () => {
      it('should search organizations by query', async () => {
        const expectedOrgs = [mockOrganization];
        mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
        
        const result = await organizationService.search('test');
        
        expect(result).toEqual(expectedOrgs);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('WHERE name LIKE ? OR description LIKE ?'),
          ['%test%', '%test%', '%test%', '%test%']
        );
      });

      it('should handle database errors', async () => {
        const error = new Error('Database search error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(organizationService.search('test')).rejects.toThrow('Database search error');
      });
    });

    describe('getByIndustry', () => {
      it('should return organizations by industry', async () => {
        const expectedOrgs = [mockOrganization];
        mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
        
        const result = await organizationService.getByIndustry('Technology');
        
        expect(result).toEqual(expectedOrgs);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          'SELECT * FROM organizations WHERE industry = ? ORDER BY name',
          ['Technology']
        );
      });

      it('should handle database errors', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(organizationService.getByIndustry('Technology')).rejects.toThrow('Database error');
      });
    });

    describe('getBySize', () => {
      it('should return organizations by size', async () => {
        const expectedOrgs = [mockOrganization];
        mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
        
        const result = await organizationService.getBySize('50-100');
        
        expect(result).toEqual(expectedOrgs);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          'SELECT * FROM organizations WHERE size = ? ORDER BY name',
          ['50-100']
        );
      });

      it('should handle database errors', async () => {
        const error = new Error('Database error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        await expect(organizationService.getBySize('50-100')).rejects.toThrow('Database error');
      });
    });

    describe('getContacts', () => {
      it('should return contacts for organization', async () => {
        const expectedContacts = [
          { id: 'contact-1', first_name: 'John', last_name: 'Doe' },
          { id: 'contact-2', first_name: 'Jane', last_name: 'Smith' }
        ];
        mockDatabaseService.dbAll.mockResolvedValue(expectedContacts);
        
        const result = await organizationService.getContacts('test-org-id');
        
        expect(result).toEqual(expectedContacts);
        expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
          expect.stringContaining('SELECT c.* FROM contacts c'),
          ['test-org-id', 'test-org-id']
        );
      });

      it('should return empty array when contacts table does not exist', async () => {
        const error = new Error('no such table: contacts');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        const result = await organizationService.getContacts('test-org-id');
        
        expect(result).toEqual([]);
      });

      it('should handle other database errors by returning empty array', async () => {
        const error = new Error('Other database error');
        mockDatabaseService.dbAll.mockRejectedValue(error);
        
        const result = await organizationService.getContacts('test-org-id');
        
        expect(result).toEqual([]);
      });
    });
  });

  describe('Validation', () => {
    it('should validate organization name requirement', () => {
      const service = new OrganizationService(mockDatabaseService as any);
      const result = (service as any).validateOrganizationData({ name: '' });
      
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Organization name is required');
    });

    it('should validate domain format', () => {
      const service = new OrganizationService(mockDatabaseService as any);
      const result = (service as any).validateOrganizationData({ 
        name: 'Test', 
        domain: 'invalid domain with spaces' 
      });
      
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid domain format');
    });

    it('should validate website URL format', () => {
      const service = new OrganizationService(mockDatabaseService as any);
      const result = (service as any).validateOrganizationData({ 
        name: 'Test', 
        website: 'not-a-url' 
      });
      
      expect(result.isValid).toBe(false);
      expect(result.error).toBe('Invalid website URL format (must start with http:// or https://)');
    });

    it('should accept valid data', () => {
      const service = new OrganizationService(mockDatabaseService as any);
      const result = (service as any).validateOrganizationData({ 
        name: 'Test Organization',
        domain: 'test.com',
        website: 'https://test.com'
      });
      
      expect(result.isValid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should accept empty optional fields', () => {
      const service = new OrganizationService(mockDatabaseService as any);
      const result = (service as any).validateOrganizationData({ 
        name: 'Test Organization'
      });
      
      expect(result.isValid).toBe(true);
    });
  });

  describe('DatabaseTransactionMixin Integration', () => {
    beforeEach(async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      await organizationService.initialize();
      jest.clearAllMocks();
    });

    it('should inherit transaction methods from mixin', () => {
      expect(typeof (organizationService as any).withTransaction).toBe('function');
      expect(typeof (organizationService as any).createWithTransaction).toBe('function');
      expect(typeof (organizationService as any).updateWithTransaction).toBe('function');
      expect(typeof (organizationService as any).deleteWithTransaction).toBe('function');
    });

    it('should have access to database through mixin', () => {
      expect((organizationService as any).db).toBe(mockDatabaseService);
    });
  });

  describe('Edge Cases and Error Handling', () => {
    beforeEach(async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      await organizationService.initialize();
      jest.clearAllMocks();
    });

    it('should handle null/undefined inputs gracefully', async () => {
      mockDatabaseService.dbGet.mockResolvedValue(null);
      
      const result = await organizationService.create(null as any);
      
      expect(result.success).toBe(false);
      expect(result.error).toBe('Organization name is required');
    });

    it('should handle very long organization names', async () => {
      const longName = 'A'.repeat(1000);
      mockDatabaseService.dbGet.mockResolvedValue(null);
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
      
      const result = await organizationService.create({ name: longName });
      
      expect(result.success).toBe(true);
      expect(result.data?.name).toBe(longName);
    });

    it('should handle special characters in search queries', async () => {
      const expectedOrgs = [mockOrganization];
      mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
      
      const result = await organizationService.search("test'org%_");
      
      expect(result).toEqual(expectedOrgs);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith(
        expect.any(String),
        ["%test'org%_%", "%test'org%_%", "%test'org%_%", "%test'org%_%"]
      );
    });

    it('should handle empty search queries', async () => {
      const expectedOrgs = [mockOrganization];
      mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
      
      const result = await organizationService.search('');
      
      expect(result).toEqual(expectedOrgs);
    });
  });
});