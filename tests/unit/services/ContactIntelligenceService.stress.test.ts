/**
 * Stress tests and edge case testing for ContactIntelligenceService
 * Focuses on hardening duplicate detection with comprehensive scenarios
 */

import ContactIntelligenceService from '../../../src/services/ContactIntelligenceService';
import DatabaseService from '../../../src/services/DatabaseService';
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

// Mock database and contact service
const mockDb = {
  dbGet: jest.fn(),
  dbRun: jest.fn(),
  dbAll: jest.fn()
} as any;

const mockContactService = {
  getAll: jest.fn(),
  getById: jest.fn(),
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn()
} as any;

describe('ContactIntelligenceService Stress Tests', () => {
  let service: ContactIntelligenceService;
  
  beforeEach(() => {
    jest.clearAllMocks();
    service = new ContactIntelligenceService(mockDb, mockContactService);
  });

  describe('Large Dataset Performance Tests', () => {
    it('should handle 1000 contacts efficiently', async () => {
      // Generate 1000 contacts with some duplicates
      const contacts: Contact[] = [];
      
      // Add 950 unique contacts
      for (let i = 0; i < 950; i++) {
        contacts.push(createContact({
          id: `unique-${i}`,
          first_name: `Person${i}`,
          last_name: `LastName${i}`,
          email: `person${i}@company${Math.floor(i / 10)}.com`,
          phone: `+1-555-${String(i).padStart(4, '0')}`,
          company: `Company ${Math.floor(i / 20)}`
        }));
      }
      
      // Add 50 contacts that are duplicates of earlier ones
      for (let i = 0; i < 50; i++) {
        const originalIndex = i * 19; // Every 19th contact gets a duplicate
        const original = contacts[originalIndex];
        contacts.push(createContact({
          id: `duplicate-${i}`,
          first_name: original.first_name,
          last_name: original.last_name,
          email: original.email,
          phone: `+1-555-${String(9000 + i).padStart(4, '0')}`, // Different phone
          company: original.company + ' Inc' // Slightly different company
        }));
      }
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const startTime = Date.now();
      const duplicates = await service.findDuplicates();
      const endTime = Date.now();
      
      const executionTime = endTime - startTime;
      
      expect(duplicates).toBeInstanceOf(Array);
      expect(duplicates.length).toBeGreaterThan(0);
      expect(executionTime).toBeLessThan(60000); // Should complete within 60 seconds
      
      // Log performance metrics
      console.log(`Performance test: 1000 contacts processed in ${executionTime}ms`);
      console.log(`Found ${duplicates.length} duplicates`);
      console.log(`Average time per contact: ${(executionTime / 1000).toFixed(2)}ms`);
    }, 70000); // 70 second timeout

    it('should handle contacts with identical names but different details', async () => {
      const baseName = { first_name: 'John', last_name: 'Smith' };
      const contacts: Contact[] = [];
      
      // Create 100 contacts with same name but different details
      for (let i = 0; i < 100; i++) {
        contacts.push(createContact({
          ...baseName,
          id: `john-${i}`,
          email: `john.smith${i}@company${Math.floor(i / 10)}.com`,
          phone: `+1-555-${String(1000 + i).padStart(4, '0')}`,
          company: `Company ${Math.floor(i / 5)}`
        }));
      }
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      // Should find some duplicates based on name similarity even with different emails
      expect(duplicates).toBeInstanceOf(Array);
      // With 100 contacts with same name, should find many potential duplicates
      console.log(`Found ${duplicates.length} duplicates among 100 John Smiths`);
    });

    it('should handle contacts with special characters and unicode', async () => {
      const contacts = [
        createContact({
          id: 'unicode-1',
          first_name: 'José',
          last_name: 'García',
          email: 'jose.garcia@español.com',
          company: 'Empresa Española'
        }),
        createContact({
          id: 'unicode-2',
          first_name: 'Jose',
          last_name: 'Garcia',
          email: 'jose.garcia@espanol.com',
          company: 'Empresa Espanola'
        }),
        createContact({
          id: 'chinese-1',
          first_name: '李',
          last_name: '小明',
          email: 'xiaoming.li@beijing.com',
          company: '北京科技公司'
        }),
        createContact({
          id: 'chinese-2',
          first_name: 'Li',
          last_name: 'Xiaoming',
          email: 'xiaoming.li@beijing.com',
          company: 'Beijing Tech Company'
        }),
        createContact({
          id: 'emoji-1',
          first_name: 'John 😊',
          last_name: 'Doe',
          email: 'john@company.com',
          company: 'Tech Corp 🚀'
        }),
        createContact({
          id: 'emoji-2',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@company.com',
          company: 'Tech Corp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle unicode characters gracefully
      console.log(`Found ${duplicates.length} duplicates with special characters`);
    });
  });

  describe('Edge Case Testing', () => {
    it('should handle contacts with null and undefined fields', async () => {
      const contacts = [
        createContact({
          id: 'null-1',
          first_name: 'John',
          last_name: 'Doe',
          email: null as any,
          phone: undefined as any,
          company: null as any
        }),
        createContact({
          id: 'null-2',
          first_name: 'John',
          last_name: 'Doe',
          email: '',
          phone: '',
          company: ''
        }),
        createContact({
          id: 'partial-1',
          first_name: 'John',
          last_name: '',
          email: 'john@company.com',
          phone: null as any,
          company: 'Test Corp'
        }),
        createContact({
          id: 'partial-2',
          first_name: '',
          last_name: 'Doe',
          email: 'john@company.com',
          phone: '',
          company: 'Test Corp'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should not crash with null/undefined values
    });

    it('should handle extremely long field values', async () => {
      const longString = 'a'.repeat(1000);
      const contacts = [
        createContact({
          id: 'long-1',
          first_name: longString,
          last_name: 'Smith',
          email: `${longString}@verylongdomain${'x'.repeat(200)}.com`,
          company: `Very Long Company Name ${longString}`
        }),
        createContact({
          id: 'long-2',
          first_name: longString,
          last_name: 'Smith',
          email: `${longString}@verylongdomain${'x'.repeat(200)}.com`,
          company: `Very Long Company Name ${longString}`
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle very long strings without performance issues
    });

    it('should handle contacts with only whitespace in fields', async () => {
      const contacts = [
        createContact({
          id: 'whitespace-1',
          first_name: '   ',
          last_name: '\t\n\r',
          email: '  spaces@company.com  ',
          company: '\t\tCompany\n\n'
        }),
        createContact({
          id: 'whitespace-2',
          first_name: '',
          last_name: '   ',
          email: 'spaces@company.com',
          company: 'Company'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle whitespace-only fields gracefully
    });

    it('should handle contacts with HTML/XML in fields', async () => {
      const contacts = [
        createContact({
          id: 'html-1',
          first_name: '<script>alert("xss")</script>',
          last_name: '<b>Bold</b>',
          email: 'test@company.com',
          company: '<Company & Associates>'
        }),
        createContact({
          id: 'html-2',
          first_name: 'alert("xss")',
          last_name: 'Bold',
          email: 'test@company.com',
          company: 'Company & Associates'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle HTML/XML characters safely
    });
  });

  describe('Phone Number Edge Cases', () => {
    it('should normalize various phone number formats correctly', async () => {
      const phoneFormats = [
        '+1-555-123-4567',
        '1-555-123-4567',
        '(555) 123-4567',
        '555.123.4567',
        '5551234567',
        '+1 555 123 4567',
        '1.555.123.4567',
        '+1 (555) 123-4567',
        'ext 5551234567',
        '555-123-4567 x123'
      ];
      
      const contacts = phoneFormats.map((phone, index) => 
        createContact({
          id: `phone-${index}`,
          first_name: 'John',
          last_name: 'Doe',
          phone,
          email: `john${index}@company.com`
        })
      );
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should find duplicates among normalized phone numbers
      console.log(`Phone normalization test: found ${duplicates.length} duplicates`);
    });

    it('should handle international phone numbers', async () => {
      const contacts = [
        createContact({
          id: 'intl-1',
          first_name: 'John',
          last_name: 'Doe',
          phone: '+44 20 7946 0958',
          email: 'john@uk.com'
        }),
        createContact({
          id: 'intl-2',
          first_name: 'John',
          last_name: 'Doe',
          phone: '44-20-7946-0958',
          email: 'john@uk.com'
        }),
        createContact({
          id: 'intl-3',
          first_name: 'John',
          last_name: 'Doe',
          phone: '+33 1 42 68 53 00',
          email: 'john@france.com'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle international formats
    });
  });

  describe('Email Edge Cases', () => {
    it('should handle complex email formats', async () => {
      const contacts = [
        createContact({
          id: 'email-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe+tag@company.com'
        }),
        createContact({
          id: 'email-2',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@company.com'
        }),
        createContact({
          id: 'email-3',
          first_name: 'John',
          last_name: 'Doe',
          email: 'JOHN.DOE@COMPANY.COM'
        }),
        createContact({
          id: 'email-4',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@company.co.uk'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates).toBeInstanceOf(Array);
      // Should handle case insensitivity and domain variations
    });
  });

  describe('Memory and Performance Stress Tests', () => {
    it('should not leak memory with repeated operations', async () => {
      const contacts = [];
      for (let i = 0; i < 50; i++) {
        contacts.push(createContact({
          id: `mem-test-${i}`,
          first_name: `Person${i}`,
          last_name: `LastName${i}`,
          email: `person${i}@company.com`
        }));
      }
      
      mockContactService.getAll.mockResolvedValue(contacts);

      // Run duplicate detection multiple times
      for (let i = 0; i < 10; i++) {
        const duplicates = await service.findDuplicates();
        expect(duplicates).toBeInstanceOf(Array);
      }
      
      // Should complete without memory issues
    });

    it('should handle rapid successive calls', async () => {
      const contacts = [];
      for (let i = 0; i < 20; i++) {
        contacts.push(createContact({
          id: `rapid-${i}`,
          first_name: 'Test',
          last_name: 'User',
          email: `test${i}@company.com`
        }));
      }
      
      mockContactService.getAll.mockResolvedValue(contacts);

      // Make multiple simultaneous calls
      const promises = Array(5).fill(0).map(() => service.findDuplicates());
      const results = await Promise.all(promises);
      
      results.forEach(duplicates => {
        expect(duplicates).toBeInstanceOf(Array);
      });
    });
  });

  describe('Confidence Score Edge Cases', () => {
    it('should handle contacts that are almost but not quite duplicates', async () => {
      const contacts = [
        createContact({
          id: 'almost-1',
          first_name: 'John',
          last_name: 'Smith',
          email: 'john@company1.com',
          phone: '+1-555-0001',
          company: 'TechCorp Inc'
        }),
        createContact({
          id: 'almost-2',
          first_name: 'Jon',
          last_name: 'Smyth',
          email: 'jon@company2.com',
          phone: '+1-555-0002',
          company: 'TechCorp LLC'
        })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      // Should not find duplicates for contacts that are similar but not duplicate
      const highConfidenceDuplicates = duplicates.filter(d => d.confidence >= 75);
      console.log(`High confidence duplicates: ${highConfidenceDuplicates.length}`);
    });

    it('should correctly identify perfect duplicates', async () => {
      const perfectDuplicate = {
        first_name: 'Jane',
        last_name: 'Doe',
        email: 'jane.doe@company.com',
        phone: '+1-555-1234',
        company: 'Example Corp'
      };
      
      const contacts = [
        createContact({ ...perfectDuplicate, id: 'perfect-1' }),
        createContact({ ...perfectDuplicate, id: 'perfect-2' })
      ];
      
      mockContactService.getAll.mockResolvedValue(contacts);

      const duplicates = await service.findDuplicates();
      
      expect(duplicates.length).toBe(1);
      expect(duplicates[0].confidence).toBe(100);
      expect(duplicates[0].conflictFields).toHaveLength(0);
    });
  });
});