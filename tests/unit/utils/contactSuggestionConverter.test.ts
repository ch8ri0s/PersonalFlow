import { describe, it, expect } from 'vitest';
import { convertSuggestionToStreamlinedData, convertStreamlinedDataToLegacyFormat } from '../../../src/renderer/src/utils/contactSuggestionConverter';
import type { ContactSuggestion } from '../../../src/types/shared/ContactSuggestion';
import type { StreamlinedContactData } from '../../../src/renderer/src/components/contact/StreamlinedContactModal';

describe('contactSuggestionConverter', () => {
  describe('convertSuggestionToStreamlinedData', () => {
    const mockSuggestion: ContactSuggestion = {
      id: 'test-123',
      name: 'John Doe',
      email: 'john@example.com',
      frequency: 5,
      lastContact: new Date('2024-01-15'),
      source: 'gmail',
      additionalData: {
        company: 'Tech Corp',
        title: 'Software Engineer',
        phone: '+1234567890',
        suggestedFirstName: 'John',
        suggestedLastName: 'Doe'
      }
    };

    it('converts complete suggestion data correctly', () => {
      const result = convertSuggestionToStreamlinedData(mockSuggestion);

      expect(result).toEqual({
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Software Engineer',
        company: 'Tech Corp',
        notes: 'Gmail contact suggestion - 5 interactions, last contact: 1/15/2024',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true }],
        linkedinUrl: undefined
      });
    });

    it('handles minimal suggestion data', () => {
      const minimalSuggestion: ContactSuggestion = {
        id: 'test-456',
        name: 'Jane Smith',
        email: 'jane@example.com',
        frequency: 2,
        lastContact: new Date('2024-02-01'),
        source: 'gmail'
      };

      const result = convertSuggestionToStreamlinedData(minimalSuggestion);

      expect(result).toEqual({
        firstName: 'Jane',
        lastName: 'Smith',
        jobTitle: '',
        company: '',
        notes: 'Gmail contact suggestion - 2 interactions, last contact: 2/1/2024',
        emails: [{ value: 'jane@example.com', isPrimary: true }],
        phones: [],
        linkedinUrl: undefined
      });
    });

    it('handles single name correctly', () => {
      const singleNameSuggestion: ContactSuggestion = {
        id: 'test-789',
        name: 'Madonna',
        email: 'madonna@example.com',
        frequency: 1,
        lastContact: new Date('2024-03-01'),
        source: 'gmail'
      };

      const result = convertSuggestionToStreamlinedData(singleNameSuggestion);

      expect(result.firstName).toBe('Madonna');
      expect(result.lastName).toBe('');
    });

    it('handles multi-part last names', () => {
      const complexNameSuggestion: ContactSuggestion = {
        id: 'test-complex',
        name: 'Jean-Luc van der Berg',
        email: 'jeanluc@example.com',
        frequency: 3,
        lastContact: new Date('2024-03-15'),
        source: 'gmail'
      };

      const result = convertSuggestionToStreamlinedData(complexNameSuggestion);

      expect(result.firstName).toBe('Jean-Luc');
      expect(result.lastName).toBe('van der Berg');
    });

    it('prefers additionalData names over parsed names', () => {
      const suggestionWithAdditionalNames: ContactSuggestion = {
        id: 'test-additional',
        name: 'J. Doe',
        email: 'j.doe@example.com',
        frequency: 4,
        lastContact: new Date('2024-04-01'),
        source: 'gmail',
        additionalData: {
          suggestedFirstName: 'Jonathan',
          suggestedLastName: 'Doe-Smith'
        }
      };

      const result = convertSuggestionToStreamlinedData(suggestionWithAdditionalNames);

      expect(result.firstName).toBe('Jonathan');
      expect(result.lastName).toBe('Doe-Smith');
    });

    it('handles empty email correctly', () => {
      const noEmailSuggestion: ContactSuggestion = {
        id: 'test-no-email',
        name: 'No Email Person',
        email: '',
        frequency: 1,
        lastContact: new Date('2024-05-01'),
        source: 'calendar'
      };

      const result = convertSuggestionToStreamlinedData(noEmailSuggestion);

      expect(result.emails).toEqual([]);
    });

    it('handles missing phone correctly', () => {
      const noPhoneSuggestion: ContactSuggestion = {
        id: 'test-no-phone',
        name: 'No Phone Person',
        email: 'nophone@example.com',
        frequency: 1,
        lastContact: new Date('2024-06-01'),
        source: 'gmail',
        additionalData: {
          company: 'Phone-Free Corp'
        }
      };

      const result = convertSuggestionToStreamlinedData(noPhoneSuggestion);

      expect(result.phones).toEqual([]);
      expect(result.company).toBe('Phone-Free Corp');
    });
  });

  describe('convertStreamlinedDataToLegacyFormat', () => {
    const mockStreamlinedData: StreamlinedContactData = {
      firstName: 'Alice',
      lastName: 'Johnson',
      jobTitle: 'Product Manager',
      company: 'Innovation Inc',
      notes: 'Met at conference',
      emails: [
        { value: 'alice@innovation.com', isPrimary: true },
        { value: 'alice.personal@gmail.com', isPrimary: false }
      ],
      phones: [
        { value: '+1555123456', isPrimary: true, type: 'work' },
        { value: '+1555654321', isPrimary: false, type: 'mobile' }
      ],
      linkedinUrl: 'https://linkedin.com/in/alicejohnson'
    };

    it('converts streamlined data to legacy format correctly', () => {
      const result = convertStreamlinedDataToLegacyFormat(mockStreamlinedData);

      expect(result).toEqual({
        first_name: 'Alice',
        last_name: 'Johnson',
        job_title: 'Product Manager',
        company: 'Innovation Inc',
        notes: 'Met at conference',
        email: 'alice@innovation.com', // Primary email
        phone: '+1555123456', // Primary phone
        linkedin: 'https://linkedin.com/in/alicejohnson',
        emails: mockStreamlinedData.emails,
        phones: mockStreamlinedData.phones
      });
    });

    it('handles minimal streamlined data', () => {
      const minimalData: StreamlinedContactData = {
        firstName: 'Bob',
        lastName: 'Smith'
      };

      const result = convertStreamlinedDataToLegacyFormat(minimalData);

      expect(result).toEqual({
        first_name: 'Bob',
        last_name: 'Smith',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        email: undefined,
        phone: undefined,
        linkedin: undefined,
        emails: undefined,
        phones: undefined
      });
    });

    it('selects first email when no primary email exists', () => {
      const noPrimaryData: StreamlinedContactData = {
        firstName: 'Charlie',
        lastName: 'Brown',
        emails: [
          { value: 'charlie1@example.com', isPrimary: false },
          { value: 'charlie2@example.com', isPrimary: false }
        ]
      };

      const result = convertStreamlinedDataToLegacyFormat(noPrimaryData);

      expect(result.email).toBe('charlie1@example.com');
    });

    it('selects first phone when no primary phone exists', () => {
      const noPrimaryData: StreamlinedContactData = {
        firstName: 'Diana',
        lastName: 'Prince',
        phones: [
          { value: '+1555111111', isPrimary: false },
          { value: '+1555222222', isPrimary: false }
        ]
      };

      const result = convertStreamlinedDataToLegacyFormat(noPrimaryData);

      expect(result.phone).toBe('+1555111111');
    });

    it('handles empty arrays gracefully', () => {
      const emptyArraysData: StreamlinedContactData = {
        firstName: 'Eve',
        lastName: 'Wilson',
        emails: [],
        phones: []
      };

      const result = convertStreamlinedDataToLegacyFormat(emptyArraysData);

      expect(result.email).toBeUndefined();
      expect(result.phone).toBeUndefined();
      expect(result.emails).toEqual([]);
      expect(result.phones).toEqual([]);
    });
  });
});