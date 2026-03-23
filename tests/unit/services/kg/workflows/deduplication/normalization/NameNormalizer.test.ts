/**
 * NameNormalizer Unit Tests
 *
 * Tests for name normalization for deduplication.
 *
 * @see FR-028: Contact normalization - names
 */

import { describe, it, expect } from 'vitest';
import { NameNormalizer } from '../../../../../../../src/services/kg/workflows/deduplication/normalization/NameNormalizer';

describe('NameNormalizer', () => {
  const normalizer = new NameNormalizer();

  describe('Basic Normalization', () => {
    it('should lowercase names', () => {
      expect(normalizer.normalize('John SMITH')).toBe('john smith');
    });

    it('should trim whitespace', () => {
      expect(normalizer.normalize('  John Smith  ')).toBe('john smith');
    });

    it('should normalize multiple spaces', () => {
      expect(normalizer.normalize('John    Smith')).toBe('john smith');
    });

    it('should handle empty string', () => {
      expect(normalizer.normalize('')).toBe('');
    });

    it('should handle null/undefined', () => {
      expect(normalizer.normalize(null as unknown as string)).toBe('');
      expect(normalizer.normalize(undefined as unknown as string)).toBe('');
    });
  });

  describe('NFD Decomposition (FR-028)', () => {
    it('should normalize accented characters', () => {
      expect(normalizer.normalize('José')).toBe('jose');
      expect(normalizer.normalize('François')).toBe('francois');
      expect(normalizer.normalize('Zürich')).toBe('zurich');
    });

    it('should handle German umlauts', () => {
      expect(normalizer.normalize('Müller')).toBe('muller');
      expect(normalizer.normalize('Schäfer')).toBe('schafer');
      expect(normalizer.normalize('Böhm')).toBe('bohm');
    });

    it('should handle French accents', () => {
      expect(normalizer.normalize('René')).toBe('rene');
      expect(normalizer.normalize('Hélène')).toBe('helene');
      expect(normalizer.normalize('Noël')).toBe('noel');
    });

    it('should handle Italian accents', () => {
      expect(normalizer.normalize('Nicolò')).toBe('nicolo');
      expect(normalizer.normalize('Perché')).toBe('perche');
    });

    it('should handle Nordic characters', () => {
      expect(normalizer.normalize('Björk')).toBe('bjork');
      expect(normalizer.normalize('Øystein')).toBe('oystein');
      expect(normalizer.normalize('Åsa')).toBe('asa');
    });

    it('should handle Icelandic eth (ð) character', () => {
      expect(normalizer.normalize('Guðmundsdóttir')).toBe('gudmundsdottir');
      expect(normalizer.normalize('Sigurðsson')).toBe('sigurdsson');
    });

    it('should be configurable to disable NFD', () => {
      const noNFD = new NameNormalizer({ useNFD: false });
      expect(noNFD.normalize('José')).toBe('josé');
    });
  });

  describe('Title Stripping (FR-028)', () => {
    it('should strip Dr. title', () => {
      expect(normalizer.normalize('Dr. John Smith')).toBe('john smith');
      expect(normalizer.normalize('Dr John Smith')).toBe('john smith');
    });

    it('should strip Mr./Mrs./Ms. titles', () => {
      expect(normalizer.normalize('Mr. John Smith')).toBe('john smith');
      expect(normalizer.normalize('Mrs. Jane Smith')).toBe('jane smith');
      expect(normalizer.normalize('Ms. Jane Smith')).toBe('jane smith');
    });

    it('should strip Prof. title', () => {
      expect(normalizer.normalize('Prof. John Smith')).toBe('john smith');
      expect(normalizer.normalize('Professor John Smith')).toBe('john smith');
    });

    it('should strip Swiss/German titles', () => {
      expect(normalizer.normalize('Ing. Hans Müller')).toBe('hans muller');
      expect(normalizer.normalize('Lic. Maria Meier')).toBe('maria meier');
      expect(normalizer.normalize('Dipl.-Ing. Max Weber')).toBe('max weber');
    });

    it('should strip multiple titles', () => {
      expect(normalizer.normalize('Prof. Dr. John Smith')).toBe('john smith');
    });

    it('should handle title at end of name', () => {
      expect(normalizer.normalize('John Smith Jr.')).toBe('john smith');
      expect(normalizer.normalize('John Smith Sr.')).toBe('john smith');
      expect(normalizer.normalize('John Smith III')).toBe('john smith');
    });

    it('should be configurable to disable title stripping', () => {
      const noStrip = new NameNormalizer({ stripTitles: false });
      expect(noStrip.normalize('Dr. John Smith')).toBe('dr. john smith');
    });
  });

  describe('Full Name Parsing', () => {
    it('should extract first and last name', () => {
      const result = normalizer.parseFullName('John Smith');
      expect(result.firstName).toBe('john');
      expect(result.lastName).toBe('smith');
    });

    it('should handle single name', () => {
      const result = normalizer.parseFullName('Madonna');
      expect(result.firstName).toBe('madonna');
      expect(result.lastName).toBe('');
    });

    it('should handle multiple middle names', () => {
      const result = normalizer.parseFullName('John William Robert Smith');
      expect(result.firstName).toBe('john');
      expect(result.lastName).toBe('smith');
      expect(result.middleNames).toEqual(['william', 'robert']);
    });

    it('should handle hyphenated last names', () => {
      const result = normalizer.parseFullName('Marie Claire Dupont-Martin');
      expect(result.firstName).toBe('marie');
      expect(result.lastName).toBe('dupont-martin');
    });

    it('should handle prefixes in last name (von, van, de)', () => {
      const result = normalizer.parseFullName('Johann Sebastian von Bach');
      expect(result.firstName).toBe('johann');
      expect(result.lastName).toBe('von bach');
    });

    it('should strip titles during parsing', () => {
      const result = normalizer.parseFullName('Dr. John Smith');
      expect(result.firstName).toBe('john');
      expect(result.lastName).toBe('smith');
    });
  });

  describe('Name Comparison', () => {
    it('should match identical names', () => {
      expect(normalizer.areEqual('John Smith', 'John Smith')).toBe(true);
    });

    it('should match after normalization', () => {
      expect(normalizer.areEqual('JOHN SMITH', 'john smith')).toBe(true);
    });

    it('should match with accents', () => {
      expect(normalizer.areEqual('José Garcia', 'Jose Garcia')).toBe(true);
    });

    it('should match with titles stripped', () => {
      expect(normalizer.areEqual('Dr. John Smith', 'John Smith')).toBe(true);
    });

    it('should not match different names', () => {
      expect(normalizer.areEqual('John Smith', 'Jane Smith')).toBe(false);
    });
  });

  describe('Initials Generation', () => {
    it('should generate initials from full name', () => {
      expect(normalizer.getInitials('John Smith')).toBe('JS');
    });

    it('should handle multiple names', () => {
      expect(normalizer.getInitials('John William Smith')).toBe('JWS');
    });

    it('should handle single name', () => {
      expect(normalizer.getInitials('Madonna')).toBe('M');
    });

    it('should be uppercase', () => {
      expect(normalizer.getInitials('john smith')).toBe('JS');
    });

    it('should strip titles first', () => {
      expect(normalizer.getInitials('Dr. John Smith')).toBe('JS');
    });
  });

  describe('Phonetic Normalization', () => {
    it('should generate metaphone codes', () => {
      const code = normalizer.getPhoneticCode('Smith');
      expect(code).toBeDefined();
      expect(typeof code).toBe('string');
    });

    it('should match phonetically similar names', () => {
      const code1 = normalizer.getPhoneticCode('Smith');
      const code2 = normalizer.getPhoneticCode('Smyth');
      expect(code1).toBe(code2);
    });

    it('should match Jon and John', () => {
      const code1 = normalizer.getPhoneticCode('Jon');
      const code2 = normalizer.getPhoneticCode('John');
      expect(code1).toBe(code2);
    });

    it('should match Stephen and Steven', () => {
      const code1 = normalizer.getPhoneticCode('Stephen');
      const code2 = normalizer.getPhoneticCode('Steven');
      expect(code1).toBe(code2);
    });
  });

  describe('Batch Normalization', () => {
    it('should normalize array of names', () => {
      const names = ['John SMITH', 'Dr. Jane Doe', 'José Garcia'];
      const result = normalizer.normalizeAll(names);
      expect(result).toEqual(['john smith', 'jane doe', 'jose garcia']);
    });
  });

  describe('Edge Cases', () => {
    it('should handle names with numbers', () => {
      // Names like "John Smith 3rd" should have suffix stripped
      expect(normalizer.normalize('John Smith 3rd')).toBe('john smith');
    });

    it('should handle all-caps names', () => {
      expect(normalizer.normalize('JOHN SMITH')).toBe('john smith');
    });

    it('should handle mixed case with accents', () => {
      expect(normalizer.normalize('JOSÉ GARCÍA')).toBe('jose garcia');
    });

    it('should handle apostrophes in names', () => {
      expect(normalizer.normalize("O'Connor")).toBe("o'connor");
    });

    it('should handle hyphenated first names', () => {
      expect(normalizer.normalize('Jean-Pierre Martin')).toBe(
        'jean-pierre martin'
      );
    });
  });
});
