/**
 * Comprehensive EU Phone Number Support Tests
 * Tests all major EU countries with local and international formats
 */

import { formatPhoneToE164 } from '../../../src/utils/contactHelpers';
import { formatEUPhone, detectCountryFromLocal, detectPhoneCountry } from '../../../src/utils/euPhoneFormats';

describe('Enhanced EU Phone Number Support', () => {

  describe('Country Detection', () => {
    it('should detect countries from international format', () => {
      const testCases = [
        { phone: '+41441234567', expected: 'CH' },
        { phone: '+49301234567', expected: 'DE' },
        { phone: '+33142345678', expected: 'FR' },
        { phone: '+390612345678', expected: 'IT' },
        { phone: '+34911234567', expected: 'ES' },
        { phone: '+31201234567', expected: 'NL' },
        { phone: '+442071234567', expected: 'GB' },
      ];

      testCases.forEach(({ phone, expected }) => {
        const result = detectPhoneCountry(phone);
        expect(result).toBe(expected);
      });
    });

    it('should detect countries from local format', () => {
      const testCases = [
        { phone: '044 123 45 67', expected: 'CH' },
        { phone: '030 12345678', expected: 'DE' },
        { phone: '01 42 34 56 78', expected: 'FR' },
        { phone: '06 12345678', expected: 'IT' },
        { phone: '91 123 45 67', expected: 'ES' },
        { phone: '020 1234567', expected: 'NL' },
        { phone: '020 7123 4567', expected: 'GB' },
      ];

      testCases.forEach(({ phone, expected }) => {
        const cleaned = phone.replace(/[^\d+]/g, '');
        const result = detectCountryFromLocal(cleaned);
        expect(result).toBe(expected);
      });
    });
  });

  describe('Switzerland (+41)', () => {
    it('should format Swiss phone numbers correctly', () => {
      const testCases = [
        {
          input: '+41 44 123 45 67',
          expectedFormatted: '+41441234567',
          expectedDisplay: '+41 44 123 45 67',
          expectedCountry: 'CH',
          expectedType: 'landline'
        },
        {
          input: '044 123 45 67',
          expectedFormatted: '+41441234567',
          expectedDisplay: '+41 44 123 45 67',
          expectedCountry: 'CH',
          expectedType: 'landline'
        },
        {
          input: '+41 79 123 45 67',
          expectedFormatted: '+41791234567',
          expectedDisplay: '+41 79 123 45 67',
          expectedCountry: 'CH',
          expectedType: 'mobile'
        },
        {
          input: '079 123 45 67',
          expectedFormatted: '+41791234567',
          expectedDisplay: '+41 79 123 45 67',
          expectedCountry: 'CH',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'CH');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('Germany (+49)', () => {
    it('should format German phone numbers correctly', () => {
      const testCases = [
        {
          input: '+49 30 12345678',
          expectedFormatted: '+493012345678',
          expectedDisplay: '+49 30 1234 5678',
          expectedCountry: 'DE',
          expectedType: 'landline'
        },
        {
          input: '030 12345678',
          expectedFormatted: '+493012345678',
          expectedDisplay: '+49 30 1234 5678',
          expectedCountry: 'DE',
          expectedType: 'landline'
        },
        {
          input: '+49 170 1234567',
          expectedFormatted: '+491701234567',
          expectedDisplay: '+49 170 123 4567',
          expectedCountry: 'DE',
          expectedType: 'mobile'
        },
        {
          input: '0170 1234567',
          expectedFormatted: '+491701234567',
          expectedDisplay: '+49 170 123 4567',
          expectedCountry: 'DE',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'DE');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('France (+33)', () => {
    it('should format French phone numbers correctly', () => {
      const testCases = [
        {
          input: '+33 1 42 34 56 78',
          expectedFormatted: '+33142345678',
          expectedDisplay: '+33 1 42 34 56 78',
          expectedCountry: 'FR',
          expectedType: 'landline'
        },
        {
          input: '01 42 34 56 78',
          expectedFormatted: '+33142345678',
          expectedDisplay: '+33 1 42 34 56 78',
          expectedCountry: 'FR',
          expectedType: 'landline'
        },
        {
          input: '+33 6 12 34 56 78',
          expectedFormatted: '+33612345678',
          expectedDisplay: '+33 6 12 34 56 78',
          expectedCountry: 'FR',
          expectedType: 'mobile'
        },
        {
          input: '06 12 34 56 78',
          expectedFormatted: '+33612345678',
          expectedDisplay: '+33 6 12 34 56 78',
          expectedCountry: 'FR',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'FR');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('Italy (+39)', () => {
    it('should format Italian phone numbers correctly', () => {
      const testCases = [
        {
          input: '+39 06 12345678',
          expectedFormatted: '+390612345678',
          expectedDisplay: '+39 06 12345678',
          expectedCountry: 'IT',
          expectedType: 'landline'
        },
        {
          input: '06 12345678',
          expectedFormatted: '+390612345678',
          expectedDisplay: '+39 06 12345678',
          expectedCountry: 'IT',
          expectedType: 'landline'
        },
        {
          input: '+39 339 1234567',
          expectedFormatted: '+393391234567',
          expectedDisplay: '+39 3391234567',
          expectedCountry: 'IT',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'IT');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('Spain (+34)', () => {
    it('should format Spanish phone numbers correctly', () => {
      const testCases = [
        {
          input: '+34 91 123 45 67',
          expectedFormatted: '+34911234567',
          expectedDisplay: '+34 911 234 567',
          expectedCountry: 'ES',
          expectedType: 'landline'
        },
        {
          input: '91 123 45 67',
          expectedFormatted: '+34911234567',
          expectedDisplay: '+34 911 234 567',
          expectedCountry: 'ES',
          expectedType: 'landline'
        },
        {
          input: '+34 600 123 456',
          expectedFormatted: '+34600123456',
          expectedDisplay: '+34 600 123 456',
          expectedCountry: 'ES',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'ES');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('Netherlands (+31)', () => {
    it('should format Dutch phone numbers correctly', () => {
      const testCases = [
        {
          input: '+31 20 123 4567',
          expectedFormatted: '+31201234567',
          expectedDisplay: '+31 20 123 4567',
          expectedCountry: 'NL',
          expectedType: 'landline'
        },
        {
          input: '020 1234567',
          expectedFormatted: '+31201234567',
          expectedDisplay: '+31 20 123 4567',
          expectedCountry: 'NL',
          expectedType: 'landline'
        },
        {
          input: '+31 6 1234 5678',
          expectedFormatted: '+31612345678',
          expectedDisplay: '+31 6 1234 5678',
          expectedCountry: 'NL',
          expectedType: 'mobile'
        },
        {
          input: '06 12345678',
          expectedFormatted: '+31612345678',
          expectedDisplay: '+31 6 1234 5678',
          expectedCountry: 'NL',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'NL');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('United Kingdom (+44)', () => {
    it('should format UK phone numbers correctly', () => {
      const testCases = [
        {
          input: '+44 20 7946 0958',
          expectedFormatted: '+442079460958',
          expectedDisplay: '+44 20 7946 0958',
          expectedCountry: 'GB',
          expectedType: 'landline'
        },
        {
          input: '020 7946 0958',
          expectedFormatted: '+442079460958',
          expectedDisplay: '+44 20 7946 0958',
          expectedCountry: 'GB',
          expectedType: 'landline'
        },
        {
          input: '+44 7700 900123',
          expectedFormatted: '+447700900123',
          expectedDisplay: '+44 7700 900123',
          expectedCountry: 'GB',
          expectedType: 'mobile'
        }
      ];

      testCases.forEach(({ input, expectedFormatted, expectedDisplay, expectedCountry, expectedType }) => {
        const result = formatPhoneToE164(input, 'GB');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(expectedFormatted);
        expect(result.displayFormat).toBe(expectedDisplay);
        expect(result.country).toBe(expectedCountry);
        expect(result.type).toBe(expectedType);
      });
    });
  });

  describe('Mixed Formats and Edge Cases', () => {
    it('should handle various punctuation and spacing', () => {
      const testCases = [
        '+41-44-123-45-67',
        '+41.44.123.45.67',
        '+41 (44) 123 45 67',
        '0041 44 123 45 67',
        '044/123/45/67'
      ];

      testCases.forEach(input => {
        const result = formatPhoneToE164(input, 'CH');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted?.startsWith('+41')).toBe(true);
        expect(result.country).toBe('CH');
      });
    });

    it('should auto-detect country from local format', () => {
      const testCases = [
        { input: '044 123 45 67', expectedCountry: 'CH' },   // Swiss Zurich
        { input: '030 12345678', expectedCountry: 'DE' },    // German Berlin
        { input: '01 42 34 56 78', expectedCountry: 'FR' },  // French Paris
        { input: '020 1234567', expectedCountry: 'NL' },     // Dutch Amsterdam
      ];

      testCases.forEach(({ input, expectedCountry }) => {
        // Use 'US' as default to test auto-detection
        const result = formatPhoneToE164(input, 'US');
        
        expect(result.isValid).toBe(true);
        expect(result.country).toBe(expectedCountry);
      });
    });

    it('should fallback to US format for non-EU numbers', () => {
      const usNumbers = [
        '(555) 123-4567',
        '555-123-4567',
        '+1 555 123 4567'
      ];

      usNumbers.forEach(input => {
        const result = formatPhoneToE164(input, 'US');
        
        expect(result.isValid).toBe(true);
        expect(result.formatted?.startsWith('+1')).toBe(true);
        expect(result.country).toBe('US');
      });
    });

    it('should handle invalid phone numbers gracefully', () => {
      const invalidNumbers = [
        '123',
        'abc-def-ghij',
        '+999 123 456',
        '',
        '00000000000000000'  // Too long
      ];

      invalidNumbers.forEach(input => {
        const result = formatPhoneToE164(input);
        expect(result.isValid).toBe(false);
      });
    });
  });

  describe('Performance and Validation', () => {
    it('should process phone numbers quickly', () => {
      const testNumbers = [
        '+41 44 123 45 67',
        '+49 30 12345678',
        '+33 1 42 34 56 78',
        '+39 06 12345678',
        '+34 91 123 45 67',
        '+31 20 123 4567',
        '+44 20 7946 0958'
      ];

      const startTime = Date.now();
      
      testNumbers.forEach(phone => {
        const result = formatPhoneToE164(phone);
        expect(result.isValid).toBe(true);
      });
      
      const endTime = Date.now();
      expect(endTime - startTime).toBeLessThan(50); // Should complete under 50ms
    });

    it('should validate E.164 format requirements', () => {
      const validE164Numbers = [
        '+41441234567',
        '+493012345678',
        '+33142345678',
        '+390612345678'
      ];

      validE164Numbers.forEach(phone => {
        const result = formatPhoneToE164(phone);
        
        expect(result.isValid).toBe(true);
        expect(result.formatted).toMatch(/^\+\d{10,15}$/);
        expect(result.formatted?.length).toBeGreaterThanOrEqual(10);
        expect(result.formatted?.length).toBeLessThanOrEqual(15);
      });
    });
  });
});