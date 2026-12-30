import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  buildFieldUpdateData,
  buildPrimaryMethodPatch,
  buildSelectionUpdateData,
  collectUnselectedMethodIds,
  entityPropertyReader,
  outgoingRelationReader,
  overlayFieldSelections,
} from '../../../../../../src/services/kg/workflows/merge/mergeFieldSelectionProperties';
import type { MergeFieldSelections } from '../../../../../../src/types/merge';

const emptySelections = (): MergeFieldSelections => ({
  first_name: null,
  last_name: null,
  company_id: null,
  selected_email_ids: [],
  selected_phone_ids: [],
  selected_meeting_ids: [],
});

describe('buildFieldUpdateData', () => {
  it('includes truthy names and an explicit company_id', () => {
    const data = buildFieldUpdateData({
      ...emptySelections(),
      first_name: 'Ada',
      last_name: 'Lovelace',
      company_id: 'co-1',
    });

    expect(data).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      company_id: 'co-1',
    });
  });

  it('preserves a null company_id so the user can clear employment', () => {
    const data = buildFieldUpdateData({
      ...emptySelections(),
      first_name: 'Ada',
      company_id: null,
    });

    expect(data).toEqual({ first_name: 'Ada', company_id: null });
    expect(data).not.toHaveProperty('last_name');
  });

  it('omits empty names', () => {
    const data = buildFieldUpdateData(emptySelections());
    expect(data).toEqual({ company_id: null });
  });
});

describe('overlayFieldSelections', () => {
  it('lets explicit picks override filled duplicate scalars', () => {
    const merged = overlayFieldSelections(
      {
        first_name: 'Ada',
        last_name: 'King',
        job_title: 'Analyst',
        company_id: 'co-acme',
      },
      { first_name: 'Ann', last_name: 'Lovelace', company_id: null }
    );

    expect(merged.first_name).toBe('Ann');
    expect(merged.last_name).toBe('Lovelace');
    expect(merged.company_id).toBeNull();
    expect(merged.job_title).toBe('Analyst');
  });

  it('keeps filled fields that the N-way UI cannot select', () => {
    const merged = overlayFieldSelections(
      {
        first_name: 'Ada',
        linkedin_url: 'https://linkedin.com/in/ada',
        headline: 'Analytical Engine',
      },
      { first_name: 'Ada' }
    );

    expect(merged.linkedin_url).toBe('https://linkedin.com/in/ada');
    expect(merged.headline).toBe('Analytical Engine');
  });

  it('property: every selection key wins over the filled bag', () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), fc.string()),
        fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), fc.string()),
        (filled, selections) => {
          const merged = overlayFieldSelections(filled, selections);
          for (const [key, value] of Object.entries(selections)) {
            expect(merged[key]).toBe(value);
          }
        }
      )
    );
  });
});

