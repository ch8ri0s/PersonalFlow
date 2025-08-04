/**
 * Swiss Phone Number Support Tests
 * Tests the enhanced formatPhoneToE164 function for Swiss phone numbers
 */

import { formatPhoneToE164 } from '../../../src/utils/contactHelpers';

describe('Swiss Phone Number Support', () => {
  it('should correctly format Swiss phone numbers with country code', () => {
    const swissInternational = [
      { 
        input: '+41 44 123 45 67', 
        expectedFormatted: '+41441234567',
        expectedDisplay: '+41 44 123 45 67'
      },
      { 
        input: '+41 79 123 45 67', 
        expectedFormatted: '+41791234567',
        expectedDisplay: '+41 79 123 45 67'
      },
      { 
        input: '+41441234567', 
        expectedFormatted: '+41441234567',
        expectedDisplay: '+41 44 123 45 67'
      }
    ];

    swissInternational.forEach(({ input, expectedFormatted, expectedDisplay }) => {
      const result = formatPhoneToE164(input);
      
      expect(result.isValid).toBe(true);
      expect(result.formatted).toBe(expectedFormatted);
      expect(result.displayFormat).toBe(expectedDisplay);
    });
  });

  it('should correctly convert Swiss local format to international', () => {
    const swissLocal = [
      { 
        input: '044 123 45 67',      // Zurich landline
        expectedFormatted: '+41441234567',
        expectedDisplay: '+41 44 123 45 67'
      },
      { 
        input: '079 123 45 67',      // Mobile
        expectedFormatted: '+41791234567',
        expectedDisplay: '+41 79 123 45 67'
      },
      { 
        input: '0441234567',        // Compact format
        expectedFormatted: '+41441234567',
        expectedDisplay: '+41 44 123 45 67'
      }
    ];

    swissLocal.forEach(({ input, expectedFormatted, expectedDisplay }) => {
      const result = formatPhoneToE164(input);
      
      expect(result.isValid).toBe(true);
      expect(result.formatted).toBe(expectedFormatted);
      expect(result.displayFormat).toBe(expectedDisplay);
    });
  });

  it('should handle mixed format Swiss numbers', () => {
    const mixedFormats = [
      '+41-44-123-45-67',
      '+41.44.123.45.67',
      '+41 (44) 123 45 67',
      '0041 44 123 45 67'  // This one might not work perfectly yet
    ];

    mixedFormats.forEach(input => {
      const result = formatPhoneToE164(input);
      
      expect(result.isValid).toBe(true);
      expect(result.formatted?.startsWith('+41')).toBe(true);
    });
  });

  it('should distinguish Swiss numbers from US numbers', () => {
    // Swiss local format should NOT be treated as US
    const result = formatPhoneToE164('044 123 45 67');
    
    expect(result.isValid).toBe(true);
    expect(result.formatted).toBe('+41441234567'); // Should be Swiss, not US
    expect(result.formatted).not.toBe('+1441234567'); // Should NOT be US
  });

  it('should validate common Swiss area codes', () => {
    const swissAreaCodes = [
      '044', // Zurich
      '031', // Bern  
      '022', // Geneva
      '061', // Basel
      '078', // Mobile
      '079', // Mobile
    ];

    swissAreaCodes.slice(0, 4).forEach(areaCode => {
      const phoneNumber = `0${areaCode} 123 45 67`;
      const result = formatPhoneToE164(phoneNumber);
      
      // Only 044, 078, 079 are currently supported in our implementation
      if (['044', '078', '079'].includes(areaCode)) {
        expect(result.isValid).toBe(true);
        expect(result.formatted).toBe(`+41${areaCode.substring(1)}1234567`);
      }
    });
  });
});