// SPDX-License-Identifier: EUPL-1.2
/**
 * AttributeDefinitionService (contract AC-020..AC-022, AC-014).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import {
  AttributeDefinitionService,
  slugify,
} from '../../../../../src/services/kg/records/AttributeDefinitionService';
import { AttributeDefinitionRepository } from '../../../../../src/repositories/AttributeDefinitionRepository';
import { ValidationError } from '../../../../../src/utils/errors';
import { createRecordsDb, type RecordsDb } from './helpers/recordsDb';

describe('AttributeDefinitionService', () => {
  let db: RecordsDb;
  let service: AttributeDefinitionService;
  let seq: number;

  beforeEach(() => {
    db = createRecordsDb();
    seq = 0;
    service = new AttributeDefinitionService({
      db: db.access,
      definitions: new AttributeDefinitionRepository(db.access),
      now: () => 1000,
      newId: () => `id-${++seq}`,
    });
  });

  afterEach(() => db.close());

  describe('slugify', () => {
    it.each([
      ['Tier', 'tier'],
      ['  Deal Size (CHF) ', 'deal_size_chf'],
      ['Première rencontre', 'premiere_rencontre'],
      ['2024 goal', 'f_2024_goal'],
      ['!!!', 'field'],
    ])('%s -> %s', (title, slug) => {
      expect(slugify(title)).toBe(slug);
    });
  });

  describe('create (AC-020)', () => {
    it('creates a Contact select attribute with ordered options in one go', () => {
      const created = service.create({
        entity_type: 'Contact',
        title: 'Tier',
        field_type: 'select',
        options: [{ title: 'A', color: 'green' }, { title: 'B' }],
      });
      expect(created).toMatchObject({
        id: 'id-1',
        entity_type: 'Contact',
        api_slug: 'tier',
        title: 'Tier',
        field_type: 'select',
        position: 0,
        created_at: 1000,
      });
      expect(
        created.options.map((o) => [o.title, o.color, o.position])
      ).toEqual([
        ['A', 'green', 0],
        ['B', 'gray', 1],
      ]);
    });

    it('suffixes a colliding slug and appends the position', () => {
      service.create({
        entity_type: 'Contact',
        title: 'Tier',
        field_type: 'text',
      });
      const second = service.create({
        entity_type: 'Contact',
        title: 'tier',
        field_type: 'text',
      });
      const third = service.create({
        entity_type: 'Contact',
        title: 'TIER',
        field_type: 'text',
      });
      expect([second.api_slug, third.api_slug]).toEqual(['tier_2', 'tier_3']);
      expect(third.position).toBe(2);
    });

    it('rolls back the definition when an option insert fails', () => {
      expect(() =>
        service.create({
          entity_type: 'Contact',
          title: 'Tier',
          field_type: 'select',
          options: [{ title: 'A' }, { title: 'A' }],
        })
      ).toThrow(ValidationError);
      expect(service.list({ entity_type: 'Contact' })).toEqual([]);
    });

    it.each([
      [{ entity_type: 'Company', title: 'X', field_type: 'text' }],
      [{ entity_type: 'Contact', title: '   ', field_type: 'text' }],
      [{ entity_type: 'Contact', title: 'x'.repeat(121), field_type: 'text' }],
      [{ entity_type: 'Contact', title: 'X', field_type: 'currency' }],
      [
        {
          entity_type: 'Contact',
          title: 'X',
          field_type: 'text',
          options: [{ title: 'A' }],
        },
      ],
      [
        {
          entity_type: 'Contact',
          title: 'X',
          field_type: 'select',
          options: [{ title: ' ' }],
        },
      ],
    ])('rejects %j', (input) => {
      expect(() => service.create(input as never)).toThrow(ValidationError);
    });
  });

  describe('list (AC-021)', () => {
    it('returns live definitions by position, archived only on request', () => {
      service.create({
        entity_type: 'Contact',
        title: 'One',
        field_type: 'text',
      });
      const two = service.create({
        entity_type: 'Contact',
        title: 'Two',
        field_type: 'number',
      });
      db.raw
        .prepare(
          'UPDATE attribute_definitions SET is_archived = 1 WHERE id = ?'
        )
        .run(two.id);
      expect(
        service.list({ entity_type: 'Contact' }).map((d) => d.title)
      ).toEqual(['One']);
      expect(
        service
          .list({ entity_type: 'Contact', include_archived: true })
          .map((d) => d.title)
      ).toEqual(['One', 'Two']);
    });
  });

  describe('upsertOption (AC-022)', () => {
    it('adds an option at the next position and renames it', () => {
      const tier = service.create({
        entity_type: 'Contact',
        title: 'Tier',
        field_type: 'select',
        options: [{ title: 'A' }],
      });
      const added = service.upsertOption({
        attribute_id: tier.id,
        option: { title: 'B', color: 'blue' },
      });
      expect(added).toMatchObject({ title: 'B', color: 'blue', position: 1 });
      const renamed = service.upsertOption({
        attribute_id: tier.id,
        option: { id: added.id, title: 'B+', position: 7 },
      });
      expect(renamed).toMatchObject({
        id: added.id,
        title: 'B+',
        color: 'blue',
        position: 7,
      });
    });

    it('rejects a non-select attribute, an unknown attribute, a foreign option and a duplicate title', () => {
      const text = service.create({
        entity_type: 'Contact',
        title: 'Notes',
        field_type: 'text',
      });
      const tier = service.create({
        entity_type: 'Contact',
        title: 'Tier',
        field_type: 'select',
        options: [{ title: 'A' }],
      });
      const other = service.create({
        entity_type: 'Contact',
        title: 'Other',
        field_type: 'select',
        options: [{ title: 'Z' }],
      });
      expect(() =>
        service.upsertOption({ attribute_id: text.id, option: { title: 'A' } })
      ).toThrow(ValidationError);
      expect(() =>
        service.upsertOption({
          attribute_id: 'missing',
          option: { title: 'A' },
        })
      ).toThrow(ValidationError);
      expect(() =>
        service.upsertOption({
          attribute_id: tier.id,
          option: { id: other.options[0].id, title: 'hijack' },
        })
      ).toThrow(ValidationError);
      expect(() =>
        service.upsertOption({ attribute_id: tier.id, option: { title: 'A' } })
      ).toThrow(ValidationError);
    });
  });
});
