/**
 * IPCHandlerFactory `requires` option: the factory returns SERVICE_UNAVAILABLE
 * before the handler runs when the required service is missing, and hands the
 * resolved service to the handler otherwise. Invokes the real ipcMain callback.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { z } from 'zod';
import type { IpcMainInvokeEvent } from 'electron';

import { ipcMain } from 'electron';
import {
  IPCHandlerFactory,
  allServices,
  bindServiceRequirement,
} from '../../../src/electron/handlers/ipcHandlerFactory';
import { defaultIPCSecurityConfig } from '../../../src/electron/handlers/securityConfig';

const CHANNEL = 'test:requires';

const event = {
  sender: { id: 1 },
  senderFrame: { url: 'app://./index.html' },
} as unknown as IpcMainInvokeEvent;

function makeFactory(): IPCHandlerFactory {
  return new IPCHandlerFactory({ getCurrentUserId: () => 'user-1' } as any, {
    ...defaultIPCSecurityConfig,
    channelWhitelist: ['test:*'],
  });
}

/** The callback the factory passed to ipcMain.handle for CHANNEL. */
function invokeRegistered(params: unknown): Promise<any> {
  const call = vi
    .mocked(ipcMain.handle)
    .mock.calls.find(([channel]) => channel === CHANNEL);
  if (!call) throw new Error(`${CHANNEL} not registered`);
  return (call[1] as (e: IpcMainInvokeEvent, p: unknown) => Promise<any>)(
    event,
    params
  );
}

describe('IPCHandlerFactory requires option', () => {
  let factory: IPCHandlerFactory;

  beforeEach(() => {
    vi.mocked(ipcMain.handle).mockClear();
    factory = makeFactory();
  });

  it('returns SERVICE_UNAVAILABLE with the configured message and skips the handler', async () => {
    const handler = vi.fn();
    factory.register({
      channel: CHANNEL,
      requires: { service: () => null, error: 'Widget service not available' },
      handler,
    });

    const result = await invokeRegistered({});

    expect(handler).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      success: false,
      error: 'Widget service not available',
      code: 'SERVICE_UNAVAILABLE',
    });
    // Still decorated like any handler result.
    expect(result.correlationId).toEqual(expect.any(String));
    expect(result.requestId).toEqual(expect.any(String));
  });

  it('passes the resolved service to the handler as the fourth argument', async () => {
    const widgetService = { get: vi.fn().mockResolvedValue('w-1') };
    factory.register({
      channel: CHANNEL,
      schema: z.object({ id: z.string() }),
      requires: {
        service: () => widgetService,
        error: 'Widget service not available',
      },
      handler: async (params, _event, _context, service) => ({
        success: true,
        data: await service.get(params.id),
      }),
    });

    const result = await invokeRegistered({ id: 'abc' });

    expect(widgetService.get).toHaveBeenCalledWith('abc');
    expect(result).toMatchObject({ success: true, data: 'w-1' });
  });

  it('resolves the service on every call, not once at registration', async () => {
    let current: { ping: () => string } | undefined;
    factory.register({
      channel: CHANNEL,
      requires: { service: () => current, error: 'late' },
      handler: async (_p, _e, _c, service) => ({
        success: true,
        data: service.ping(),
      }),
    });

    expect(await invokeRegistered({})).toMatchObject({
      success: false,
      code: 'SERVICE_UNAVAILABLE',
    });
    current = { ping: () => 'pong' };
    expect(await invokeRegistered({})).toMatchObject({
      success: true,
      data: 'pong',
    });
  });

  it('keeps validation ahead of the service check', async () => {
    factory.register({
      channel: CHANNEL,
      schema: z.object({ id: z.string() }),
      requires: { service: () => null, error: 'unavailable' },
      handler: vi.fn(),
    });

    const result = await invokeRegistered({ id: 42 });

    expect(result.code).toBe('VALIDATION_ERROR');
  });
});

describe('allServices', () => {
  it('returns the record when every service is present', () => {
    const a = { a: 1 };
    const b = { b: 2 };
    expect(allServices({ a, b })).toEqual({ a, b });
  });

  it('returns null when any service is missing', () => {
    expect(allServices({ a: { a: 1 }, b: undefined })).toBeNull();
    expect(allServices({ a: null, b: { b: 2 } })).toBeNull();
  });
});

describe('bindServiceRequirement', () => {
  it('forwards params, event and context unchanged when nothing is required', async () => {
    const handler = vi.fn().mockResolvedValue({ success: true });
    const bound = bindServiceRequirement({ handler });
    const context = { requestId: 'r' } as any;

    await bound({ x: 1 }, event, context);

    expect(handler).toHaveBeenCalledWith({ x: 1 }, event, context, undefined);
  });

  it('treats any falsy service as unavailable', async () => {
    const handler = vi.fn();
    const bound = bindServiceRequirement({
      requires: { service: () => undefined, error: 'gone' },
      handler,
    });

    expect(await bound({}, event, {} as any)).toEqual({
      success: false,
      error: 'gone',
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('requires as an ordered list', () => {
  const first = { name: 'first' };
  const second = { name: 'second' };

  it('answers with the first missing requirement, in order', async () => {
    const handler = vi.fn();
    const bound = bindServiceRequirement({
      requires: [
        { service: () => first, error: 'First not available' },
        { service: () => null, error: 'Second not available' },
        { service: () => null, error: 'Third not available' },
      ],
      handler,
    });

    expect(await bound({}, event, {} as any)).toEqual({
      success: false,
      error: 'Second not available',
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('hands the handler a tuple of resolved services', async () => {
    const factory = makeFactory();
    vi.mocked(ipcMain.handle).mockClear();
    factory.register({
      channel: CHANNEL,
      requires: [
        { service: () => first, error: 'First not available' },
        { service: () => second, error: 'Second not available' },
      ],
      handler: async (_p, _e, _c, [a, b]) => ({
        success: true,
        data: `${a.name}+${b.name}`,
      }),
    });

    expect(await invokeRegistered({})).toMatchObject({
      success: true,
      data: 'first+second',
    });
  });
});
