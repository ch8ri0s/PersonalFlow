import { describe, it, expect } from 'vitest';
import {
  sortByConfidence,
  sortItems,
  DEFAULT_SORT_CONFIG,
} from '../../../../../src/renderer/src/utils/ai/sorting';
import type { WithConfidence } from '../../../../../src/renderer/src/types/ai-confidence';

describe('sorting utilities', () => {
  describe('sortByConfidence', () => {
    const items: WithConfidence[] = [
      { confidence: 0.5 },
      { confidence: 0.9 },
      { confidence: 0.3 },
      { confidence: 0.7 },
    ];

    it('should sort by confidence descending by default', () => {
      const sorted = sortByConfidence(items);
      expect(sorted.map((i) => i.confidence)).toEqual([0.9, 0.7, 0.5, 0.3]);
    });

    it('should sort by confidence ascending when specified', () => {
      const sorted = sortByConfidence(items, 'asc');
      expect(sorted.map((i) => i.confidence)).toEqual([0.3, 0.5, 0.7, 0.9]);
    });

    it('should not mutate original array', () => {
      const original = [...items];
      sortByConfidence(items);
      expect(items).toEqual(original);
    });

    it('should handle empty array', () => {
      const sorted = sortByConfidence([]);
      expect(sorted).toEqual([]);
    });

    it('should handle single item', () => {
      const single = [{ confidence: 0.5 }];
      const sorted = sortByConfidence(single);
      expect(sorted).toEqual([{ confidence: 0.5 }]);
    });

    it('should preserve additional properties', () => {
      const itemsWithData = [
        { confidence: 0.5, name: 'A' },
        { confidence: 0.9, name: 'B' },
      ];
      const sorted = sortByConfidence(itemsWithData);
      expect(sorted[0]).toEqual({ confidence: 0.9, name: 'B' });
      expect(sorted[1]).toEqual({ confidence: 0.5, name: 'A' });
    });
  });

  describe('sortItems', () => {
    interface TestItem {
      confidence: number;
      name: string;
      type: string;
      createdAt: string;
    }

    const items: TestItem[] = [
      {
        confidence: 0.5,
        name: 'Beta',
        type: 'Contact',
        createdAt: '2026-02-01',
      },
      {
        confidence: 0.9,
        name: 'Alpha',
        type: 'Company',
        createdAt: '2026-01-15',
      },
      {
        confidence: 0.3,
        name: 'Gamma',
        type: 'Contact',
        createdAt: '2026-02-10',
      },
    ];

    it('should sort by confidence descending', () => {
      const sorted = sortItems(items, {
        type: 'confidence',
        direction: 'desc',
      });
      expect(sorted.map((i) => i.confidence)).toEqual([0.9, 0.5, 0.3]);
    });

    it('should sort by confidence ascending', () => {
      const sorted = sortItems(items, { type: 'confidence', direction: 'asc' });
      expect(sorted.map((i) => i.confidence)).toEqual([0.3, 0.5, 0.9]);
    });

    it('should sort by name ascending', () => {
      const sorted = sortItems(items, { type: 'name', direction: 'asc' });
      expect(sorted.map((i) => i.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should sort by name descending', () => {
      const sorted = sortItems(items, { type: 'name', direction: 'desc' });
      expect(sorted.map((i) => i.name)).toEqual(['Gamma', 'Beta', 'Alpha']);
    });

    it('should sort by type ascending', () => {
      const sorted = sortItems(items, { type: 'type', direction: 'asc' });
      expect(sorted.map((i) => i.type)).toEqual([
        'Company',
        'Contact',
        'Contact',
      ]);
    });

    it('should sort by date descending', () => {
      const sorted = sortItems(items, { type: 'date', direction: 'desc' });
      expect(sorted.map((i) => i.name)).toEqual(['Gamma', 'Beta', 'Alpha']);
    });

    it('should sort by date ascending', () => {
      const sorted = sortItems(items, { type: 'date', direction: 'asc' });
      expect(sorted.map((i) => i.name)).toEqual(['Alpha', 'Beta', 'Gamma']);
    });

    it('should not mutate original array', () => {
      const original = [...items];
      sortItems(items, { type: 'confidence', direction: 'desc' });
      expect(items).toEqual(original);
    });
  });

  describe('DEFAULT_SORT_CONFIG', () => {
    it('should have confidence descending as default', () => {
      expect(DEFAULT_SORT_CONFIG).toEqual({
        type: 'confidence',
        direction: 'desc',
      });
    });
  });
});
