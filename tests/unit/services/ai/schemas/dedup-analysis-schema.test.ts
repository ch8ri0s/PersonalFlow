// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { dedupAnalysisSchema } from '../../../../../src/services/ai/schemas/dedup-analysis-schema';

describe('dedupAnalysisSchema', () => {
  it('accepts valid dedup analysis output', () => {
    const input = {
      isDuplicate: true,
      confidence: 0.92,
      reasoning: 'Names match exactly and emails share same domain',
      matchedFields: ['name', 'email'],
    };

    const result = dedupAnalysisSchema.parse(input);
    expect(result.isDuplicate).toBe(true);
    expect(result.confidence).toBe(0.92);
    expect(result.reasoning).toBe(
      'Names match exactly and emails share same domain'
    );
    expect(result.matchedFields).toEqual(['name', 'email']);
  });

  it('applies defaults for optional fields', () => {
    const input = { isDuplicate: false };

    const result = dedupAnalysisSchema.parse(input);
    expect(result.isDuplicate).toBe(false);
    expect(result.confidence).toBe(0.5);
    expect(result.reasoning).toBe('');
    expect(result.matchedFields).toEqual([]);
  });

  it('rejects missing isDuplicate', () => {
    const input = { confidence: 0.8, reasoning: 'some reason' };

    expect(() => dedupAnalysisSchema.parse(input)).toThrow();
  });

  it('rejects confidence out of range (negative)', () => {
    const input = { isDuplicate: true, confidence: -0.1 };

    expect(() => dedupAnalysisSchema.parse(input)).toThrow();
  });

  it('rejects confidence out of range (above 1)', () => {
    const input = { isDuplicate: true, confidence: 1.1 };

    expect(() => dedupAnalysisSchema.parse(input)).toThrow();
  });

  it('accepts confidence at boundaries', () => {
    const result0 = dedupAnalysisSchema.parse({
      isDuplicate: false,
      confidence: 0,
    });
    expect(result0.confidence).toBe(0);

    const result1 = dedupAnalysisSchema.parse({
      isDuplicate: true,
      confidence: 1,
    });
    expect(result1.confidence).toBe(1);
  });

  it('accepts non-duplicate result', () => {
    const input = {
      isDuplicate: false,
      confidence: 0.15,
      reasoning: 'Different names and no matching fields',
      matchedFields: [],
    };

    const result = dedupAnalysisSchema.parse(input);
    expect(result.isDuplicate).toBe(false);
    expect(result.matchedFields).toEqual([]);
  });
});
