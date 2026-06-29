/**
 * Property-based tests for GoldenRecordBuilder (fast-check)
 *
 * Verifies the merge contract over scalar properties: the golden record's
 * field set is exactly the union of the candidates' fields, every merged
 * value is traceable to a contributing candidate (provenance), confidence
 * stays in [0, 1] and is 1.0 for unanimous values, merging is
 * deterministic and does not mutate its inputs, and the maxClusterSize
 * guard throws.
 *
 * Scope note: properties here generate SCALAR values only. Array-valued
 * fields go through mergeArrayField, which synthesizes new arrays
 * (dedupe + isPrimary arbitration) and intentionally rewrites isPrimary
 * flags on input items — those behaviors are covered by the example-based
 * suite in GoldenRecordBuilder.test.ts.
 *
 * House rule: properties use plain `it()` + `fc.assert(fc.property(...))`
 * (NOT @fast-check/vitest's `test.prop`) — Stryker's vitest-runner cannot
 * re-select test.prop-wrapped tests during the mutation phase.
 *
 * @see FR-035: Golden record creation with configurable precedence rules
 */

import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  GoldenRecordBuilder,
  type MergeCandidate,
  type RecordSource,
} from '../../../../../../../src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder';

const scalarValue = fc.oneof(
  fc.string({ maxLength: 10 }),
  fc.integer(),
  fc.boolean(),
  fc.constant(null),
  fc.constant('')
);

const propertyKey = fc.constantFrom(
  'email',
  'phone',
  'firstName',
  'lastName',
  'company',
  'title',
  'notes'
);

const propertiesArb = fc.dictionary(propertyKey, scalarValue, { maxKeys: 5 });

const sourceArb: fc.Arbitrary<RecordSource> = fc.constantFrom(
  'manual',
  'import',
  'api',
  'sync'
);

const dateArb = fc.date({
  min: new Date('2000-01-01T00:00:00Z'),
  max: new Date('2030-12-31T23:59:59Z'),
});

const candidateArb: fc.Arbitrary<MergeCandidate> = fc.record({
  id: fc.uuid(),
  properties: propertiesArb,
  source: sourceArb,
  updatedAt: dateArb,
});

const candidatesArb = fc.array(candidateArb, { maxLength: 8 });

describe('GoldenRecordBuilder properties', () => {
  const builder = new GoldenRecordBuilder();

  it('merged ids match input order and the field set is the exact union', () => {
    fc.assert(
      fc.property(candidatesArb, (candidates) => {
        const result = builder.build(candidates);

        expect(result.mergedIds).toEqual(candidates.map((c) => c.id));

        const expectedFields = new Set(
          candidates.flatMap((c) => Object.keys(c.properties))
        );
        expect(new Set(Object.keys(result.goldenRecord.properties))).toEqual(
          expectedFields
        );
      })
    );
  });

  it('every merged value and field source traces back to a contributing candidate', () => {
    fc.assert(
      fc.property(candidatesArb, (candidates) => {
        const result = builder.build(candidates);

        for (const [field, value] of Object.entries(
          result.goldenRecord.properties
        )) {
          const contributors = candidates.filter((c) => field in c.properties);
          expect(contributors.map((c) => c.properties[field])).toContain(value);
          expect(contributors.map((c) => c.id)).toContain(
            result.fieldSources[field]
          );
        }
      })
    );
  });

  it('field confidence is always within [0, 1]', () => {
    fc.assert(
      fc.property(candidatesArb, (candidates) => {
        const result = builder.build(candidates);
        for (const confidence of Object.values(result.fieldConfidence)) {
          expect(confidence).toBeGreaterThanOrEqual(0);
          expect(confidence).toBeLessThanOrEqual(1);
        }
      })
    );
  });

  it('unanimous candidates yield their exact properties with full confidence', () => {
    fc.assert(
      fc.property(
        propertiesArb,
        fc.array(
          fc.record({ id: fc.uuid(), source: sourceArb, updatedAt: dateArb }),
          { minLength: 2, maxLength: 5 }
        ),
        (properties, metas) => {
          const candidates = metas.map((meta) => ({
            ...meta,
            properties: { ...properties },
          }));
          const result = builder.build(candidates);

          expect(result.goldenRecord.properties).toEqual(properties);
          for (const field of Object.keys(properties)) {
            expect(result.fieldConfidence[field]).toBe(1);
          }
        }
      )
    );
  });

  it('building is deterministic and does not mutate scalar candidates', () => {
    fc.assert(
      fc.property(candidatesArb, (candidates) => {
        const snapshot = candidates.map((c) => ({
          ...c,
          properties: { ...c.properties },
        }));

        const first = builder.build(candidates);
        const second = builder.build(candidates);

        expect(candidates).toEqual(snapshot);
        expect(second.goldenRecord.properties).toEqual(
          first.goldenRecord.properties
        );
        expect(second.fieldSources).toEqual(first.fieldSources);
        expect(second.fieldConfidence).toEqual(first.fieldConfidence);
        expect(second.mergedIds).toEqual(first.mergedIds);
      })
    );
  });

  it('a single candidate merges to itself with full confidence everywhere', () => {
    fc.assert(
      fc.property(candidateArb, (candidate) => {
        const result = builder.build([candidate]);

        expect(result.goldenRecord.properties).toEqual(candidate.properties);
        expect(result.mergedIds).toEqual([candidate.id]);
        for (const field of Object.keys(candidate.properties)) {
          expect(result.fieldSources[field]).toBe(candidate.id);
          expect(result.fieldConfidence[field]).toBe(1);
        }
      })
    );
  });

  it('clusters above maxClusterSize are rejected with an error', () => {
    fc.assert(
      fc.property(
        fc.array(candidateArb, { minLength: 11, maxLength: 13 }),
        (candidates) => {
          // Default maxClusterSize is 10 (DEFAULT_DEDUP_CONFIG.clustering)
          expect(() => builder.build(candidates)).toThrow(
            /exceeds maximum cluster size/
          );
        }
      )
    );
  });
});
