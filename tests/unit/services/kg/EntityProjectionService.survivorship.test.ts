// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityProjectionService — Story 52.5 Phase B read-overlay tests.
 *
 * Verifies the golden-view overlay wired into `projectContact` (and, by the
 * same `applySurvivorship` code path, the batch projection methods):
 *   - a contact WITH raw source records gets the survivorship-decided value
 *   - a contact with NO source records falls back to `entity.properties`
 *     untouched (AC8 — the non-regression guarantee for this phase)
 *   - the flat Contact shape returned by `transformEntityToContact` is
 *     unchanged either way
 */
import { describe, it, expect } from 'vitest';
import { EntityProjectionService } from '../../../../src/services/kg/EntityProjectionService';
import { SurvivorshipService } from '../../../../src/services/kg/workflows/survivorship/SurvivorshipService';
import type { ContactSourceRecord } from '../../../../src/repositories/ContactSourceRecordRepository';
import type { FieldPin } from '../../../../src/repositories/FieldPinRepository';
import type { Entity } from '../../../../src/types/kg/entity.types';

function makeDb(): any {
  return {
    prepare: () => ({ all: () => [], get: () => undefined, run: () => {} }),
    all: async () => [],
  };
}

function makeContact(overrides: Partial<Entity> & { id: string }): Entity {
  return {
    type: 'Contact',
    name: null,
    properties: {},
    confidence: 1,
    is_current: 1,
    ...overrides,
  } as Entity;
}

function sourceRecord(
  overrides: Partial<ContactSourceRecord> & {
    connector: ContactSourceRecord['connector'];
    payload: Record<string, unknown>;
    observedAt: number;
  }
): ContactSourceRecord {
  return {
    id: `sr-${overrides.connector}-${overrides.observedAt}`,
    entityId: 'c1',
    remoteId: null,
    provenance: null,
    createdAt: overrides.observedAt,
    updatedAt: overrides.observedAt,
    ...overrides,
    source: overrides.source ?? overrides.connector,
  };
}

function repoWithRecords(records: ContactSourceRecord[]): any {
  return {
    getLiveByEntity: (entityId: string) =>
      records.filter((r) => r.entityId === entityId),
  };
}

