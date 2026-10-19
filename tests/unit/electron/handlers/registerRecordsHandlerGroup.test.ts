// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition of the typed-records handlers: real services over a real
 * SQLite handle, emitting through the injected AD-28 `GraphChangePort`
 * (contract AC-035), never by calling `broadcastKgChange` directly.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

const broadcastMock = vi.hoisted(() => vi.fn());
vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: broadcastMock,
}));

import { registerRecordsHandlerGroup } from '../../../../src/electron/handlers/registerRecordsHandlerGroup';
import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../../src/services/kg/graphChange';
import type { HandlerGroupServices } from '../../../../src/electron/handlers/handler-group-services.types';
import { makeMockFactory } from '../../handlers/helpers/handlerTestKit';
import {
  createRecordsDb,
  seedContact,
  type RecordsDb,
} from '../../services/kg/records/helpers/recordsDb';

describe('registerRecordsHandlerGroup', () => {
  let db: RecordsDb;

  beforeEach(() => {
    db = createRecordsDb();
    seedContact(db, 'c1', 'Ada');
    broadcastMock.mockReset();
  });

  afterEach(() => db.close());

  const register = (services: Partial<HandlerGroupServices>) => {
    const kit = makeMockFactory();
    (kit.factory.getMetrics as any).mockReturnValue({ totalHandlers: 0 });
    registerRecordsHandlerGroup(kit.factory, services as HandlerGroupServices);
    const invoke = (channel: string, params: unknown) => {
      const config = kit.registeredHandlers.get(channel)!;
      return config.handler(config.schema.parse(params));
    };
    return invoke;
  };

  it('wires live services: create a field, set it, read it back and broadcast once', async () => {
    const port: RecordingGraphChangePort = createRecordingGraphChangePort();
    const invoke = register({ db: db.access, graphChangePort: port });
    const created = await invoke('kg:attribute:create', {
      target: { entity_type: 'Contact' },
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A' }],
    });
    expect(created.success).toBe(true);
    const tier = created.data;
    const set = await invoke('kg:attribute:value:set', {
      entity_id: 'c1',
      values: { [tier.id]: tier.options[0].id },
    });
    expect(set).toEqual({ success: true, data: { changed: [tier.id] } });
    expect(port.changes).toEqual([
      { entity_type: 'contact', operation: 'updated', entity_ids: ['c1'] },
    ]);
    expect(broadcastMock).not.toHaveBeenCalled();

    const page = await invoke('kg:records:query', {
      entity_type: 'Contact',
      view_config: {},
    });
    expect(page.data.rows[0].values).toEqual({ [tier.id]: tier.options[0].id });
    const history = await invoke('kg:history:field', {
      entity_id: 'c1',
      field: `attr:${tier.id}`,
    });
    expect(history.data).toHaveLength(1);
    const view = await invoke('kg:view:create', {
      entity_type: 'Contact',
      name: 'All',
      config: {},
    });
    expect(view.success).toBe(true);
  });

  it('answers SERVICE_UNAVAILABLE without a database', async () => {
    const invoke = register({ db: null });
    expect(
      await invoke('kg:view:list', { entity_type: 'Contact' })
    ).toMatchObject({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  it('still writes without a port (non-Electron bags get a no-op port)', async () => {
    const invoke = register({ db: db.access });
    const created = await invoke('kg:attribute:create', {
      target: { entity_type: 'Contact' },
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A' }],
    });
    const tier = created.data;
    expect(
      await invoke('kg:attribute:value:set', {
        entity_id: 'c1',
        values: { [tier.id]: tier.options[0].id },
      })
    ).toEqual({ success: true, data: { changed: [tier.id] } });
    expect(broadcastMock).not.toHaveBeenCalled();
  });
});
