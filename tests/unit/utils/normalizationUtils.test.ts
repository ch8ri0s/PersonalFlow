/**
 * Normalization Utilities Tests (TDD)
 *
 * Tests for entity deduplication normalization utilities
 * These tests are written BEFORE implementation to follow TDD methodology
 */

import { describe, it, expect } from 'vitest';
import {
  normalizePhone,
  normalizeDomain,
  normalizeCompanyName,
} from '../../../src/utils/normalizationUtils';
import { generateBlockingKeys } from '../../../src/utils/helpers/blockingKeys';

describe('normalizationUtils - TDD', () => {
  describe('normalizePhone', () => {
    it('should remove spaces from phone number', () => {
      expect(normalizePhone('555 123 4567')).toBe('5551234567');
    });

    it('should remove dashes from phone number', () => {
      expect(normalizePhone('555-123-4567')).toBe('5551234567');
    });

    it('should remove parentheses from phone number', () => {
      expect(normalizePhone('(555) 123-4567')).toBe('5551234567');
    });

    it('should remove dots from phone number', () => {
      expect(normalizePhone('555.123.4567')).toBe('5551234567');
    });

    it('should preserve US country code by default', () => {
      // CHANGED (2025-11-10): Default behavior now preserves country codes
      expect(normalizePhone('+1 555 123 4567')).toBe('15551234567');
      expect(normalizePhone('1 555 123 4567')).toBe('15551234567');
    });

    it('should strip US country code when explicitly configured', () => {
      // Use config to strip country code if needed
      const config = { stripCountryCode: true, countryCode: '1' };
      expect(normalizePhone('+1 555 123 4567', config)).toBe('5551234567');
      expect(normalizePhone('1 555 123 4567', config)).toBe('5551234567');
      // Already without country code
      expect(normalizePhone('555 123 4567', config)).toBe('5551234567');
    });

    it('should handle international formats', () => {
      expect(normalizePhone('+44 20 7123 4567')).toBe('442071234567');
    });

    it('should preserve Swiss phone numbers with country code', () => {
      expect(normalizePhone('+41 44 668 18 00')).toBe('41446681800');
      expect(normalizePhone('+41 79 123 45 67')).toBe('41791234567');
    });

    it('should preserve German phone numbers with country code', () => {
      expect(normalizePhone('+49 30 12345678')).toBe('493012345678');
      expect(normalizePhone('+49 151 12345678')).toBe('4915112345678');
    });

    it('should preserve French phone numbers with country code', () => {
      expect(normalizePhone('+33 1 42 86 82 00')).toBe('33142868200');
      expect(normalizePhone('+33 6 12 34 56 78')).toBe('33612345678');
    });

    it('should preserve Italian phone numbers with country code', () => {
      expect(normalizePhone('+39 06 1234 5678')).toBe('390612345678');
      expect(normalizePhone('+39 333 123 4567')).toBe('393331234567');
    });

    it('should preserve Spanish phone numbers with country code', () => {
      expect(normalizePhone('+34 91 123 45 67')).toBe('34911234567');
      expect(normalizePhone('+34 612 34 56 78')).toBe('34612345678');
    });

    it('should match Swiss phones regardless of format', () => {
      const phone1 = normalizePhone('+41 44 668 18 00');
      const phone2 = normalizePhone('0041 44 668 18 00');
      const phone3 = normalizePhone('41446681800');
      expect(phone1).toBe(phone2);
      expect(phone2).toBe(phone3);
    });

    it('should extract only digits', () => {
      expect(normalizePhone('Call: 555-123-4567 ext. 123')).toBe(
        '5551234567123'
      );
    });

    it('should handle empty string', () => {
      expect(normalizePhone('')).toBe('');
    });

    it('should handle phone with only special characters', () => {
      expect(normalizePhone('()- .')).toBe('');
    });

    it('should preserve leading zeros', () => {
      expect(normalizePhone('0555-123-4567')).toBe('05551234567');
    });
  });

  describe('normalizeDomain', () => {
    it('should convert domain to lowercase', () => {
      expect(normalizeDomain('Apple.COM')).toBe('apple.com');
    });

    it('should remove www prefix', () => {
      expect(normalizeDomain('www.apple.com')).toBe('apple.com');
    });

    it('should remove https protocol', () => {
      expect(normalizeDomain('https://apple.com')).toBe('apple.com');
    });

    it('should remove http protocol', () => {
      expect(normalizeDomain('http://apple.com')).toBe('apple.com');
    });

    it('should remove trailing slash', () => {
      expect(normalizeDomain('apple.com/')).toBe('apple.com');
    });

    it('should remove www and protocol together', () => {
      expect(normalizeDomain('https://www.apple.com')).toBe('apple.com');
    });

    it('should preserve subdomains', () => {
      expect(normalizeDomain('mail.google.com')).toBe('mail.google.com');
    });

    it('should handle complex URLs', () => {
      expect(normalizeDomain('https://www.example.com/path?query=1')).toBe(
        'example.com'
      );
    });

    it('should handle empty string', () => {
      expect(normalizeDomain('')).toBe('');
    });

    it('should handle domain with port', () => {
      expect(normalizeDomain('example.com:8080')).toBe('example.com');
    });

    it('should remove multiple trailing slashes', () => {
      expect(normalizeDomain('apple.com///')).toBe('apple.com');
    });
  });

  describe('normalizeCompanyName', () => {
    it('should strip Inc. suffix', () => {
      expect(normalizeCompanyName('Apple Inc.')).toBe('apple');
    });

    it('should strip Corp suffix', () => {
      expect(normalizeCompanyName('Microsoft Corp')).toBe('microsoft');
    });

    it('should strip Corporation suffix', () => {
      expect(normalizeCompanyName('Microsoft Corporation')).toBe('microsoft');
    });

    it('should strip LLC suffix', () => {
      expect(normalizeCompanyName('Acme LLC')).toBe('acme');
    });

    it('should strip Ltd suffix', () => {
      expect(normalizeCompanyName('Acme Ltd')).toBe('acme');
    });

    it('should strip Co. suffix', () => {
      expect(normalizeCompanyName('Acme Co.')).toBe('acme');
    });

    it('should strip Company suffix', () => {
      expect(normalizeCompanyName('Acme Company')).toBe('acme');
    });

    it('should handle multiple spaces', () => {
      expect(normalizeCompanyName('Apple   Inc.')).toBe('apple');
    });

    it('should be case insensitive for suffixes', () => {
      expect(normalizeCompanyName('Apple INC.')).toBe('apple');
    });

    it('should trim whitespace', () => {
      expect(normalizeCompanyName('  Apple Inc.  ')).toBe('apple');
    });

    it('should handle comma before suffix', () => {
      expect(normalizeCompanyName('Apple, Inc.')).toBe('apple');
    });

    it('should handle periods in suffix', () => {
      expect(normalizeCompanyName('Apple Inc')).toBe('apple');
    });

    it('should preserve company name when no suffix', () => {
      expect(normalizeCompanyName('Apple')).toBe('apple');
    });

    it('should handle multiple suffixes', () => {
      expect(normalizeCompanyName('Apple Computer Inc. Corp.')).toBe(
        'apple computer'
      );
    });

    it('should handle empty string', () => {
      expect(normalizeCompanyName('')).toBe('');
    });

    it('should normalize to lowercase', () => {
      expect(normalizeCompanyName('APPLE INC.')).toBe('apple');
    });

    it('should handle ampersand variations', () => {
      expect(normalizeCompanyName('Johnson & Johnson Inc.')).toBe(
        'johnson & johnson'
      );
    });

    it('should strip Swiss/German legal suffixes (GmbH, AG)', () => {
      expect(normalizeCompanyName('Nestlé AG')).toBe('nestlé');
      expect(normalizeCompanyName('Siemens GmbH')).toBe('siemens');
      expect(normalizeCompanyName('Bosch GmbH & Co. KG')).toBe('bosch');
    });

    it('should strip French legal suffixes (SA, SARL, SAS)', () => {
      expect(normalizeCompanyName('Renault SA')).toBe('renault');
      expect(normalizeCompanyName('Bistro SARL')).toBe('bistro');
      expect(normalizeCompanyName('Tech Startup SAS')).toBe('tech startup');
    });

    it('should strip Italian legal suffixes (S.r.l., S.p.A.)', () => {
      expect(normalizeCompanyName('Ferrari S.p.A.')).toBe('ferrari');
      expect(normalizeCompanyName('Pasta Maker S.r.l.')).toBe('pasta maker');
    });

    it('should strip Dutch legal suffixes (B.V., N.V.)', () => {
      expect(normalizeCompanyName('Shell N.V.')).toBe('shell');
      expect(normalizeCompanyName('Booking B.V.')).toBe('booking');
    });

    it('should strip Spanish legal suffix (S.L.)', () => {
      expect(normalizeCompanyName('Zara S.L.')).toBe('zara');
    });

    it('should strip European suffixes with comma prefix', () => {
      expect(normalizeCompanyName('Nestlé, AG')).toBe('nestlé');
      expect(normalizeCompanyName('Siemens, GmbH')).toBe('siemens');
    });

    it('should strip leading "The" prefix', () => {
      expect(normalizeCompanyName('The Walt Disney Company')).toBe(
        'walt disney'
      );
      expect(normalizeCompanyName('The New York Times')).toBe('new york times');
      expect(normalizeCompanyName('The Boeing Company')).toBe('boeing');
    });

    it('should strip "The" prefix case-insensitively', () => {
      expect(normalizeCompanyName('THE COCA-COLA COMPANY')).toBe('coca-cola');
      expect(normalizeCompanyName('the Home Depot Inc.')).toBe('home depot');
    });

    it('should NOT strip "The" when it is part of the company name', () => {
      // "Thermo" starts with "The" but should not be stripped
      expect(normalizeCompanyName('Thermo Fisher Scientific')).toBe(
        'thermo fisher scientific'
      );
      // "Theta" starts with "The" but is not "The " prefix
      expect(normalizeCompanyName('Theta Corp')).toBe('theta');
    });
  });

  describe('generateBlockingKeys', () => {
    describe('Contact blocking keys', () => {
      it('should generate email domain key', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('email_domain:example.com');
      });

      it('should generate phone area code key', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            phone: '+1-555-123-4567',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('phone_area:555');
      });

      it('should generate last name first letter key', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('lastname_initial:d');
      });

      it('should generate multiple keys for contact with all fields', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            phone: '555-123-4567',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys.length).toBeGreaterThanOrEqual(3);
        expect(keys).toContain('email_domain:example.com');
        expect(keys).toContain('phone_area:555');
        expect(keys).toContain('lastname_initial:d');
      });

      it('should handle contact with missing email', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).not.toContain('email_domain:');
        expect(keys.length).toBeGreaterThan(0);
      });

      it('should handle contact with missing phone', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).not.toContain('phone_area:');
      });

      // Regression for the Apple-import dedup gap: ContactHydrationService
      // populates properties.emails[]/.phones[] from has_email/has_phone
      // relations, but generateEmailBlockingKeys / generatePhoneBlockingKeys
      // previously only read the singular .email/.phone fields. So
      // Apple-imported contacts (which never have singular fields) lost
      // email_domain and phone_area blocking entirely — leaving only
      // lastname_initial, which destroys cross-domain blocking at scale.
      it('should generate email_domain key from properties.emails (hydrated array)', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'Olivier',
            last_name: 'Schaer',
            // No singular .email — only the hydrated array form.
            emails: [
              {
                address: 'olivier@personalflow.ai',
                is_primary: true,
                type: 'work',
              },
              { address: 'olivier@schaer.id', is_primary: false, type: 'home' },
            ],
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('email_domain:personalflow.ai');
        expect(keys).toContain('email_domain:schaer.id');
      });

      it('should generate phone_area key from properties.phones (hydrated array)', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'Olivier',
            last_name: 'Schaer',
            // No singular .phone — only the hydrated array.
            phones: [
              { number: '+1-480-287-2334', is_primary: true, type: 'mobile' },
            ],
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('phone_area:480');
      });

      it('should deduplicate domains across singular and plural sources', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
            emails: [
              { address: 'john@example.com', is_primary: true },
              { address: 'john@other.com', is_primary: false },
            ],
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        // example.com appears once in both sources — must not duplicate.
        const exampleHits = keys.filter(
          (k) => k === 'email_domain:example.com'
        ).length;
        expect(exampleHits).toBe(1);
        expect(keys).toContain('email_domain:other.com');
      });

      it('should tolerate legacy { value: ... } and string-only entries in plural arrays', () => {
        const contact = {
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            emails: [{ value: 'a@legacy.com', isPrimary: true }, 'b@plain.com'],
            phones: [{ value: '+1-555-123-9999', isPrimary: true }],
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        expect(keys).toContain('email_domain:legacy.com');
        expect(keys).toContain('email_domain:plain.com');
        expect(keys).toContain('phone_area:555');
      });
    });

    describe('Company blocking keys', () => {
      it('should generate domain TLD key', () => {
        const company = {
          type: 'Company',
          properties: {
            name: 'Apple Inc.',
            domain: 'apple.com',
          },
        };
        const keys = generateBlockingKeys(company, 'Company');
        expect(keys).toContain('domain_tld:com');
      });

      it('should generate company name first letter key', () => {
        const company = {
          type: 'Company',
          properties: {
            name: 'Apple Inc.',
          },
        };
        const keys = generateBlockingKeys(company, 'Company');
        expect(keys).toContain('name_initial:a');
      });

      it('should generate domain key', () => {
        const company = {
          type: 'Company',
          properties: {
            name: 'Apple Inc.',
            domain: 'apple.com',
          },
        };
        const keys = generateBlockingKeys(company, 'Company');
        expect(keys).toContain('domain:apple.com');
      });

      it('should generate multiple keys for company with all fields', () => {
        const company = {
          type: 'Company',
          properties: {
            name: 'Apple Inc.',
            domain: 'apple.com',
          },
        };
        const keys = generateBlockingKeys(company, 'Company');
        expect(keys.length).toBeGreaterThanOrEqual(3);
      });

      it('should handle company with missing domain', () => {
        const company = {
          type: 'Company',
          properties: {
            name: 'Apple Inc.',
          },
        };
        const keys = generateBlockingKeys(company, 'Company');
        expect(keys).not.toContain('domain:');
        expect(keys.length).toBeGreaterThan(0);
      });
    });

    describe('Edge cases', () => {
      it('should return empty array for unknown entity type', () => {
        const entity = {
          type: 'Unknown',
          properties: {},
        };
        const keys = generateBlockingKeys(entity, 'Unknown' as any);
        expect(keys).toEqual([]);
      });

      it('should handle entity with no properties', () => {
        const entity = {
          type: 'Contact',
          properties: {},
        };
        const keys = generateBlockingKeys(entity, 'Contact');
        expect(Array.isArray(keys)).toBe(true);
      });

      it('should handle entity with null properties', () => {
        const entity = {
          type: 'Contact',
          properties: null as any,
        };
        const keys = generateBlockingKeys(entity, 'Contact');
        expect(Array.isArray(keys)).toBe(true);
      });

      it('should lowercase all blocking keys', () => {
        const contact = {
          type: 'Contact',
          properties: {
            last_name: 'DOE',
            email: 'JOHN@EXAMPLE.COM',
          },
        };
        const keys = generateBlockingKeys(contact, 'Contact');
        keys.forEach((key) => {
          expect(key).toBe(key.toLowerCase());
        });
      });
    });
  });
});
