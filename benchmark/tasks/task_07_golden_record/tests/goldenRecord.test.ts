// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import { GoldenRecordBuilder } from './goldenRecord';
import { DEFAULT_MERGE_CONFIG } from './mergeTypes';

const A = {
  id: 'a',
  source: 'import' as const,
  updatedAt: new Date('2024-01-10T00:00:00Z'),
  properties: { first_name: 'Ann', email: 'ann@x.com', phone: '' },
};
const B = {
  id: 'b',
  source: 'manual' as const,
  updatedAt: new Date('2024-02-01T00:00:00Z'),
  properties: { first_name: 'Ann', email: '', phone: '123' },
};
const C = {
  id: 'c',
  source: 'api' as const,
  updatedAt: new Date('2023-12-01T00:00:00Z'),
  properties: { first_name: 'Anne', email: 'ann@x.com', phone: '999' },
};

describe('GoldenRecordBuilder', () => {
  const builder = new GoldenRecordBuilder();

  it('merges by recency then per-field completeness', () => {
    const r = builder.build([A, B, C]);
    // Most recent (B) leads; empty values are skipped per field.
    expect(r.goldenRecord.id).toBe('b');
    expect(r.goldenRecord.properties).toEqual({
      first_name: 'Ann',
      email: 'ann@x.com',
      phone: '123',
    });
  });

  it('records the winning source per field', () => {
    const r = builder.build([A, B, C]);
    expect(r.fieldSources).toEqual({
      first_name: 'b',
      email: 'a', // B's email is empty, A is the first non-empty in sorted order
      phone: 'b',
    });
  });

  it('computes agreement confidence over non-empty values', () => {
    const r = builder.build([A, B, C]);
    expect(r.fieldConfidence.email).toBe(1); // ann@x.com == ann@x.com
    expect(r.fieldConfidence.phone).toBe(0.5); // 123 vs 999
    expect(r.fieldConfidence.first_name).toBeCloseTo(2 / 3, 6); // Ann,Ann,Anne
  });

  it('lists every merged id in input order', () => {
    expect(builder.build([A, B, C]).mergedIds).toEqual(['a', 'b', 'c']);
  });

  it('breaks recency ties by source priority (manual > import)', () => {
    const sameDay = new Date('2024-03-01T00:00:00Z');
    const imp = {
      id: 'i',
      source: 'import' as const,
      updatedAt: sameDay,
      properties: { x: 1 },
    };
    const man = {
      id: 'm',
      source: 'manual' as const,
      updatedAt: sameDay,
      properties: { x: 2 },
    };
    const r = builder.build([imp, man]);
    expect(r.goldenRecord.id).toBe('m');
    expect(r.goldenRecord.properties.x).toBe(2);
  });

  it('honours preferRecent=false (source priority only)', () => {
    const builderBySource = new GoldenRecordBuilder({
      ...DEFAULT_MERGE_CONFIG,
      preferRecent: false,
    });
    const oldManual = {
      id: 'm',
      source: 'manual' as const,
      updatedAt: new Date('2020-01-01T00:00:00Z'),
      properties: { x: 'keep' },
    };
    const newImport = {
      id: 'i',
      source: 'import' as const,
      updatedAt: new Date('2025-01-01T00:00:00Z'),
      properties: { x: 'drop' },
    };
    const r = builderBySource.build([newImport, oldManual]);
    expect(r.goldenRecord.properties.x).toBe('keep');
  });

  it('returns a single candidate unchanged with full confidence', () => {
    const r = builder.build([A]);
    expect(r.goldenRecord.properties.email).toBe('ann@x.com');
    expect(r.fieldConfidence.email).toBe(1);
  });

  it('throws on an empty candidate list', () => {
    expect(() => builder.build([])).toThrow();
  });
});
