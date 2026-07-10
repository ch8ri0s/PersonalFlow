import { describe, it, expect } from 'vitest';
import { SurvivorshipService } from '../../../../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import type { ContactSourceRecord } from '../../../../../../src/repositories/ContactSourceRecordRepository';
import type { FieldPin } from '../../../../../../src/repositories/FieldPinRepository';
import {
  DEFAULT_DEDUP_CONFIG,
  mergeWithDefaults,
} from '../../../../../../src/services/kg/workflows/deduplication/config';
import type { SourceConnector } from '../../../../../../src/types/merge-source';

function sourceRecord(
  overrides: Partial<ContactSourceRecord> & {
    connector: SourceConnector;
    payload: Record<string, unknown>;
    observedAt: number;
  }
): ContactSourceRecord {
  return {
    id: `sr-${overrides.connector}-${overrides.observedAt}`,
    entityId: 'e1',
    remoteId: null,
    provenance: null,
    createdAt: overrides.observedAt,
    updatedAt: overrides.observedAt,
    ...overrides,
  };
}

function pin(field: string, value: unknown, pinnedAt = Date.now()): FieldPin {
  return { entityId: 'e1', field, value, pinnedAt };
}

describe('SurvivorshipService', () => {
  describe('fallback (AC8): no source records never blanks the contact', () => {
    it('returns existingProperties untouched with empty provenance when sourceRecords is empty', () => {
      const service = new SurvivorshipService();
      const existingProperties = { first_name: 'Jane', company: 'Acme' };

      const result = service.computeGoldenView('e1', [], {
        existingProperties,
      });

      expect(result.values).toEqual(existingProperties);
      expect(result.values).not.toBe(existingProperties); // defensive copy
      expect(result.provenance).toEqual([]);
    });
  });

  describe('AC7: pin always wins', () => {
    it('a pinned value wins even against a more-recent manual-source observation', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'manual',
          payload: { company: 'Recent Manual Co' },
          observedAt: 5000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
        pins: [pin('company', 'Pinned Co', 1)],
      });

      expect(result.values.company).toBe('Pinned Co');
      expect(result.provenance).toContainEqual(
        expect.objectContaining({ field: 'company', source: 'manual' })
      );
    });

    it('manual source beats linkedin and gmail for a single-value field', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'gmail',
          payload: { title: 'Gmail Title' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'linkedin',
          payload: { title: 'LinkedIn Title' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'manual',
          payload: { title: 'Manual Title' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.title).toBe('Manual Title');
    });

    it('two same-tier sources: newer observedAt wins', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'linkedin',
          payload: { company: 'Old LinkedIn Co' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { company: 'Old Gmail Co' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'linkedin',
          payload: { company: 'New LinkedIn Co' },
          observedAt: 9000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.company).toBe('New LinkedIn Co');
    });
  });

  describe('UU-5 / AC4: provenance matches the displayed value', () => {
    it("the provenance row's source equals the winning candidate's source", () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'apple',
          payload: { first_name: 'Jane' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { first_name: 'J.' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.first_name).toBe('Jane');
      const row = result.provenance.find((p) => p.field === 'first_name');
      expect(row).toBeDefined();
      expect(row?.source).toBe('apple_contacts');
    });

    it("a multi-value field's provenance uses the top runner-up's source", () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'gmail',
          payload: { tags: 'gmail-tag' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'manual',
          payload: { tags: 'manual-tag' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.tags).toEqual(['manual-tag', 'gmail-tag']);
      const row = result.provenance.find((p) => p.field === 'tags');
      expect(row?.source).toBe('manual');
    });
  });

  describe('AC6: config sourcePriority re-decides the winner', () => {
    it('reordering sourcePriority flips which source wins', () => {
      const flippedConfig = mergeWithDefaults({
        survivorship: {
          sourcePriority: ['gmail', 'linkedin', 'apple_contacts', 'manual'],
        },
      });
      const service = new SurvivorshipService({ config: flippedConfig });

      const records = [
        sourceRecord({
          connector: 'manual',
          payload: { company: 'Manual Co' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { company: 'Gmail Co' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.company).toBe('Gmail Co');
    });

    it('the default config still resolves manual as top priority', () => {
      const service = new SurvivorshipService({ config: DEFAULT_DEDUP_CONFIG });
      const records = [
        sourceRecord({
          connector: 'manual',
          payload: { company: 'Manual Co' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { company: 'Gmail Co' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.company).toBe('Manual Co');
    });
  });

  describe('fields with no candidates fall back to existingProperties', () => {
    it('a field present only in existingProperties is preserved', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'gmail',
          payload: { first_name: 'Jane' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: { notes: 'a note nobody synced' },
      });

      expect(result.values.notes).toBe('a note nobody synced');
      expect(result.values.first_name).toBe('Jane');
    });
  });

  describe('manual-strategy fields (bio/notes) need_manual falls back to existing', () => {
    it('a disagreement on a manual-strategy field keeps the existing value rather than guessing', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'linkedin',
          payload: { bio: 'LinkedIn bio' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { bio: 'Gmail bio' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: { bio: 'Original bio' },
      });

      expect(result.values.bio).toBe('Original bio');
      expect(result.provenance.find((p) => p.field === 'bio')).toBeUndefined();
    });
  });
});
