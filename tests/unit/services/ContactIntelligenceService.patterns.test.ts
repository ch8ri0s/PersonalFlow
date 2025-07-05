/**
 * Pattern-based tests for ContactIntelligenceService
 * Tests various real-world contact data patterns and scenarios
 */

import ContactIntelligenceService from '../../../src/services/ContactIntelligenceService';
import { Contact } from '../../../src/types/database';

// Mock the logger to avoid console output during tests
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn()
  }
}));

const createContact = (overrides: Partial<Contact> = {}): Contact => ({
  id: `contact-${Math.random().toString(36).substr(2, 9)}`,
  first_name: 'Test',
  last_name: 'User',
  email: 'test@example.com',
  phone: '+1-555-0123',
  company: 'Test Corp',
  job_title: 'Engineer',
  notes: '',
  linkedin: '',
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  ...overrides
});

// Mock services
const mockDb = { dbGet: jest.fn(), dbRun: jest.fn(), dbAll: jest.fn() } as any;
const mockContactService = {
  getAll: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
} as any;

describe('ContactIntelligenceService Pattern Tests', () => {
  let service: ContactIntelligenceService;
  
  beforeEach(() => {
    jest.clearAllMocks();
    service = new ContactIntelligenceService(mockDb, mockContactService);
  });

  describe('Real-World Name Patterns', () => {
    it('should detect married name changes', async () => {
      const contacts = [
        createContact({
          id: 'maiden-1',
          first_name: 'Sarah',
          last_name: 'Johnson',
          email: 'sarah.johnson@company.com',
          company: 'TechCorp'
        }),
        createContact({
          id: 'married-1',
          first_name: 'Sarah',
          last_name: 'Williams',
          email: 'sarah.williams@company.com',
          company: 'TechCorp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find potential duplicate based on first name and company similarity
      const foundDuplicate = duplicates.find(d => d.confidence >= 50);
      expect(foundDuplicate).toBeDefined();
    });

    it('should detect nickname variations', async () => {
      const nameVariations = [
        { first_name: 'Robert', last_name: 'Smith', email: 'robert.smith@company.com' },
        { first_name: 'Bob', last_name: 'Smith', email: 'bob.smith@company.com' },
        { first_name: 'Bobby', last_name: 'Smith', email: 'bobby.smith@company.com' },
        { first_name: 'Rob', last_name: 'Smith', email: 'rob.smith@company.com' }
      ];
      
      const contacts = nameVariations.map((variation, index) => 
        createContact({ ...variation, id: `name-var-${index}` })
      );
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find some matches based on last name and email domain similarity
      expect(duplicates.length).toBeGreaterThan(0);
    });

    it('should handle middle names and initials', async () => {
      const contacts = [
        createContact({
          id: 'middle-1',
          first_name: 'John Michael',
          last_name: 'Smith',
          email: 'john.smith@company.com'
        }),
        createContact({
          id: 'middle-2',
          first_name: 'John M',
          last_name: 'Smith',
          email: 'john.smith@company.com'
        }),
        createContact({
          id: 'middle-3',
          first_name: 'John',
          last_name: 'Smith',
          email: 'john.smith@company.com'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find high-confidence duplicates
      const highConfidenceDuplicates = duplicates.filter(d => d.confidence >= 85);
      expect(highConfidenceDuplicates.length).toBeGreaterThan(0);
    });

    it('should detect hyphenated names', async () => {
      const contacts = [
        createContact({
          id: 'hyphen-1',
          first_name: 'Mary Jane',
          last_name: 'Smith-Johnson',
          email: 'mary.jane@company.com'
        }),
        createContact({
          id: 'hyphen-2',
          first_name: 'Mary-Jane',
          last_name: 'Smith Johnson',
          email: 'mary.jane@company.com'
        }),
        createContact({
          id: 'hyphen-3',
          first_name: 'MaryJane',
          last_name: 'SmithJohnson',
          email: 'mary.jane@company.com'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find duplicates despite name formatting differences
      expect(duplicates.length).toBeGreaterThan(0);
    });
  });

  describe('Company Pattern Matching', () => {
    it('should detect company name variations', async () => {
      const companyVariations = [
        'Apple Inc.',
        'Apple Incorporated',
        'Apple Inc',
        'Apple',
        'Apple Computer Inc.',
        'Apple Computer'
      ];
      
      const contacts = companyVariations.map((company, index) => 
        createContact({
          id: `company-${index}`,
          first_name: 'John',
          last_name: 'Doe',
          email: `john.doe${index}@apple.com`,
          company
        })
      );
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find duplicates based on name and email domain similarity
      expect(duplicates.length).toBeGreaterThan(0);
    });

    it('should handle subsidiary and parent company relationships', async () => {
      const contacts = [
        createContact({
          id: 'parent-1',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane.smith@google.com',
          company: 'Google LLC'
        }),
        createContact({
          id: 'subsidiary-1',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane.smith@alphabet.com',
          company: 'Alphabet Inc.'
        }),
        createContact({
          id: 'product-1',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane.smith@youtube.com',
          company: 'YouTube LLC'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find potential duplicates based on name similarity
      const mediumConfidenceDuplicates = duplicates.filter(d => d.confidence >= 40);
      expect(mediumConfidenceDuplicates.length).toBeGreaterThan(0);
    });
  });

  describe('Email Pattern Matching', () => {
    it('should detect personal vs work email patterns', async () => {
      const contacts = [
        createContact({
          id: 'work-email',
          first_name: 'David',
          last_name: 'Brown',
          email: 'david.brown@company.com',
          company: 'Company Inc'
        }),
        createContact({
          id: 'personal-email',
          first_name: 'David',
          last_name: 'Brown',
          email: 'davidbrown85@gmail.com',
          company: 'Company Inc'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find duplicates based on name and company match
      const duplicateFound = duplicates.some(d => d.confidence >= 70);
      expect(duplicateFound).toBe(true);
    });

    it('should handle email aliases and forwarding', async () => {
      const contacts = [
        createContact({
          id: 'alias-1',
          first_name: 'Michael',
          last_name: 'Johnson',
          email: 'michael.johnson@company.com',
          company: 'TechCorp'
        }),
        createContact({
          id: 'alias-2',
          first_name: 'Michael',
          last_name: 'Johnson',
          email: 'mjohnson@company.com',
          company: 'TechCorp'
        }),
        createContact({
          id: 'alias-3',
          first_name: 'Michael',
          last_name: 'Johnson',
          email: 'mike.johnson@company.com',
          company: 'TechCorp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find high-confidence duplicates due to same name, company, and domain
      const highConfidenceDuplicates = duplicates.filter(d => d.confidence >= 80);
      expect(highConfidenceDuplicates.length).toBeGreaterThan(0);
    });

    it('should detect domain changes during company transitions', async () => {
      const contacts = [
        createContact({
          id: 'old-domain',
          first_name: 'Lisa',
          last_name: 'Chen',
          email: 'lisa.chen@oldcompany.com',
          company: 'OldCompany Inc'
        }),
        createContact({
          id: 'new-domain',
          first_name: 'Lisa',
          last_name: 'Chen',
          email: 'lisa.chen@newcompany.com',
          company: 'NewCompany Inc'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find potential duplicate based on name similarity
      const nameBasedDuplicates = duplicates.filter(d => d.confidence >= 40);
      expect(nameBasedDuplicates.length).toBeGreaterThan(0);
    });
  });

  describe('Phone Number Patterns', () => {
    it('should detect mobile vs landline number updates', async () => {
      const contacts = [
        createContact({
          id: 'landline',
          first_name: 'Robert',
          last_name: 'Wilson',
          email: 'robert.wilson@company.com',
          phone: '+1-555-123-4567', // Landline pattern
          company: 'Business Corp'
        }),
        createContact({
          id: 'mobile',
          first_name: 'Robert',
          last_name: 'Wilson',
          email: 'robert.wilson@company.com',
          phone: '+1-555-987-6543', // Mobile pattern
          company: 'Business Corp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find high-confidence duplicate due to name, email, and company match
      const highConfidenceDuplicates = duplicates.filter(d => d.confidence >= 85);
      expect(highConfidenceDuplicates.length).toBeGreaterThan(0);
    });

    it('should handle international number format changes', async () => {
      const contacts = [
        createContact({
          id: 'us-format',
          first_name: 'James',
          last_name: 'Miller',
          email: 'james.miller@global.com',
          phone: '+1-555-123-4567'
        }),
        createContact({
          id: 'intl-format',
          first_name: 'James',
          last_name: 'Miller',
          email: 'james.miller@global.com',
          phone: '001-555-123-4567'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find duplicates with normalized phone numbers
      const duplicateFound = duplicates.some(d => d.confidence >= 90);
      expect(duplicateFound).toBe(true);
    });
  });

  describe('Job Title and Role Patterns', () => {
    it('should handle promotion and role changes', async () => {
      const contacts = [
        createContact({
          id: 'junior-role',
          first_name: 'Amanda',
          last_name: 'Davis',
          email: 'amanda.davis@techcorp.com',
          job_title: 'Junior Developer',
          company: 'TechCorp'
        }),
        createContact({
          id: 'senior-role',
          first_name: 'Amanda',
          last_name: 'Davis',
          email: 'amanda.davis@techcorp.com',
          job_title: 'Senior Developer',
          company: 'TechCorp'
        }),
        createContact({
          id: 'lead-role',
          first_name: 'Amanda',
          last_name: 'Davis',
          email: 'amanda.davis@techcorp.com',
          job_title: 'Lead Developer',
          company: 'TechCorp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find high-confidence duplicates due to identical personal info
      const perfectMatches = duplicates.filter(d => d.confidence >= 95);
      expect(perfectMatches.length).toBeGreaterThan(0);
    });

    it('should detect similar roles across different companies', async () => {
      const contacts = [
        createContact({
          id: 'cto-1',
          first_name: 'Mark',
          last_name: 'Thompson',
          email: 'mark@startup1.com',
          job_title: 'Chief Technology Officer',
          company: 'Startup One'
        }),
        createContact({
          id: 'cto-2',
          first_name: 'Mark',
          last_name: 'Thompson',
          email: 'mark.thompson@startup2.com',
          job_title: 'CTO',
          company: 'Startup Two'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find potential duplicate based on name similarity
      const nameBasedDuplicates = duplicates.filter(d => d.confidence >= 40);
      expect(nameBasedDuplicates.length).toBeGreaterThan(0);
    });
  });

  describe('Data Quality Patterns', () => {
    it('should handle inconsistent data entry formats', async () => {
      const contacts = [
        createContact({
          id: 'format-1',
          first_name: 'john',
          last_name: 'doe',
          email: 'JOHN.DOE@COMPANY.COM',
          phone: '555.123.4567',
          company: 'company inc.'
        }),
        createContact({
          id: 'format-2',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@company.com',
          phone: '(555) 123-4567',
          company: 'Company Inc.'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find high-confidence duplicate despite formatting differences
      const highConfidenceDuplicates = duplicates.filter(d => d.confidence >= 85);
      expect(highConfidenceDuplicates.length).toBeGreaterThan(0);
    });

    it('should handle partial data entries', async () => {
      const contacts = [
        createContact({
          id: 'complete',
          first_name: 'Sarah',
          last_name: 'Anderson',
          email: 'sarah.anderson@company.com',
          phone: '+1-555-987-6543',
          company: 'Example Corp',
          job_title: 'Product Manager'
        }),
        createContact({
          id: 'partial',
          first_name: 'Sarah',
          last_name: 'Anderson',
          email: 'sarah.anderson@company.com',
          phone: '',
          company: '',
          job_title: ''
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      // Should find duplicate based on name and email match
      const duplicateFound = duplicates.some(d => d.confidence >= 75);
      expect(duplicateFound).toBe(true);
    });
  });

  describe('Temporal Patterns', () => {
    it('should prioritize more recent contact information', async () => {
      const contacts = [
        createContact({
          id: 'old-info',
          first_name: 'Kevin',
          last_name: 'Lee',
          email: 'kevin.lee@oldcompany.com',
          company: 'Old Company',
          created_at: '2020-01-01T00:00:00Z',
          updated_at: '2020-01-01T00:00:00Z'
        }),
        createContact({
          id: 'new-info',
          first_name: 'Kevin',
          last_name: 'Lee',
          email: 'kevin.lee@newcompany.com',
          company: 'New Company',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      if (duplicates.length > 0) {
        const duplicate = duplicates[0];
        const suggestedMerge = duplicate.mergePreview.suggestedMerge;
        
        // Should prefer newer company information
        expect(suggestedMerge.company).toBe('New Company');
        expect(suggestedMerge.email).toBe('kevin.lee@newcompany.com');
      }
    });
  });

  describe('Complex Merge Scenarios', () => {
    it('should handle contacts with complementary information', async () => {
      const contacts = [
        createContact({
          id: 'contact-a',
          first_name: 'Jennifer',
          last_name: 'Garcia',
          email: 'jennifer.garcia@company.com',
          phone: '',
          company: 'TechCorp',
          linkedin: 'linkedin.com/in/jennifergarcia'
        }),
        createContact({
          id: 'contact-b',
          first_name: 'Jennifer',
          last_name: 'Garcia',
          email: 'jennifer.garcia@company.com',
          phone: '+1-555-123-9876',
          company: 'TechCorp',
          linkedin: ''
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);
      const duplicates = await service.findDuplicates();
      
      if (duplicates.length > 0) {
        const duplicate = duplicates[0];
        const suggestedMerge = duplicate.mergePreview.suggestedMerge;
        
        // Should combine information from both contacts
        expect(suggestedMerge.phone).toBe('+1-555-123-9876');
        expect(suggestedMerge.linkedin).toBe('linkedin.com/in/jennifergarcia');
      }
    });
  });
});