describe('EntityProjectionService — Story 52.5 Phase B read overlay', () => {
  describe('AC3: contact WITH source records shows the survivorship-decided value', () => {
    it('manual beats linkedin for a single-value field', async () => {
      const entity = makeContact({
        id: 'c1',
        properties: { first_name: 'Jane', company: 'Stale Co' },
      });
      const records = [
        sourceRecord({
          connector: 'linkedin',
          payload: { company: 'LinkedIn Co' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'manual',
          payload: { company: 'Manual Co' },
          observedAt: 1000,
        }),
      ];
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: { getByEntity: () => [] as FieldPin[] } as any,
      });

      const result = await service.projectContact(entity);

      expect(result.company).toBe('Manual Co');
      // Flat Contact shape is unchanged — still camelCase, still has the
      // fields transformEntityToContact always produces.
      expect(result.firstName).toBe('Jane');
      expect(result.id).toBe('c1');
    });
  });

  describe('AC8: contact with NO source records falls back to entity.properties untouched', () => {
    it('returns the pre-existing property value when contactSourceRecordRepo has nothing for this entity', async () => {
      const entity = makeContact({
        id: 'c2',
        properties: { first_name: 'Jane', company: 'Existing Co' },
      });
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords([]), // nothing for c2
      });

      const result = await service.projectContact(entity);

      expect(result.company).toBe('Existing Co');
      expect(result.firstName).toBe('Jane');
    });

    it('behaves identically to the pre-Phase-B path when survivorship deps are entirely unwired', async () => {
      const entity = makeContact({
        id: 'c3',
        properties: { first_name: 'Jane', last_name: 'Doe', company: 'Acme' },
      });
      // No deps object passed at all — the optional 3rd constructor param
      // defaults to {}, matching every pre-Phase-B call site.
      const service = new EntityProjectionService(makeDb(), null);

      const result = await service.projectContact(entity);

      expect(result.firstName).toBe('Jane');
      expect(result.lastName).toBe('Doe');
      expect(result.company).toBe('Acme');
    });
  });

  describe('error resilience: a survivorship failure must not blank the contact', () => {
    it('falls back to entity.properties when contactSourceRecordRepo.getLiveByEntity throws', async () => {
      const entity = makeContact({
        id: 'c4',
        properties: { first_name: 'Jane', company: 'Safe Co' },
      });
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: {
          getLiveByEntity: () => {
            throw new Error('db unavailable');
          },
        } as any,
      });

      const result = await service.projectContact(entity);

      expect(result.company).toBe('Safe Co');
    });
  });

  describe('workflow edits without a manual source record are overlaid', () => {
    it('shows the Apple first_name instead of the stored user edit', async () => {
      const entity = makeContact({
        id: 'c1',
        properties: { first_name: 'John', last_name: 'Smith' },
      });
      const records = [
        sourceRecord({
          connector: 'apple',
          payload: { first_name: 'Jon', last_name: 'Smith' },
          observedAt: 1000,
        }),
      ];
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: { getByEntity: () => [] as FieldPin[] } as any,
      });

      const result = await service.projectContact(entity);

      expect(result.firstName).toBe('Jon');
    });

    it('shows the user edit once a manual source record exists', async () => {
      const entity = makeContact({
        id: 'c1',
        properties: { first_name: 'John', last_name: 'Smith' },
      });
      const records = [
        sourceRecord({
          connector: 'apple',
          payload: { first_name: 'Jon', last_name: 'Smith' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'manual',
          payload: { first_name: 'John' },
          observedAt: 2000,
        }),
      ];
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: { getByEntity: () => [] as FieldPin[] } as any,
      });

      const result = await service.projectContact(entity);

      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Smith');
    });
  });

  describe('merge pins beat the survivor source-record payload', () => {
    it('shows the merge-selected first_name instead of the Apple payload', async () => {
      const entity = makeContact({
        id: 'c1',
        properties: { first_name: 'John', last_name: 'Smith' },
      });
      const records = [
        sourceRecord({
          connector: 'apple',
          payload: { first_name: 'Jon', last_name: 'Smith' },
          observedAt: 1000,
        }),
      ];
      const service = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: {
          getByEntity: () =>
            [
              {
                entityId: 'c1',
                field: 'first_name',
                value: 'John',
                pinnedAt: 2000,
              },
            ] as FieldPin[],
        } as any,
      });

      const result = await service.projectContact(entity);

      expect(result.firstName).toBe('John');
      expect(result.lastName).toBe('Smith');
    });

    it('without a pin, a newer reassigned Apple payload hides the merge-kept company', async () => {
      const entity = makeContact({
        id: 'c1',
        properties: { first_name: 'Jon', last_name: 'Smith', company: 'Acme' },
      });
      const records = [
        sourceRecord({
          connector: 'apple',
          payload: { first_name: 'Jon', last_name: 'Smith', company: 'Acme' },
          observedAt: 1000,
        }),
        sourceRecord({
          connector: 'apple',
          remoteId: 'apple-loser',
          payload: {
            first_name: 'John',
            last_name: 'Smith',
            company: 'Globex',
          },
          observedAt: 2000,
        }),
      ];
      const unpinned = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: { getByEntity: () => [] as FieldPin[] } as any,
      });
      const hidden = await unpinned.projectContact(entity);
      expect(hidden.company).toBe('Globex');
      expect(hidden.firstName).toBe('John');

      const pinned = new EntityProjectionService(makeDb(), null, {
        survivorshipService: new SurvivorshipService(),
        contactSourceRecordRepo: repoWithRecords(records),
        fieldPinRepo: {
          getByEntity: () =>
            [
              {
                entityId: 'c1',
                field: 'company',
                value: 'Acme',
                pinnedAt: 3000,
              },
              {
                entityId: 'c1',
                field: 'first_name',
                value: 'Jon',
                pinnedAt: 3000,
              },
            ] as FieldPin[],
        } as any,
      });
      const kept = await pinned.projectContact(entity);
      expect(kept.company).toBe('Acme');
      expect(kept.firstName).toBe('Jon');
    });
  });
});
