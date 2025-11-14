/**
 * Contact Transformers Test Suite
 * Tests snake_case ↔ camelCase conversion for Contact entities
 */

import { describe, it, expect } from 'vitest';
import {
  toStreamlinedContactData,
  isStreamlinedFormat,
  type StreamlinedContactData,
} from '../../../../src/renderer/src/utils/contactTransformers';
import type { Contact } from '../../../../src/renderer/src/types/contacts';

describe('contactTransformers', () => {
  describe('toStreamlinedContactData', () => {
    describe('basic field transformation', () => {
      it('should convert Contact to StreamlinedContactData with snake_case', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Software Engineer',
          notes: 'Important client',
          company: 'Acme Corp',
          company_id: 'comp-123',
          linkedin: 'https://linkedin.com/in/johndoe',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Software Engineer',
          notes: 'Important client',
          company: 'Acme Corp',
          company_id: 'comp-123',
          linkedin_url: 'https://linkedin.com/in/johndoe',
        });
      });

      it('should handle missing optional fields', () => {
        const contact: Partial<Contact> = {
          first_name: 'Jane',
          last_name: 'Smith',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: 'Jane',
          last_name: 'Smith',
          job_title: '',
          notes: '',
          company: '',
        });
        expect(result.streamlinedData.company_id).toBeUndefined();
        expect(result.streamlinedData.linkedin_url).toBeUndefined();
      });

      it('should handle empty string values', () => {
        const contact: Partial<Contact> = {
          first_name: '',
          last_name: '',
          job_title: '',
          notes: '',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: '',
          last_name: '',
          job_title: '',
          notes: '',
        });
      });
    });

    describe('email array transformation', () => {
      it('should convert array of email objects to snake_case format', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            {
              id: 'email-1',
              contactId: 'contact-123',
              email: 'john@work.com',
              type: 'work',
              isPrimary: true,
              is_primary: true, // Transformer looks for snake_case
              createdAt: '2024-01-01',
            } as any,
            {
              id: 'email-2',
              contactId: 'contact-123',
              email: 'john@personal.com',
              type: 'personal',
              isPrimary: false,
              is_primary: false, // Transformer looks for snake_case
              createdAt: '2024-01-02',
            } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toEqual([
          {
            address: 'john@work.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
          {
            address: 'john@personal.com',
            type: 'personal',
            is_primary: false,
            is_verified: false,
          },
        ]);
      });

      it('should handle legacy single email field', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toEqual([
          {
            address: 'john@example.com',
            type: 'work',
            is_primary: true,
            is_verified: false,
          },
        ]);
      });

      it('should handle string array format for emails', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          emails: ['email1@example.com', 'email2@example.com'] as any,
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toEqual([
          {
            address: 'email1@example.com',
            type: 'work',
            is_primary: false,
            is_verified: false,
          },
          {
            address: 'email2@example.com',
            type: 'work',
            is_primary: false,
            is_verified: false,
          },
        ]);
      });

      it('should handle objects with different property names (email vs address vs value)', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { email: 'via-email@example.com' } as any,
            { value: 'via-value@example.com' } as any,
            { address: 'via-address@example.com' } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toEqual([
          {
            address: 'via-email@example.com',
            type: 'work',
            is_primary: false,
            is_verified: false,
          },
          {
            address: 'via-value@example.com',
            type: 'work',
            is_primary: false,
            is_verified: false,
          },
          {
            address: 'via-address@example.com',
            type: 'work',
            is_primary: false,
            is_verified: false,
          },
        ]);
      });

      it('should handle empty emails array', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          emails: [],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toEqual([]);
      });
    });

    describe('phone array transformation', () => {
      it('should convert array of phone objects to snake_case format', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          phones: [
            {
              id: 'phone-1',
              contactId: 'contact-123',
              phone: '+1-555-1234',
              type: 'mobile',
              isWhatsapp: true,
              isPrimary: true,
              is_primary: true, // Transformer looks for snake_case
              createdAt: '2024-01-01',
            } as any,
            {
              id: 'phone-2',
              contactId: 'contact-123',
              phone: '+1-555-5678',
              type: 'work',
              isWhatsapp: false,
              isPrimary: false,
              is_primary: false, // Transformer looks for snake_case
              createdAt: '2024-01-02',
            } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.phones).toEqual([
          {
            number: '+1-555-1234',
            type: 'mobile',
            is_primary: true,
            country_code: '',
          },
          {
            number: '+1-555-5678',
            type: 'work',
            is_primary: false,
            country_code: '',
          },
        ]);
      });

      it('should handle legacy single phone field', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          phone: '+1-555-9999',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.phones).toEqual([
          {
            number: '+1-555-9999',
            type: 'work',
            is_primary: true,
            country_code: '',
          },
        ]);
      });

      it('should handle objects with different property names (phone vs number vs value)', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          phones: [
            { phone: '+1-555-1111' } as any,
            { value: '+1-555-2222' } as any,
            { number: '+1-555-3333' } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.phones).toEqual([
          {
            number: '+1-555-1111',
            type: 'work',
            is_primary: false,
            country_code: '',
          },
          {
            number: '+1-555-2222',
            type: 'work',
            is_primary: false,
            country_code: '',
          },
          {
            number: '+1-555-3333',
            type: 'work',
            is_primary: false,
            country_code: '',
          },
        ]);
      });

      it('should preserve country_code from countryCode or country_code fields', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          phones: [
            { phone: '+1-555-1111', countryCode: 'US' } as any,
            { phone: '+44-555-2222', country_code: 'GB' } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.phones).toEqual([
          {
            number: '+1-555-1111',
            type: 'work',
            is_primary: false,
            country_code: 'US',
          },
          {
            number: '+44-555-2222',
            type: 'work',
            is_primary: false,
            country_code: 'GB',
          },
        ]);
      });
    });

    describe('meeting_ids array transformation', () => {
      it('should convert array of meeting objects to meeting_ids string array', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          meeting_ids: [
            {
              id: 'meet-1',
              contactId: 'contact-123',
              platform: 'zoom',
              meetingId: '123-456-789',
              meeting_id: '123-456-789', // Transformer looks for snake_case
              isPrimary: true,
              createdAt: '2024-01-01',
            } as any,
            {
              id: 'meet-2',
              contactId: 'contact-123',
              platform: 'google_meet',
              meetingId: 'meet.google.com/abc',
              meeting_id: 'meet.google.com/abc', // Transformer looks for snake_case
              isPrimary: false,
              createdAt: '2024-01-02',
            } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.meeting_ids).toEqual([
          '123-456-789',
          'meet.google.com/abc',
        ]);
      });

      it('should handle string array format for meeting IDs', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          meeting_ids: ['zoom-123', 'teams-456'] as any,
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.meeting_ids).toEqual(['zoom-123', 'teams-456']);
      });

      it('should handle objects with meeting_id property (snake_case)', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          meeting_ids: [
            { meeting_id: 'legacy-123', meetingId: 'legacy-123' } as any,
            { meetingId: 'camel-456', meeting_id: 'camel-456' } as any,
          ],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.meeting_ids).toEqual(['legacy-123', 'camel-456']);
      });

      it('should handle empty meeting_ids array', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          meeting_ids: [],
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.meeting_ids).toEqual([]);
      });

      it('should handle missing meeting_ids field', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.meeting_ids).toEqual([]);
      });
    });

    describe('workflow options', () => {
      it('should include default workflow options', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
        };

        const result = toStreamlinedContactData(contact);

        expect(result.workflowOptions).toEqual({
          skipDuplicateCheck: false,
          skipCompanyExtraction: false,
          backgroundMode: false,
        });
      });

      it('should merge provided workflow options', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
        };

        const result = toStreamlinedContactData(contact, {
          skipDuplicateCheck: true,
          backgroundMode: true,
        });

        expect(result.workflowOptions).toEqual({
          skipDuplicateCheck: true,
          skipCompanyExtraction: false,
          backgroundMode: true,
        });
      });

      it('should handle all workflow options set to true', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
        };

        const result = toStreamlinedContactData(contact, {
          skipDuplicateCheck: true,
          skipCompanyExtraction: true,
          backgroundMode: true,
        });

        expect(result.workflowOptions).toEqual({
          skipDuplicateCheck: true,
          skipCompanyExtraction: true,
          backgroundMode: true,
        });
      });
    });

    describe('edge cases', () => {
      it('should handle null values', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          job_title: null as any,
          notes: null as any,
          company: null as any,
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: 'John',
          last_name: 'Doe',
          job_title: '',
          notes: '',
          company: '',
        });
      });

      it('should handle undefined values', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          job_title: undefined,
          notes: undefined,
          company: undefined,
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: 'John',
          last_name: 'Doe',
          job_title: '',
          notes: '',
          company: '',
        });
      });

      it('should handle completely empty contact object', () => {
        const contact: Partial<Contact> = {};

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData).toMatchObject({
          first_name: '',
          last_name: '',
          job_title: '',
          notes: '',
          company: '',
          emails: [],
          phones: [],
          meeting_ids: [],
        });
      });

      it('should handle mixed data types in arrays', () => {
        const contact: Partial<Contact> = {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            'string@example.com',
            { email: 'object@example.com', type: 'work' },
            { value: 'value@example.com' },
          ] as any,
        };

        const result = toStreamlinedContactData(contact);

        expect(result.streamlinedData.emails).toHaveLength(3);
        expect(result.streamlinedData.emails[0].address).toBe('string@example.com');
        expect(result.streamlinedData.emails[1].address).toBe('object@example.com');
        expect(result.streamlinedData.emails[2].address).toBe('value@example.com');
      });
    });
  });

  describe('isStreamlinedFormat', () => {
    it('should return true for valid streamlined format', () => {
      const data = {
        streamlinedData: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [],
          phones: [],
        },
        workflowOptions: {
          skipDuplicateCheck: false,
          skipCompanyExtraction: false,
          backgroundMode: false,
        },
      };

      expect(isStreamlinedFormat(data)).toBe(true);
    });

    it('should return false for missing streamlinedData', () => {
      const data = {
        workflowOptions: {
          skipDuplicateCheck: false,
        },
      };

      expect(isStreamlinedFormat(data)).toBe(false);
    });

    it('should return false for missing workflowOptions', () => {
      const data = {
        streamlinedData: {
          first_name: 'John',
        },
      };

      expect(isStreamlinedFormat(data)).toBe(false);
    });

    it('should return false for null input', () => {
      expect(isStreamlinedFormat(null)).toBeFalsy();
    });

    it('should return false for undefined input', () => {
      expect(isStreamlinedFormat(undefined)).toBeFalsy();
    });

    it('should return false for non-object input', () => {
      expect(isStreamlinedFormat('string')).toBe(false);
      expect(isStreamlinedFormat(123)).toBe(false);
      expect(isStreamlinedFormat([])).toBe(false);
    });

    it('should return false for streamlinedData that is not an object', () => {
      const data = {
        streamlinedData: 'not an object',
        workflowOptions: {},
      };

      expect(isStreamlinedFormat(data)).toBe(false);
    });

    it('should return false for workflowOptions that is not an object', () => {
      const data = {
        streamlinedData: {},
        workflowOptions: 'not an object',
      };

      expect(isStreamlinedFormat(data)).toBe(false);
    });
  });
});
