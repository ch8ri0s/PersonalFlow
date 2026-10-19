// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed-records IPC handlers (slice 1a): channel set, Zod boundary,
 * SERVICE_UNAVAILABLE, ValidationError → VALIDATION_ERROR, and that `set_by`
 * is always 'user' from the renderer (it is never taken from the payload).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerRecordsHandlers } from '../../../src/electron/handlers/migrated/recordsHandlers';
import type { RecordsHandlerServices } from '../../../src/electron/handlers/migrated/records-services.types';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { ValidationError } from '../../../src/utils/errors';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const CHANNELS = [
  'kg:attribute:list',
  'kg:attribute:create',
  'kg:attribute:option:upsert',
  'kg:attribute:value:set',
  'kg:records:query',
  'kg:view:list',
  'kg:view:create',
  'kg:view:update',
  'kg:history:field',
];

describe('records IPC handlers', () => {
  let factory: IPCHandlerFactory;
  let registered: Map<string, any>;
  let services: RecordsHandlerServices;

  const call = (channel: string, params: unknown) => {
    const config = registered.get(channel);
    const parsed = config.schema.safeParse(params);
    if (!parsed.success) return { schemaRejected: true };
    return config.handler(parsed.data);
  };

  beforeEach(() => {
    ({ factory, registeredHandlers: registered } = makeMockFactory());
    services = {
      attributeDefinitions: {
        list: vi.fn().mockReturnValue([{ id: 'a1' }]),
        create: vi.fn().mockReturnValue({ id: 'a1' }),
        upsertOption: vi.fn().mockReturnValue({ id: 'o1' }),
      } as any,
      attributeValues: {
        setValues: vi.fn().mockReturnValue({ changed: ['a1'] }),
      } as any,
      recordsQuery: {
        query: vi.fn().mockReturnValue({ rows: [], total: 0 }),
      } as any,
      savedViews: {
        list: vi.fn().mockReturnValue([]),
        create: vi.fn().mockReturnValue({ id: 'v1' }),
        update: vi.fn().mockReturnValue({ id: 'v1' }),
      } as any,
      fieldHistory: { forField: vi.fn().mockReturnValue([]) } as any,
    };
    registerRecordsHandlers(factory, services);
  });

  it('registers exactly the slice-1a channels', () => {
    expectRegisteredChannels(factory, CHANNELS);
  });

  it('kg:attribute:list delegates with include_archived defaulting to false', async () => {
    expect(await call('kg:attribute:list', { entity_type: 'Contact' })).toEqual(
      {
        success: true,
        data: [{ id: 'a1' }],
      }
    );
    expect(services.attributeDefinitions!.list).toHaveBeenCalledWith({
      entity_type: 'Contact',
      include_archived: false,
    });
    expect(call('kg:attribute:list', { entity_type: 'Company' })).toEqual({
      schemaRejected: true,
    });
  });

  it('kg:attribute:create maps target.entity_type and validates the payload', async () => {
    await call('kg:attribute:create', {
      target: { entity_type: 'Contact' },
      title: 'Tier',
      field_type: 'select',
      options: [{ title: 'A', color: 'green' }],
    });
    expect(services.attributeDefinitions!.create).toHaveBeenCalledWith({
      entity_type: 'Contact',
      title: 'Tier',
      field_type: 'select',
      description: undefined,
      options: [{ title: 'A', color: 'green' }],
    });
    for (const bad of [
      { target: { entity_type: 'Contact' }, title: 'X', field_type: 'blob' },
      { target: { list_id: 'l1' }, title: 'X', field_type: 'text' },
      { target: { entity_type: 'Contact' }, title: '', field_type: 'text' },
      {
        target: { entity_type: 'Contact' },
        title: 'X',
        field_type: 'select',
        options: [{ title: 'A', color: '#fff' }],
      },
    ]) {
      expect(call('kg:attribute:create', bad)).toEqual({
        schemaRejected: true,
      });
    }
  });

  it('kg:attribute:option:upsert delegates', async () => {
    const result = await call('kg:attribute:option:upsert', {
      attribute_id: 'a1',
      option: { title: 'B' },
    });
    expect(result).toEqual({ success: true, data: { id: 'o1' } });
  });

  it('kg:attribute:value:set always writes as the user', async () => {
    await call('kg:attribute:value:set', {
      entity_id: 'c1',
      values: { a1: 'o1', a2: null, a3: 4 },
      set_by: 'agent:evil',
    });
    expect(services.attributeValues!.setValues).toHaveBeenCalledWith({
      entity_id: 'c1',
      values: { a1: 'o1', a2: null, a3: 4 },
      set_by: 'user',
    });
    expect(
      call('kg:attribute:value:set', {
        entity_id: 'c1',
        values: { a1: { nested: 1 } },
      })
    ).toEqual({
      schemaRejected: true,
    });
  });

  it('kg:records:query applies the page defaults and caps', async () => {
    await call('kg:records:query', { entity_type: 'Contact', view_config: {} });
    expect(services.recordsQuery!.query).toHaveBeenCalledWith({
      entity_type: 'Contact',
      view_config: {},
      limit: 50,
      offset: 0,
    });
    expect(
      call('kg:records:query', {
        entity_type: 'Contact',
        view_config: {},
        limit: 201,
      })
    ).toEqual({
      schemaRejected: true,
    });
  });

  it('kg:view:* delegate', async () => {
    await call('kg:view:list', { entity_type: 'Contact' });
    expect(services.savedViews!.list).toHaveBeenCalledWith({
      entity_type: 'Contact',
    });
    await call('kg:view:create', {
      entity_type: 'Contact',
      name: 'Tier A',
      config: { filter: null },
    });
    expect(services.savedViews!.create).toHaveBeenCalledWith({
      entity_type: 'Contact',
      name: 'Tier A',
      config: { filter: null },
    });
    await call('kg:view:update', { id: 'v1', patch: { name: 'B' } });
    expect(services.savedViews!.update).toHaveBeenCalledWith({
      id: 'v1',
      patch: { name: 'B' },
    });
    expect(call('kg:view:update', { id: 'v1', patch: {} })).toEqual({
      schemaRejected: true,
    });
  });

  it('kg:history:field delegates', async () => {
    await call('kg:history:field', { entity_id: 'c1', field: 'attr:a1' });
    expect(services.fieldHistory!.forField).toHaveBeenCalledWith({
      entity_id: 'c1',
      field: 'attr:a1',
    });
  });

  it('maps a ValidationError to VALIDATION_ERROR and other errors to their message', async () => {
    (services.attributeValues!.setValues as any).mockImplementationOnce(() => {
      throw new ValidationError(
        'Invalid value for attribute: expected a finite number'
      );
    });
    expect(
      await call('kg:attribute:value:set', {
        entity_id: 'c1',
        values: { a1: 'x' },
      })
    ).toEqual({
      success: false,
      error: 'Invalid value for attribute: expected a finite number',
      code: 'VALIDATION_ERROR',
    });
    (services.recordsQuery!.query as any).mockImplementationOnce(() => {
      throw new Error('db exploded');
    });
    expect(
      await call('kg:records:query', {
        entity_type: 'Contact',
        view_config: {},
      })
    ).toEqual({
      success: false,
      error: 'db exploded',
    });
    (services.savedViews!.list as any).mockImplementationOnce(() => {
      throw 'boom';
    });
    expect(await call('kg:view:list', { entity_type: 'Contact' })).toEqual({
      success: false,
      error: 'kg:view:list failed',
    });
  });

  it('returns SERVICE_UNAVAILABLE for every channel when services are absent', async () => {
    const kit = makeMockFactory();
    registerRecordsHandlers(kit.factory, {});
    const payloads: Record<string, unknown> = {
      'kg:attribute:list': { entity_type: 'Contact' },
      'kg:attribute:create': {
        target: { entity_type: 'Contact' },
        title: 'X',
        field_type: 'text',
      },
      'kg:attribute:option:upsert': {
        attribute_id: 'a1',
        option: { title: 'B' },
      },
      'kg:attribute:value:set': { entity_id: 'c1', values: { a1: 1 } },
      'kg:records:query': { entity_type: 'Contact', view_config: {} },
      'kg:view:list': { entity_type: 'Contact' },
      'kg:view:create': { entity_type: 'Contact', name: 'X', config: {} },
      'kg:view:update': { id: 'v1', patch: { name: 'X' } },
      'kg:history:field': { entity_id: 'c1', field: 'attr:a1' },
    };
    for (const channel of CHANNELS) {
      const config = kit.registeredHandlers.get(channel)!;
      const result = await config.handler(
        config.schema.parse(payloads[channel])
      );
      expect(result).toMatchObject({
        success: false,
        code: 'SERVICE_UNAVAILABLE',
      });
    }
  });
});
