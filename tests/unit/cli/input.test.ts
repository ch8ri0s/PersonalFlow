import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as z from 'zod/v4';

// We test parseInput which merges stdin, --data, and named flags
import { parseInput, readStdin, mergeFlags } from '../../../src/cli/lib/input';

describe('input', () => {
  describe('mergeFlags', () => {
    it('extracts named flags into an object', () => {
      const argv = ['--query', 'hello world', '--limit', '20'];
      const result = mergeFlags(argv);
      expect(result).toEqual({ query: 'hello world', limit: '20' });
    });

    it('ignores global flags (--verbose, --help, --standalone, --force, --data)', () => {
      const argv = ['--verbose', '--query', 'test', '--force'];
      const result = mergeFlags(argv);
      expect(result).toEqual({ query: 'test' });
    });

    it('handles --entity-id with hyphen to underscore conversion', () => {
      const argv = ['--entity-id', 'abc123'];
      const result = mergeFlags(argv);
      expect(result).toEqual({ entity_id: 'abc123' });
    });

    it('returns empty object for no flags', () => {
      const result = mergeFlags([]);
      expect(result).toEqual({});
    });
  });

  describe('parseInput', () => {
    const schema = z.object({
      query: z.string(),
      limit: z.coerce.number().optional(),
    });

    it('parses --data JSON', () => {
      const result = parseInput({
        dataFlag: '{"query":"hello","limit":10}',
        stdinData: undefined,
        flagArgs: [],
        schema,
      });
      expect(result).toEqual({
        success: true,
        data: { query: 'hello', limit: 10 },
      });
    });

    it('parses stdin JSON', () => {
      const result = parseInput({
        dataFlag: undefined,
        stdinData: '{"query":"hello"}',
        flagArgs: [],
        schema,
      });
      expect(result).toEqual({ success: true, data: { query: 'hello' } });
    });

    it('parses named flags', () => {
      const result = parseInput({
        dataFlag: undefined,
        stdinData: undefined,
        flagArgs: ['--query', 'hello'],
        schema,
      });
      expect(result).toEqual({ success: true, data: { query: 'hello' } });
    });

    it('--data takes priority over stdin', () => {
      const result = parseInput({
        dataFlag: '{"query":"from-flag"}',
        stdinData: '{"query":"from-stdin"}',
        flagArgs: [],
        schema,
      });
      expect(result.success && result.data.query).toBe('from-flag');
    });

    it('returns validation error for invalid input', () => {
      const result = parseInput({
        dataFlag: '{"limit":10}',
        stdinData: undefined,
        flagArgs: [],
        schema,
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toContain('query');
      }
    });

    it('returns error for malformed JSON in --data', () => {
      const result = parseInput({
        dataFlag: '{invalid',
        stdinData: undefined,
        flagArgs: [],
        schema,
      });
      expect(result.success).toBe(false);
    });
  });
});