describe('DW-1317: primary email/phone of an N-way merge', () => {
  const values: Record<string, string> = {
    'em-old': 'Gil@Old-Ott.io',
    'em-new': 'gil@ott.io',
    'ph-old': '+41 79 111 11 11',
    'ph-new': '+41792222222',
  };
  const readValue = async (id: string) => values[id] ?? null;
  const selections = (emails: string[], phones: string[]) => ({
    ...emptySelections(),
    selected_email_ids: emails,
    selected_phone_ids: phones,
  });

  it('re-points email and phone that name an unticked entity at the first selected one', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { email: 'gil@old-ott.io', phone: '+41791111111' },
      selections: selections(['em-new'], ['ph-new']),
      droppedIds: { email: ['em-old'], phone: ['ph-old'] },
      readValue,
    });
    expect(patch).toEqual({ email: 'gil@ott.io', phone: '+41792222222' });
  });

  it('clears the property when nothing of that kind is selected', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { email: 'gil@old-ott.io' },
      selections: selections([], []),
      droppedIds: { email: ['em-old'], phone: [] },
      readValue,
    });
    expect(patch).toEqual({ email: null });
  });

  it('leaves a value that a selected entity still carries', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { email: 'GIL@ott.io ', phone: '+41 79 222 22 22' },
      selections: selections(['em-new'], ['ph-new']),
      droppedIds: { email: ['em-old'], phone: ['ph-old'] },
      readValue,
    });
    expect(patch).toEqual({});
  });

  it('leaves a value no unticked entity carries (a property-only email the dialog never offered)', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { email: 'only@property.io', phone: '' },
      selections: selections([], []),
      droppedIds: { email: ['em-old'], phone: ['ph-old'] },
      readValue,
    });
    expect(patch).toEqual({});
  });

  it('skips missing or non-string properties and unreadable entities', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { email: 42 },
      selections: selections(['missing'], []),
      droppedIds: { email: ['missing'], phone: [] },
      readValue,
    });
    expect(patch).toEqual({});
  });

  it('drops unticked values from the emails / phones lists, whatever the element shape', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: {
        emails: [
          'GIL@old-ott.io',
          { address: 'gil@ott.io', type: 'work' },
          { value: 'gil@old-ott.io' },
          { label: 'no value' },
          7,
        ],
        phones: [{ number: '+41 79 111 11 11' }, '+41792222222'],
      },
      selections: selections(['em-new'], ['ph-new']),
      droppedIds: { email: ['em-old'], phone: ['ph-old'] },
      readValue,
    });
    expect(patch).toEqual({
      emails: [
        { address: 'gil@ott.io', type: 'work' },
        { label: 'no value' },
        7,
      ],
      phones: ['+41792222222'],
    });
  });

  it('leaves the lists alone when nothing in them was unticked', async () => {
    const patch = await buildPrimaryMethodPatch({
      properties: { emails: ['gil@ott.io'], phones: 'not a list' },
      selections: selections(['em-new'], []),
      droppedIds: { email: ['em-old'], phone: ['ph-old'] },
      readValue,
    });
    expect(patch).toEqual({});
  });

  it("collects the candidates' unticked email and phone entities only", async () => {
    const relations: Record<
      string,
      Array<{ relation_type: string; to_entity_id: string }>
    > = {
      rep: [
        { relation_type: 'has_email', to_entity_id: 'em-old' },
        { relation_type: 'works_at', to_entity_id: 'co-1' },
      ],
      dup: [
        { relation_type: 'has_email', to_entity_id: 'em-new' },
        { relation_type: 'has_phone', to_entity_id: 'ph-old' },
        { relation_type: 'has_meeting_id', to_entity_id: 'm-1' },
      ],
    };
    const dropped = await collectUnselectedMethodIds({
      entityIds: ['rep', 'dup'],
      selections: selections(['em-new'], []),
      getOutgoingRelations: async (id) => relations[id] ?? [],
    });
    expect(dropped).toEqual({ email: ['em-old'], phone: ['ph-old'] });
  });

  it('entityPropertyReader returns string values only', async () => {
    const read = entityPropertyReader({
      getEntity: async (id: string) => ({
        data: { properties: { address: id === 'a' ? 'a@x.io' : 7 } },
      }),
    });
    expect(await read('a', 'address')).toBe('a@x.io');
    expect(await read('b', 'address')).toBeNull();
  });

  it('outgoingRelationReader returns the relations and throws on a failed read', async () => {
    const getEntityRelations = vi
      .fn()
      .mockResolvedValueOnce({
        success: true,
        data: [{ relation_type: 'has_email', to_entity_id: 'e' }],
      })
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false, error: 'locked' });
    const read = outgoingRelationReader({ getEntityRelations });
    expect(await read('a')).toEqual([
      { relation_type: 'has_email', to_entity_id: 'e' },
    ]);
    expect(getEntityRelations).toHaveBeenCalledWith('a', 'outgoing');
    expect(await read('b')).toEqual([]);
    await expect(read('c')).rejects.toThrow(
      /Failed to load relations of c for merge: locked/
    );
  });
});

describe('buildSelectionUpdateData (N-way merge property write)', () => {
  it('overlays the picks and the primary-email patch on the filled properties; history keeps only the picks', async () => {
    const relations: Record<
      string,
      Array<{ relation_type: string; to_entity_id: string }>
    > = {
      rep: [{ relation_type: 'has_email', to_entity_id: 'em-old' }],
      dup: [{ relation_type: 'has_email', to_entity_id: 'em-new' }],
    };
    const addresses: Record<string, string> = {
      'em-old': 'old@ott.io',
      'em-new': 'new@ott.io',
    };
    const result = await buildSelectionUpdateData({
      filled: { first_name: 'Gill', email: 'old@ott.io', job_title: 'CTO' },
      selections: {
        ...emptySelections(),
        first_name: 'Gil',
        selected_email_ids: ['em-new'],
      },
      entityIds: ['rep', 'dup'],
      entityService: {
        getEntity: async (id: string) => ({
          data: { properties: { address: addresses[id] } },
        }),
      },
      relationshipService: {
        getEntityRelations: async (id: string) => ({
          success: true,
          data: relations[id] ?? [],
        }),
      },
    });

    expect(result.fieldUpdateData).toEqual({
      first_name: 'Gil',
      company_id: null,
    });
    expect(result.updateData).toEqual({
      first_name: 'Gil',
      company_id: null,
      email: 'new@ott.io',
      job_title: 'CTO',
    });
  });
});
