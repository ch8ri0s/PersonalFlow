import { describe, it, expect } from 'vitest';
import { generateTagColor, sanitizeTagList } from '../../../../../src/services/kg/utils/tagUtils';

describe('tagUtils', () => {
  describe('sanitizeTagList', () => {
    it('should filter out empty and whitespace-only strings', () => {
      const result = sanitizeTagList(['VIP', '', '  ', 'Sales']);
      expect(result).toEqual(['VIP', 'Sales']);
    });

    it('should deduplicate case-insensitively, keeping first occurrence casing', () => {
      const result = sanitizeTagList(['vip', 'VIP']);
      expect(result).toEqual(['vip']);
    });

    it('should return an empty array when given an empty array', () => {
      const result = sanitizeTagList([]);
      expect(result).toEqual([]);
    });

    it('should trim whitespace from tag names', () => {
      const result = sanitizeTagList(['  hello  ']);
      expect(result).toEqual(['hello']);
    });

    it('should preserve Unicode characters correctly', () => {
      const result = sanitizeTagList(['  caf\u00e9  ', '\u65E5\u672C\u8A9E', '\uD83C\uDFF7\uFE0Ftag']);
      expect(result).toEqual(['caf\u00e9', '\u65E5\u672C\u8A9E', '\uD83C\uDFF7\uFE0Ftag']);
    });
  });

  describe('generateTagColor', () => {
    it('should return a valid hex color string', () => {
      const color = generateTagColor('VIP');
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });

    it('should be deterministic: same name always returns same color', () => {
      const color1 = generateTagColor('Sales');
      const color2 = generateTagColor('Sales');
      expect(color1).toBe(color2);
    });

    it('should produce different colors for different names', () => {
      const colors = new Set([
        generateTagColor('VIP'),
        generateTagColor('Sales'),
        generateTagColor('Lead'),
        generateTagColor('Partner'),
        generateTagColor('Urgent'),
      ]);
      // With 5 distinct names, we expect at least 2 different colors
      expect(colors.size).toBeGreaterThanOrEqual(2);
    });

    it('should produce a valid color index for non-ASCII names (Unicode)', () => {
      const colorCafe = generateTagColor('caf\u00e9');
      const colorJapanese = generateTagColor('\u65E5\u672C\u8A9E');
      const colorEmoji = generateTagColor('\uD83C\uDFF7\uFE0Ftag');

      expect(colorCafe).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(colorJapanese).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(colorEmoji).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });
});
