import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ContactMergeProcessor } from '../../../src/services/contact/ContactMergeProcessor';
import { ContactService } from '../../../src/services/ContactService';
import type { StreamlinedContactData } from '../../../src/services/contact/StreamlinedContactWorkflow';

describe('ContactMergeProcessor', () => {
  let mergeProcessor: ContactMergeProcessor;
  let mockContactService: any;

  beforeEach(() => {
    mockContactService = {
      updateContact: vi.fn()
    };

    mergeProcessor = new ContactMergeProcessor(mockContactService);
  });

  describe('executeMergeWorkflow', () => {
    it('should merge with highest confidence duplicate', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Senior Developer',
        company: 'New Tech Corp',
        emails: [{ value: 'john.doe@newtech.com', isPrimary: true }],
        phones: [{ value: '+1-555-0123', isPrimary: true }]
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 88,
            first_name: 'John',
            last_name: 'Doe',
            job_title: 'Developer',
            company: 'Old Corp',
            emails: [{ value: 'john@oldcorp.com' }],
            phones: [{ value: '+1-555-9999' }]
          },
          {
            id: 'contact-2',
            confidence: 92, // Highest confidence - should be selected
            first_name: 'John',
            last_name: 'Doe',
            job_title: 'Junior Dev',
            company: 'Another Corp',
            emails: [{ value: 'j.doe@another.com' }],
            phones: []
          }
        ]
      };

      mockContactService.updateContact.mockResolvedValue({
        id: 'contact-2',
        success: true
      });

      const result = await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-2');
      expect(result.data?.isNewContact).toBe(false);
      expect(result.data?.duplicateAction).toBe('merged');

      // Verify it merged with the highest confidence duplicate
      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'contact-2',
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Senior Developer', // New data takes precedence
          company: 'New Tech Corp', // New data takes precedence
          linkedin: undefined,
          emails: [
            { value: 'j.doe@another.com' }, // Existing email
            { value: 'john.doe@newtech.com', isPrimary: true } // New email added
          ],
          phones: [
            { value: '+1-555-0123', isPrimary: true } // New phone added
          ]
        })
      );
    });

    it('should preserve existing data when new data is empty', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        // jobTitle and company not provided
        emails: [],
        phones: []
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 90,
            first_name: 'John',
            last_name: 'Doe',
            job_title: 'Existing Title',
            company: 'Existing Company',
            notes: 'Existing notes',
            linkedin: 'https://linkedin.com/in/johndoe'
          }
        ]
      };

      mockContactService.updateContact.mockResolvedValue({
        id: 'contact-1',
        success: true
      });

      await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'contact-1',
        expect.objectContaining({
          job_title: 'Existing Title', // Preserved existing
          company: 'Existing Company', // Preserved existing
          notes: 'Existing notes', // Preserved existing
          linkedin: 'https://linkedin.com/in/johndoe' // Preserved existing
        })
      );
    });

    it('should merge email and phone arrays without duplicates', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { value: 'john@work.com', isPrimary: true },
          { value: 'JOHN@PERSONAL.COM', isPrimary: false } // Same as existing but different case
        ],
        phones: [
          { value: '+1-555-1111', isPrimary: true },
          { value: '+1-555-2222', isPrimary: false }
        ]
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 90,
            emails: [
              { value: 'john@personal.com' }, // Should not be duplicated
              { value: 'john@other.com' }
            ],
            phones: [
              { value: '+1-555-2222' }, // Should not be duplicated
              { value: '+1-555-3333' }
            ]
          }
        ]
      };

      mockContactService.updateContact.mockResolvedValue({
        id: 'contact-1',
        success: true
      });

      await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      const updateCall = mockContactService.updateContact.mock.calls[0][1];
      
      expect(updateCall.emails).toHaveLength(3); // 2 existing + 1 new (duplicate filtered)
      expect(updateCall.emails).toEqual(
        expect.arrayContaining([
          { value: 'john@personal.com' },
          { value: 'john@other.com' },
          { value: 'john@work.com', isPrimary: true }
        ])
      );

      expect(updateCall.phones).toHaveLength(3); // 2 existing + 1 new (duplicate filtered)
      expect(updateCall.phones).toEqual(
        expect.arrayContaining([
          { value: '+1-555-2222' },
          { value: '+1-555-3333' },
          { value: '+1-555-1111', isPrimary: true }
        ])
      );
    });

    it('should handle update failures', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe'
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 90,
            first_name: 'John',
            last_name: 'Doe'
          }
        ]
      };

      mockContactService.updateContact.mockResolvedValue(null);

      const result = await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to merge with existing contact');
    });

    it('should handle service errors', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe'
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 90,
            first_name: 'John',
            last_name: 'Doe'
          }
        ]
      };

      mockContactService.updateContact.mockRejectedValue(
        new Error('Database connection failed')
      );

      const result = await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Merge workflow failed');
    });
  });

  describe('validateMergeData', () => {
    it('should pass validation for valid contact data', () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-1234', isPrimary: true }]
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toHaveLength(0);
    });

    it('should require first and last names', () => {
      const contactData: StreamlinedContactData = {
        firstName: '',
        lastName: '   ' // Whitespace only
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toContain('First name is required for merge');
      expect(errors).toContain('Last name is required for merge');
    });

    it('should validate email formats', () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { value: 'valid@example.com', isPrimary: true },
          { value: 'invalid-email', isPrimary: false },
          { value: 'another@bad@email.com', isPrimary: false }
        ]
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toHaveLength(2);
      expect(errors[0]).toContain('Invalid email format at index 1');
      expect(errors[1]).toContain('Invalid email format at index 2');
    });

    it('should validate phone formats', () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        phones: [
          { value: '+1-555-1234', isPrimary: true },
          { value: 'invalid-phone', isPrimary: false },
          { value: '555-abc-1234', isPrimary: false }
        ]
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toHaveLength(2);
      expect(errors[0]).toContain('Invalid phone format at index 1');
      expect(errors[1]).toContain('Invalid phone format at index 2');
    });

    it('should handle empty email and phone arrays', () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [],
        phones: []
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toHaveLength(0);
    });

    it('should handle undefined email and phone arrays', () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe'
        // emails and phones undefined
      };

      const errors = ContactMergeProcessor.validateMergeData(contactData);
      expect(errors).toHaveLength(0);
    });
  });

  describe('mergeContactMethods (private method testing)', () => {
    it('should merge contact methods correctly', async () => {
      // Test the merging logic indirectly through executeMergeWorkflow
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { value: 'new1@example.com', isPrimary: true },
          { value: 'existing@example.com', isPrimary: false } // Duplicate
        ]
      };

      const duplicateResult = {
        possibleDuplicates: [
          {
            id: 'contact-1',
            confidence: 90,
            emails: [
              { value: 'existing@example.com' }, // Should not duplicate
              { value: 'old@example.com' }
            ]
          }
        ]
      };

      mockContactService.updateContact.mockResolvedValue({
        id: 'contact-1',
        success: true
      });

      await mergeProcessor.executeMergeWorkflow(
        contactData,
        duplicateResult,
        {}
      );

      const updateCall = mockContactService.updateContact.mock.calls[0][1];
      
      // Should have 3 emails: 2 existing + 1 new (case-insensitive duplicate removed)
      expect(updateCall.emails).toHaveLength(3);
      
      // Check that duplicate was filtered (case-insensitive)
      const emailValues = updateCall.emails.map((e: any) => e.value.toLowerCase());
      const uniqueEmails = new Set(emailValues);
      expect(uniqueEmails.size).toBe(3); // No duplicates
    });
  });
});