// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-361: the scan's state loader tells "loaded, no live record" (an empty
 * connector set: not same-source) from "not loaded" (no set: the matcher
 * decides, by repo or strings), and `scanPairOf` hands that through as is.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  createScanStateLoader,
  scanPairOf,
  type ScanStoredStateReader,
} from '../../../../../src/services/kg/workflows/duplicateScanFields';
import type { Entity } from '../../../../../src/types/kg';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function contact(id: string, source?: string): Entity {
  return {
    id,
    type: 'Contact',
    name: id,
    properties: { first_name: 'Hedy', last_name: 'Lamarr', source },
  } as unknown as Entity;
}

function reader(connectors: Record<string, string[]>): ScanStoredStateReader {
  return {
    loadStoredFieldsBatch: vi.fn(() => new Map()),
    loadLiveConnectors: vi.fn(
      () =>
        new Map(
          Object.entries(connectors).map(([id, list]) => [id, new Set(list)])
        )
    ),
  };
}

const db = {} as IDatabaseAccess;

describe('createScanStateLoader (DW-361)', () => {
  it('gives every loaded contact a set: its connectors, or empty when it has no live record', async () => {
    const load = createScanStateLoader(db, reader({ a: ['apple'] }));

    const state = await load([contact('a'), contact('b')]);

    expect([...(state.connectors.get('a') ?? [])]).toEqual(['apple']);
    expect(state.connectors.get('b')?.size).toBe(0);
  });

  it('leaves contacts unloaded (no set) when the load fails', async () => {
    const failing: ScanStoredStateReader = {
      loadStoredFieldsBatch: vi.fn(() => new Map()),
      loadLiveConnectors: vi.fn(() => {
        throw new Error('no such table: contact_source_records');
      }),
    };
    const load = createScanStateLoader(db, failing);

    const state = await load([contact('a'), contact('b')]);

    expect(state.connectors.has('a')).toBe(false);
    expect(state.connectors.has('b')).toBe(false);
  });

  it('leaves contacts past the deadline unloaded', async () => {
    const load = createScanStateLoader(db, reader({ a: ['apple'] }));

    const state = await load([contact('a')], { deadline: Date.now() - 1 });

    expect(state.connectors.has('a')).toBe(false);
  });
});

describe('scanPairOf (DW-361)', () => {
  it('passes an empty set for a loaded side with no record and nothing for an unloaded side', () => {
    const state = {
      fields: new Map(),
      connectors: new Map([['a', new Set<string>()]]),
    };

    const { ids } = scanPairOf(
      contact('a', 'apple'),
      contact('b', 'apple'),
      state
    );

    expect(ids.aConnectors?.size).toBe(0);
    expect(ids.bConnectors).toBeUndefined();
    expect(ids.aSource).toBe('apple');
    expect(ids.bSource).toBe('apple');
  });
});
