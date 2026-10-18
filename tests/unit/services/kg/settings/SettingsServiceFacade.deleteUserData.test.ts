// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SettingsServiceFacade } from '../../../../../src/services/kg/settings/SettingsServiceFacade';

/**
 * DW-180 / #788 — `deleteUserData` used to filter on `properties.user_id`,
 * which EntityQueryBuilder drops (not allowlisted), so the GDPR erasure
 * deleted EVERY user's Setting/Preference/Consent rows. It now loads each type
 * with `strict_properties: true` and deletes only rows whose `user_id`
 * exactly matches. These tests pin the query shape and the in-memory scope;
 * the real-SQLite end-to-end lives in
 * tests/integration/settings-delete-user-data-scope.test.ts.
 */

type Row = { id: string; type: string; properties?: Record<string, unknown> };

const ok = (entities: Row[]) => ({
  success: true,
  data: { entities, total: entities.length, limit: entities.length, offset: 0 },
});

describe('SettingsServiceFacade.deleteUserData (DW-180)', () => {
  let entityService: {
    queryEntities: ReturnType<typeof vi.fn>;
    deleteEntity: ReturnType<typeof vi.fn>;
  };
  let facade: SettingsServiceFacade;
  let rowsByType: Record<string, Row[]>;

  beforeEach(() => {
    rowsByType = {
      Setting: [
        { id: 'setting-a', type: 'Setting', properties: { user_id: 'user-a' } },
        { id: 'setting-b', type: 'Setting', properties: { user_id: 'user-b' } },
        { id: 'setting-global', type: 'Setting', properties: { key: 'theme' } },
      ],
      Preference: [
        { id: 'pref-a', type: 'Preference', properties: { user_id: 'user-a' } },
        { id: 'pref-b', type: 'Preference', properties: { user_id: 'user-b' } },
      ],
      Consent: [
        { id: 'consent-a', type: 'Consent', properties: { user_id: 'user-a' } },
        { id: 'consent-b', type: 'Consent', properties: { user_id: 'user-b' } },
        // Integration consent (ConsentService) — no user_id, not attributable.
        {
          id: 'consent-gmail',
          type: 'Consent',
          properties: { integration_type: 'gmail' },
        },
        // Malformed row with no properties at all — must not throw or match.
        { id: 'consent-bare', type: 'Consent' },
        // Prefix / case near-misses — the scope is an exact match.
        {
          id: 'consent-prefix',
          type: 'Consent',
          properties: { user_id: 'user-a2' },
        },
        {
          id: 'consent-case',
          type: 'Consent',
          properties: { user_id: 'USER-A' },
        },
      ],
    };

    entityService = {
      queryEntities: vi.fn(async (filters: { type: string }) =>
        ok(rowsByType[filters.type] ?? [])
      ),
      deleteEntity: vi.fn(async () => ({ success: true })),
    };

    facade = new SettingsServiceFacade(
      { isConnected: vi.fn(() => true) } as any,
      entityService
    );
  });

  const deletedIds = (): string[] =>
    entityService.deleteEntity.mock.calls.map((call) => call[0] as string);

  it('queries each type with strict_properties and no unallowlisted user_id key', async () => {
    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(true);
    expect(entityService.queryEntities).toHaveBeenCalledTimes(3);
    expect(entityService.queryEntities.mock.calls.map((c) => c[0])).toEqual([
      { type: 'Setting', strict_properties: true },
      { type: 'Preference', strict_properties: true },
      { type: 'Consent', strict_properties: true },
    ]);
    for (const [filters] of entityService.queryEntities.mock.calls) {
      expect(filters).not.toHaveProperty('properties');
    }
  });

  it("soft-deletes only the requested user's rows, attributing the delete to that user", async () => {
    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(true);
    expect(deletedIds()).toEqual(['setting-a', 'pref-a', 'consent-a']);
    for (const call of entityService.deleteEntity.mock.calls) {
      expect(call[1]).toBe('user-a');
    }
  });

  it('spares rows with no user_id and rows of other users', async () => {
    await facade.deleteUserData('user-b');

    expect(deletedIds()).toEqual(['setting-b', 'pref-b', 'consent-b']);
    expect(deletedIds()).not.toContain('setting-global');
    expect(deletedIds()).not.toContain('consent-gmail');
    expect(deletedIds()).not.toContain('consent-bare');
  });

  it('deletes nothing when the user owns no rows', async () => {
    const result = await facade.deleteUserData('user-nobody');

    expect(result.success).toBe(true);
    expect(entityService.queryEntities).toHaveBeenCalledTimes(3);
    expect(entityService.deleteEntity).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty string', ''],
    ['undefined', undefined],
    ['null', null],
    ['a number', 42],
  ])(
    'fails closed on %s user id: zero queries, zero deletes',
    async (_label, bad) => {
      const result = await facade.deleteUserData(bad as unknown as string);

      expect(result.success).toBe(false);
      expect(result.error).toContain('non-empty string user id');
      expect(entityService.queryEntities).not.toHaveBeenCalled();
      expect(entityService.deleteEntity).not.toHaveBeenCalled();
    }
  );

  it('fails closed when a query fails: stops before deleting that type or any later type', async () => {
    entityService.queryEntities.mockImplementation(
      async (filters: { type: string }) =>
        filters.type === 'Preference'
          ? { success: false, error: 'boom: preference query' }
          : ok(rowsByType[filters.type] ?? [])
    );

    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Preference');
    expect(result.error).toContain('boom: preference query');
    // Setting ran before the failure; Preference and Consent never deleted.
    expect(deletedIds()).toEqual(['setting-a']);
    expect(entityService.queryEntities).toHaveBeenCalledTimes(2);
  });

  it('fails closed when the first query fails: nothing is deleted', async () => {
    entityService.queryEntities.mockResolvedValue({ success: false });

    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Setting query failed');
    expect(result.error).toContain('unknown error');
    expect(entityService.queryEntities).toHaveBeenCalledTimes(1);
    expect(entityService.deleteEntity).not.toHaveBeenCalled();
  });

  it('fails closed when the query resolves to nothing', async () => {
    entityService.queryEntities.mockResolvedValue(undefined);

    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(false);
    expect(entityService.deleteEntity).not.toHaveBeenCalled();
  });

  // DW-270: the deleteEntity ServiceResult used to be dropped, so a failed
  // soft-delete still reported a successful erasure.
  it('fails closed when a soft-delete reports failure: attempts the whole type, then stops before later types', async () => {
    rowsByType.Preference = [
      { id: 'pref-a', type: 'Preference', properties: { user_id: 'user-a' } },
      { id: 'pref-a2', type: 'Preference', properties: { user_id: 'user-a' } },
      { id: 'pref-b', type: 'Preference', properties: { user_id: 'user-b' } },
    ];
    entityService.deleteEntity.mockImplementation(async (id: string) =>
      id === 'pref-a'
        ? { success: false, error: 'boom: pref-a delete' }
        : { success: true }
    );

    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Preference');
    expect(result.error).toContain('pref-a');
    expect(result.error).toContain('boom: pref-a delete');
    expect(result.error).not.toContain('pref-a2');
    // Every owned Preference row was attempted; Consent was never queried.
    expect(deletedIds()).toEqual(['setting-a', 'pref-a', 'pref-a2']);
    expect(entityService.queryEntities).toHaveBeenCalledTimes(2);
  });

  it('fails closed when a soft-delete resolves to nothing', async () => {
    entityService.deleteEntity.mockResolvedValue(undefined);

    const result = await facade.deleteUserData('user-a');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Setting');
    expect(result.error).toContain('unknown error');
    expect(deletedIds()).toEqual(['setting-a']);
    expect(entityService.queryEntities).toHaveBeenCalledTimes(1);
  });
});
