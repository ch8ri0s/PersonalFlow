// SPDX-License-Identifier: EUPL-1.2
/**
 * EntitySearchHelper Unit Tests
 *
 * Covers all query-building branches in:
 * - buildSearchConditions: is_current filter, type, types, confidence, query (LIKE escaping)
 * - buildPropertyConditions: single/multiple properties, boolean conversion, type filter
 * - buildSinglePropertyConditions: single property, optional type filter
 */

import { describe, it, expect } from 'vitest';
import {
  buildSearchConditions,
  buildPropertyConditions,
  buildSinglePropertyConditions,
} from '../../../../src/repositories/helpers/EntitySearchHelper';
import type { EntitySearchOptions } from '../../../../src/repositories/interfaces/IEntityRepository';

describe('buildSearchConditions', () => {
  describe('is_current filter', () => {
    it('includes is_current = 1 by default', () => {
      const result = buildSearchConditions({});
      expect(result.whereClause).toContain('is_current = 1');
    });

    it('excludes is_current filter when include_deleted is true', () => {
      const result = buildSearchConditions({ include_deleted: true });
      expect(result.whereClause).not.toContain('is_current');
    });

    it('returns empty WHERE clause when only include_deleted is set', () => {
      const result = buildSearchConditions({ include_deleted: true });
      expect(result.whereClause).toBe('');
      expect(result.params).toHaveLength(0);
    });
  });

  describe('type filtering', () => {
    it('adds a single type equality condition', () => {
      const result = buildSearchConditions({ type: 'person' });
      expect(result.whereClause).toContain('type = ?');
      expect(result.params).toContain('person');
    });

    it('prioritises single type over types array when both are provided', () => {
      const result = buildSearchConditions({
        type: 'person',
        types: ['company', 'org'],
      });
      expect(result.whereClause).toContain('type = ?');
      expect(result.whereClause).not.toContain('type IN');
      expect(result.params).toContain('person');
    });

    it('builds IN clause for multiple types', () => {
      const result = buildSearchConditions({ types: ['person', 'company'] });
      expect(result.whereClause).toContain('type IN (?, ?)');
      expect(result.params).toContain('person');
      expect(result.params).toContain('company');
    });

    it('ignores empty types array', () => {
      const result = buildSearchConditions({ types: [] });
      expect(result.whereClause).not.toContain('type IN');
    });
  });

  describe('confidence threshold', () => {
    it('adds confidence >= condition when threshold is provided', () => {
      const result = buildSearchConditions({ confidence_threshold: 0.8 });
      expect(result.whereClause).toContain('confidence >= ?');
      expect(result.params).toContain(0.8);
    });

    it('includes confidence = 0 threshold correctly', () => {
      const result = buildSearchConditions({ confidence_threshold: 0 });
      expect(result.whereClause).toContain('confidence >= ?');
      expect(result.params).toContain(0);
    });

    it('omits confidence condition when threshold is undefined', () => {
      const result = buildSearchConditions({});
      expect(result.whereClause).not.toContain('confidence');
    });
  });

  describe('query (LIKE search)', () => {
    it('wraps query in %...% pattern and searches name and properties', () => {
      const result = buildSearchConditions({ query: 'alice' });
      expect(result.whereClause).toContain('name LIKE ?');
      expect(result.whereClause).toContain('properties LIKE ?');
      expect(result.params).toContain('%alice%');
      // Pattern is pushed twice: once for name, once for properties
      const occurrences = result.params.filter((p) => p === '%alice%');
      expect(occurrences).toHaveLength(2);
    });

    it('escapes % in query so it is treated as literal', () => {
      const result = buildSearchConditions({ query: '50%' });
      expect(result.params[result.params.length - 1]).toBe('%50\\%%');
    });

    it('escapes _ in query so it is treated as literal', () => {
      const result = buildSearchConditions({ query: 'first_name' });
      expect(result.params[result.params.length - 1]).toBe('%first\\_name%');
    });

    it('escapes backslash in query before % and _ escaping', () => {
      const result = buildSearchConditions({ query: 'C:\\Users' });
      // Backslash becomes \\, then no % or _ to escape
      expect(result.params[result.params.length - 1]).toBe('%C:\\\\Users%');
    });

    it('uses ESCAPE clause in the WHERE condition', () => {
      const result = buildSearchConditions({ query: 'test' });
      expect(result.whereClause).toContain("ESCAPE '\\'");
    });
  });

  describe('combined conditions', () => {
    it('joins multiple conditions with AND', () => {
      const options: EntitySearchOptions = {
        type: 'person',
        confidence_threshold: 0.5,
        query: 'alice',
      };
      const result = buildSearchConditions(options);
      // All conditions present
      expect(result.whereClause).toContain('is_current = 1');
      expect(result.whereClause).toContain('type = ?');
      expect(result.whereClause).toContain('confidence >= ?');
      expect(result.whereClause).toContain('name LIKE ?');
      // Joined by AND
      const andCount = (result.whereClause.match(/ AND /g) || []).length;
      expect(andCount).toBe(3);
    });

    it('produces correct param order: type, confidence, pattern x2', () => {
      const result = buildSearchConditions({
        type: 'person',
        confidence_threshold: 0.7,
        query: 'bob',
      });
      // [type, confidence, namePattern, propertiesPattern]
      // First param after is_current (no param for that) is type
      expect(result.params[0]).toBe('person');
      expect(result.params[1]).toBe(0.7);
      expect(result.params[2]).toBe('%bob%');
      expect(result.params[3]).toBe('%bob%');
    });
  });

  describe('empty options', () => {
    it('produces only is_current WHERE clause with no params', () => {
      const result = buildSearchConditions({});
      expect(result.whereClause).toBe('WHERE is_current = 1');
      expect(result.params).toHaveLength(0);
    });
  });
});

