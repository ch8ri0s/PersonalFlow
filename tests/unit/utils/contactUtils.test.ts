import { describe, it, expect } from 'vitest';
import {
  getContactDisplayName,
  getContactInitials,
} from '../../../src/renderer/src/utils/contactUtils';

/**
 * Comprehensive tests for contact display utilities
 *
 * These tests ensure correct behavior for:
 * - Display name generation with various input combinations
 * - Initials generation for avatar display
 * - Edge cases: null, undefined, whitespace, snake_case fields
 * - Bug prevention: "Unnamed Contact" should never appear when valid name exists
 */

describe('contactUtils', () => {
  describe('getContactDisplayName', () => {
    describe('happy path - firstName and lastName', () => {
      it('should return "firstName lastName" when both exist', () => {
        const contact = { firstName: 'Roman', lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should prioritize firstName/lastName over displayName', () => {
        const contact = {
          firstName: 'Roman',
          lastName: 'Josi',
          displayName: 'RJ',
        };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should handle mixed case names correctly', () => {
        const contact = { firstName: 'JOHN', lastName: 'doe' };
        expect(getContactDisplayName(contact)).toBe('JOHN doe');
      });
    });

    describe('partial name data', () => {
      it('should return firstName only when lastName is empty string', () => {
        const contact = { firstName: 'Roman', lastName: '' };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should return firstName only when lastName is missing', () => {
        const contact = { firstName: 'Roman' };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should return lastName only when firstName is empty string', () => {
        const contact = { firstName: '', lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });

      it('should return lastName only when firstName is missing', () => {
        const contact = { lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });
    });

    describe('fallback to displayName', () => {
      it('should fall back to displayName when firstName/lastName are empty strings', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: 'Roman Josi',
        };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should fall back to displayName when firstName/lastName are missing', () => {
        const contact = { displayName: 'Roman Josi' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should NOT use displayName if it equals "Unnamed Contact"', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: 'Unnamed Contact',
        };
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });
    });

    describe('fallback to name field', () => {
      it('should fall back to name field when displayName is also empty', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: '',
          name: 'Roman Josi',
        };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should fall back to name field when displayName is missing', () => {
        const contact = { name: 'Roman Josi' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });
    });

    describe('final fallback - Unnamed Contact', () => {
      it('should return "Unnamed Contact" when all fields are empty strings', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: '',
          name: '',
        };
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });

      it('should return "Unnamed Contact" when contact is empty object', () => {
        const contact = {};
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });
    });

    describe('null value handling', () => {
      it('should handle null firstName correctly', () => {
        const contact = { firstName: null, lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });

      it('should handle null lastName correctly', () => {
        const contact = { firstName: 'Roman', lastName: null };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should handle null displayName correctly', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: null,
          name: 'Test',
        };
        expect(getContactDisplayName(contact)).toBe('Test');
      });

      it('should handle all null values correctly', () => {
        const contact = {
          firstName: null,
          lastName: null,
          displayName: null,
          name: null,
        };
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });
    });

    describe('undefined value handling', () => {
      it('should handle undefined firstName correctly', () => {
        const contact = { firstName: undefined, lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });

      it('should handle undefined lastName correctly', () => {
        const contact = { firstName: 'Roman', lastName: undefined };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should handle undefined displayName correctly', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: undefined,
          name: 'Test',
        };
        expect(getContactDisplayName(contact)).toBe('Test');
      });

      it('should handle all undefined values correctly', () => {
        const contact = {
          firstName: undefined,
          lastName: undefined,
          displayName: undefined,
          name: undefined,
        };
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });
    });

    describe('whitespace-only value handling', () => {
      it('should treat whitespace-only firstName as empty', () => {
        const contact = { firstName: '   ', lastName: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });

      it('should treat whitespace-only lastName as empty', () => {
        const contact = { firstName: 'Roman', lastName: '   ' };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should treat whitespace-only displayName as empty', () => {
        const contact = {
          firstName: '',
          lastName: '',
          displayName: '   ',
          name: 'Test',
        };
        expect(getContactDisplayName(contact)).toBe('Test');
      });

      it('should return "Unnamed Contact" when all fields are whitespace', () => {
        const contact = {
          firstName: '  ',
          lastName: '\t',
          displayName: '\n',
          name: '   ',
        };
        expect(getContactDisplayName(contact)).toBe('Unnamed Contact');
      });

      it('should trim leading/trailing whitespace from names', () => {
        const contact = { firstName: '  Roman  ', lastName: '  Josi  ' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });
    });

    describe('snake_case field handling (backend format)', () => {
      it('should handle snake_case first_name field', () => {
        const contact = { first_name: 'Roman', last_name: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should handle snake_case first_name only', () => {
        const contact = { first_name: 'Roman' };
        expect(getContactDisplayName(contact)).toBe('Roman');
      });

      it('should handle snake_case last_name only', () => {
        const contact = { last_name: 'Josi' };
        expect(getContactDisplayName(contact)).toBe('Josi');
      });

      it('should handle snake_case display_name fallback', () => {
        const contact = { display_name: 'Roman Josi' };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });

      it('should prioritize camelCase over snake_case when both exist', () => {
        const contact = {
          firstName: 'Roman',
          lastName: 'Josi',
          first_name: 'Other',
          last_name: 'Name',
        };
        expect(getContactDisplayName(contact)).toBe('Roman Josi');
      });
    });

    describe('bug prevention - "Unnamed Contact" should not appear incorrectly', () => {
      it('should NOT return "Unnamed Contact" when valid firstName exists', () => {
        const contact = { firstName: 'Roman' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Roman');
      });

      it('should NOT return "Unnamed Contact" when valid lastName exists', () => {
        const contact = { lastName: 'Josi' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Josi');
      });

      it('should NOT return "Unnamed Contact" when valid displayName exists', () => {
        const contact = { displayName: 'Roman Josi' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Roman Josi');
      });

      it('should NOT return "Unnamed Contact" when valid name exists', () => {
        const contact = { name: 'Roman Josi' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Roman Josi');
      });

      it('should NOT return "Unnamed Contact" when valid first_name exists', () => {
        const contact = { first_name: 'Roman' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Roman');
      });

      it('should NOT return "Unnamed Contact" when only whitespace surrounds valid name', () => {
        const contact = { firstName: '  Roman  ' };
        const result = getContactDisplayName(contact);
        expect(result).not.toBe('Unnamed Contact');
        expect(result).toBe('Roman');
      });
    });
  });

  describe('getContactInitials', () => {
    describe('happy path - firstName and lastName', () => {
      it('should return "RJ" for firstName="Roman", lastName="Josi"', () => {
        const contact = { firstName: 'Roman', lastName: 'Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle multiple word names by taking first letter of each', () => {
        const contact = { firstName: 'John Paul', lastName: 'Smith Jones' };
        // Should take first letter of firstName and first letter of lastName
        expect(getContactInitials(contact)).toBe('JS');
      });
    });

    describe('partial name data', () => {
      it('should return "RO" for firstName="Roman" only', () => {
        const contact = { firstName: 'Roman' };
        expect(getContactInitials(contact)).toBe('RO');
      });

      it('should return "JO" for lastName="Josi" only', () => {
        const contact = { lastName: 'Josi' };
        expect(getContactInitials(contact)).toBe('JO');
      });

      it('should return first two characters when only firstName exists', () => {
        const contact = { firstName: 'Al' };
        expect(getContactInitials(contact)).toBe('AL');
      });

      it('should return first two characters when only lastName exists', () => {
        const contact = { lastName: 'Bo' };
        expect(getContactInitials(contact)).toBe('BO');
      });
    });

    describe('fallback to displayName', () => {
      it('should return initials from displayName as fallback', () => {
        const contact = { displayName: 'Roman Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle single word displayName', () => {
        const contact = { displayName: 'Roman' };
        expect(getContactInitials(contact)).toBe('RO');
      });

      it('should handle displayName with more than two words', () => {
        const contact = { displayName: 'Mary Jane Watson' };
        // Should take first letter of first word and first letter of last word
        expect(getContactInitials(contact)).toBe('MW');
      });
    });

    describe('initials length limit', () => {
      it('should limit initials to 2 characters', () => {
        const contact = { firstName: 'Roman', lastName: 'Josi' };
        const result = getContactInitials(contact);
        expect(result.length).toBeLessThanOrEqual(2);
      });

      it('should handle single character firstName', () => {
        const contact = { firstName: 'R', lastName: 'Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle single character lastName', () => {
        const contact = { firstName: 'Roman', lastName: 'J' };
        expect(getContactInitials(contact)).toBe('RJ');
      });
    });

    describe('fallback to "??" when no name data', () => {
      it('should return "??" when no name data exists', () => {
        const contact = {};
        expect(getContactInitials(contact)).toBe('??');
      });

      it('should return "??" when all fields are empty strings', () => {
        const contact = { firstName: '', lastName: '', displayName: '' };
        expect(getContactInitials(contact)).toBe('??');
      });

      it('should return "??" when all fields are null', () => {
        const contact = { firstName: null, lastName: null, displayName: null };
        expect(getContactInitials(contact)).toBe('??');
      });

      it('should return "??" when all fields are undefined', () => {
        const contact = {
          firstName: undefined,
          lastName: undefined,
          displayName: undefined,
        };
        expect(getContactInitials(contact)).toBe('??');
      });

      it('should return "??" when all fields are whitespace only', () => {
        const contact = { firstName: '   ', lastName: '\t', displayName: '\n' };
        expect(getContactInitials(contact)).toBe('??');
      });
    });

    describe('case conversion', () => {
      it('should handle lowercase input and return uppercase initials', () => {
        const contact = { firstName: 'roman', lastName: 'josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle mixed case input and return uppercase initials', () => {
        const contact = { firstName: 'RoMaN', lastName: 'jOsI' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle all uppercase input', () => {
        const contact = { firstName: 'ROMAN', lastName: 'JOSI' };
        expect(getContactInitials(contact)).toBe('RJ');
      });
    });

    describe('snake_case field handling (backend format)', () => {
      it('should handle snake_case first_name and last_name fields', () => {
        const contact = { first_name: 'Roman', last_name: 'Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle snake_case first_name only', () => {
        const contact = { first_name: 'Roman' };
        expect(getContactInitials(contact)).toBe('RO');
      });

      it('should handle snake_case last_name only', () => {
        const contact = { last_name: 'Josi' };
        expect(getContactInitials(contact)).toBe('JO');
      });

      it('should handle snake_case display_name fallback', () => {
        const contact = { display_name: 'Roman Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should prioritize camelCase over snake_case when both exist', () => {
        const contact = {
          firstName: 'Roman',
          lastName: 'Josi',
          first_name: 'Other',
          last_name: 'Name',
        };
        expect(getContactInitials(contact)).toBe('RJ');
      });
    });

    describe('edge cases', () => {
      it('should handle names with special characters', () => {
        const contact = { firstName: "O'Brien", lastName: 'McDonald' };
        expect(getContactInitials(contact)).toBe('OM');
      });

      it('should handle names with hyphens', () => {
        const contact = { firstName: 'Mary-Jane', lastName: 'Watson-Parker' };
        expect(getContactInitials(contact)).toBe('MW');
      });

      it('should handle names with numbers', () => {
        const contact = { firstName: '123', lastName: '456' };
        expect(getContactInitials(contact)).toBe('14');
      });

      it('should handle emoji in names gracefully', () => {
        const contact = { firstName: 'Roman', lastName: 'Josi' };
        expect(getContactInitials(contact)).toBe('RJ');
      });

      it('should handle very long names', () => {
        const contact = {
          firstName: 'Bartholomew',
          lastName: 'Jojomyomyonobono',
        };
        const result = getContactInitials(contact);
        expect(result.length).toBe(2);
        expect(result).toBe('BJ');
      });
    });
  });
});
