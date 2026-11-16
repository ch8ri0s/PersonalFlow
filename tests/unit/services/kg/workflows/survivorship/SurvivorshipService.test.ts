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

    it('a pin still wins when the contact has ZERO source records (52.5 review)', () => {
      const service = new SurvivorshipService();

      const result = service.computeGoldenView('e1', [], {
        existingProperties: { company: 'Old Co', first_name: 'Jane' },
        pins: [pin('company', 'Pinned Co', 1)],
      });

      // Pinned field wins; non-pinned existing field is preserved untouched.
      expect(result.values.company).toBe('Pinned Co');
      expect(result.values.first_name).toBe('Jane');
    });

    it('a pin on a field absent from source records and existingProperties still applies (52.5 review)', () => {
      const service = new SurvivorshipService();
      const records = [
        sourceRecord({
          connector: 'linkedin',
          payload: { first_name: 'Jane' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
        pins: [pin('job_title', 'CTO', 1)],
      });

      expect(result.values.job_title).toBe('CTO');
    });
  });

  describe('first non-empty (52.5 review)', () => {
    it('a higher-priority source with an empty value does not beat a lower-priority real value', () => {
      const service = new SurvivorshipService();
      const records = [
        // manual is highest priority but its title is empty
        sourceRecord({
          connector: 'manual',
          payload: { title: '' },
          observedAt: 5000,
        }),
        // linkedin is lower priority but has a real value
        sourceRecord({
          connector: 'linkedin',
          payload: { title: 'Engineer' },
          observedAt: 1000,
        }),
      ];

      const result = service.computeGoldenView('e1', records, {
        existingProperties: {},
      });

      expect(result.values.title).toBe('Engineer');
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

    // Story 54.2: manual > apple_contacts > outlook > linkedin > gmail > unknown.
    it('outlook ranks after apple but before linkedin, gmail and unknown', () => {
      const service = new SurvivorshipService();
      const below = [
        sourceRecord({
          connector: 'unknown',
          payload: { title: 'Unknown Title' },
          observedAt: 9000,
        }),
        sourceRecord({
          connector: 'gmail',
          payload: { title: 'Gmail Title' },
          observedAt: 9000,
        }),
        sourceRecord({
          connector: 'linkedin',
          payload: { title: 'LinkedIn Title' },
          observedAt: 9000,
        }),
        sourceRecord({
          connector: 'outlook',
          payload: { title: 'Outlook Title' },
          observedAt: 1000,
        }),
      ];
      const outlookWins = service.computeGoldenView('e1', below, {
        existingProperties: {},
      });
      expect(outlookWins.values.title).toBe('Outlook Title');
      expect(
        outlookWins.provenance.find((p) => p.field === 'title')?.source
      ).toBe('outlook');

      const appleWins = service.computeGoldenView(
        'e1',
        [
          ...below,
          sourceRecord({
            connector: 'apple',
            payload: { title: 'Apple Title' },
            observedAt: 500,
          }),
        ],
        { existingProperties: {} }
      );
      expect(appleWins.values.title).toBe('Apple Title');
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

  describe('Story 54.3: an Outlook photo is fill-only', () => {
    const OUTLOOK_PHOTO = 'data:image/jpeg;base64,OUTLOOK';
    const outlook = (payload: Record<string, unknown>) =>
      sourceRecord({
        connector: 'outlook',
        source: 'outlook:u1',
        payload,
        observedAt: 9000,
      });

    it('fills avatar_url when neither the contact nor another source has one', () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [outlook({ first_name: 'Ada', avatar_url: OUTLOOK_PHOTO })],
        { existingProperties: { first_name: 'Ada' } }
      );

      expect(result.values.avatar_url).toBe(OUTLOOK_PHOTO);
    });

    it('a LinkedIn photo still wins, although Outlook ranks above LinkedIn', () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [
          outlook({ first_name: 'Ada', avatar_url: OUTLOOK_PHOTO }),
          sourceRecord({
            connector: 'linkedin',
            payload: { avatar_url: 'https://media.licdn.example/ada.jpg' },
            observedAt: 1000,
          }),
        ],
        { existingProperties: {} }
      );

      expect(result.values.avatar_url).toBe(
        'https://media.licdn.example/ada.jpg'
      );
      expect(result.provenance).toContainEqual(
        expect.objectContaining({ field: 'avatar_url', source: 'linkedin' })
      );
    });

    it("the contact's own stored photo wins over the Outlook one", () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [outlook({ avatar_url: OUTLOOK_PHOTO })],
        { existingProperties: { avatar_url: 'file:///own.jpg' } }
      );

      expect(result.values.avatar_url).toBe('file:///own.jpg');
    });

    it('a pinned photo wins over the Outlook one', () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [outlook({ avatar_url: OUTLOOK_PHOTO })],
        { existingProperties: {}, pins: [pin('avatar_url', 'pinned.jpg')] }
      );

      expect(result.values.avatar_url).toBe('pinned.jpg');
    });

    it('fill-only applies to avatar_url only: other Outlook fields keep their rank', () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [
          outlook({ job_title: 'Engineer' }),
          sourceRecord({
            connector: 'linkedin',
            payload: { job_title: 'Analyst' },
            observedAt: 1000,
          }),
        ],
        { existingProperties: { job_title: 'Old' } }
      );

      expect(result.values.job_title).toBe('Engineer');
    });

    it('the photo change key is bookkeeping, never projected into the golden view', () => {
      const result = new SurvivorshipService().computeGoldenView(
        'e1',
        [outlook({ first_name: 'Ada', photo_change_key: 'ck-1' })],
        { existingProperties: {} }
      );

      expect(result.values).not.toHaveProperty('photo_change_key');
      expect(result.values.first_name).toBe('Ada');
    });
  });
});