describe('buildPropertyConditions', () => {
  describe('single property', () => {
    it('builds JSON_EXTRACT condition for a single property', () => {
      const result = buildPropertyConditions({ email: 'alice@example.com' });
      expect(result.whereClause).toContain('JSON_EXTRACT(properties, ?) = ?');
      expect(result.params).toContain('$.email');
      expect(result.params).toContain('alice@example.com');
    });

    it('always includes is_current = 1', () => {
      const result = buildPropertyConditions({ role: 'admin' });
      expect(result.whereClause).toContain('is_current = 1');
    });
  });

  describe('multiple properties', () => {
    it('adds one JSON_EXTRACT condition per property', () => {
      const result = buildPropertyConditions({ city: 'Paris', zip: '75001' });
      const matchCount = (
        result.whereClause.match(/JSON_EXTRACT\(properties, \?\) = \?/g) || []
      ).length;
      expect(matchCount).toBe(2);
      expect(result.params).toContain('$.city');
      expect(result.params).toContain('Paris');
      expect(result.params).toContain('$.zip');
      expect(result.params).toContain('75001');
    });
  });

  describe('boolean conversion', () => {
    it('converts true to 1 for SQLite JSON comparison', () => {
      const result = buildPropertyConditions({ is_active: true });
      expect(result.params).toContain(1);
      expect(result.params).not.toContain(true);
    });

    it('converts false to 0 for SQLite JSON comparison', () => {
      const result = buildPropertyConditions({ is_active: false });
      expect(result.params).toContain(0);
      expect(result.params).not.toContain(false);
    });

    it('leaves non-boolean values unchanged', () => {
      const result = buildPropertyConditions({ count: 42 });
      expect(result.params).toContain(42);
    });
  });

  describe('optional type filter', () => {
    it('appends type = ? condition when type is provided', () => {
      const result = buildPropertyConditions({ role: 'admin' }, 'person');
      expect(result.whereClause).toContain('type = ?');
      expect(result.params[result.params.length - 1]).toBe('person');
    });

    it('omits type condition when type is undefined', () => {
      const result = buildPropertyConditions({ role: 'admin' });
      expect(result.whereClause).not.toContain('type = ?');
    });
  });

  describe('WHERE clause format', () => {
    it('always starts with WHERE keyword', () => {
      const result = buildPropertyConditions({ x: 1 });
      expect(result.whereClause).toMatch(/^WHERE /);
    });
  });
});

describe('buildSinglePropertyConditions', () => {
  describe('basic condition', () => {
    it('builds a condition for the given key and value', () => {
      const result = buildSinglePropertyConditions('email', 'bob@example.com');
      expect(result.whereClause).toContain('JSON_EXTRACT(properties, ?) = ?');
      expect(result.params).toContain('$.email');
      expect(result.params).toContain('bob@example.com');
    });

    it('includes is_current = 1', () => {
      const result = buildSinglePropertyConditions('email', 'test@example.com');
      expect(result.whereClause).toContain('is_current = 1');
    });

    it('starts with WHERE keyword', () => {
      const result = buildSinglePropertyConditions('k', 'v');
      expect(result.whereClause).toMatch(/^WHERE /);
    });

    it('places $.key as the first param', () => {
      const result = buildSinglePropertyConditions('phone', '123');
      expect(result.params[0]).toBe('$.phone');
    });

    it('places value as the second param', () => {
      const result = buildSinglePropertyConditions('phone', '123');
      expect(result.params[1]).toBe('123');
    });
  });

  describe('optional type filter', () => {
    it('appends type = ? when type is provided', () => {
      const result = buildSinglePropertyConditions('role', 'admin', 'person');
      expect(result.whereClause).toContain('type = ?');
      expect(result.params[2]).toBe('person');
    });

    it('omits type condition when type is not provided', () => {
      const result = buildSinglePropertyConditions('role', 'admin');
      expect(result.whereClause).not.toContain('type = ?');
      expect(result.params).toHaveLength(2);
    });
  });

  describe('value types', () => {
    it('handles numeric values', () => {
      const result = buildSinglePropertyConditions('age', 30);
      expect(result.params).toContain(30);
    });

    it('handles null value', () => {
      const result = buildSinglePropertyConditions('middle_name', null);
      expect(result.params).toContain(null);
    });

    it('handles boolean values without conversion (unlike buildPropertyConditions)', () => {
      // buildSinglePropertyConditions does NOT convert booleans — it passes them as-is
      const result = buildSinglePropertyConditions('active', true);
      expect(result.params).toContain(true);
    });
  });
});
