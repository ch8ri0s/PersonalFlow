import { v4 as uuidv4 } from 'uuid';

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
};

// Import service after mocks
import OrganizationService from '../../../src/services/OrganizationService';
import { Organization } from '../../../src/types/database';

describe('OrganizationService', () => {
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
    it('should initialize successfully', async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      
      await organizationService.initialize();
      
      expect(mockDatabaseService.dbExec).toHaveBeenCalledTimes(2);
    });
  });

  describe('CRUD Operations', () => {
    beforeEach(async () => {
      mockDatabaseService.dbExec.mockResolvedValue(undefined);
      await organizationService.initialize();
      jest.clearAllMocks();
    });

    it('should return all organizations', async () => {
      const expectedOrgs = [mockOrganization];
      mockDatabaseService.dbAll.mockResolvedValue(expectedOrgs);
      
      const result = await organizationService.getAll();
      
      expect(result).toEqual(expectedOrgs);
    });

    it('should create organization successfully', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1, lastID: 1 });
      
      const orgData = { name: 'New Organization' };
      const result = await organizationService.create(orgData);
      
      expect(result.success).toBe(true);
      expect(result.data?.name).toBe('New Organization');
    });
  });
}); 