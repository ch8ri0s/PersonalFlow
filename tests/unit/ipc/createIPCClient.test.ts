// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createIPCClient,
  createDirectIPCClient,
  type ServiceResult,
} from '../../../src/renderer/src/ipc/createIPCClient';

// -------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------

const makeKg = (overrides: Partial<typeof mockKg> = {}) => ({
  invoke: vi.fn(),
  on: vi.fn(),
  off: vi.fn(),
  removeAllListeners: vi.fn(),
  ...overrides,
});

let mockKg = makeKg();

const setWindowKg = (kg: typeof mockKg | undefined) => {
  Object.defineProperty(globalThis, 'window', {
    value: kg !== undefined ? { kg } : {},
    writable: true,
    configurable: true,
  });
};

beforeEach(() => {
  mockKg = makeKg();
  setWindowKg(mockKg);
});

afterEach(() => {
  // Reset window to clean state
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

// -------------------------------------------------------------------
// createIPCClient — basic proxy behaviour
// -------------------------------------------------------------------

describe('createIPCClient', () => {
  describe('KG API availability', () => {
    it('returns {success: false, code: API_UNAVAILABLE} when window.kg is undefined', async () => {
      setWindowKg(undefined);

      const client = createIPCClient<{
        doSomething: () => Promise<ServiceResult>;
      }>('ns');
      const result = await (client as any).doSomething();

      expect(result.success).toBe(false);
      expect(result.code).toBe('API_UNAVAILABLE');
      expect(result.error).toMatch(/not available/i);
      expect(mockKg.invoke).not.toHaveBeenCalled();
    });

    it('returns {success: false, code: API_UNAVAILABLE} when window is undefined', async () => {
      Object.defineProperty(globalThis, 'window', {
        value: undefined,
        writable: true,
        configurable: true,
      });

      const client = createIPCClient<{
        doSomething: () => Promise<ServiceResult>;
      }>('ns');
      const result = await (client as any).doSomething();

      expect(result.success).toBe(false);
      expect(result.code).toBe('API_UNAVAILABLE');
    });
  });

  describe('successful invoke', () => {
    it('calls window.kg.invoke with the constructed channel name', async () => {
      mockKg.invoke.mockResolvedValue({ success: true, data: { id: '1' } });

      const client = createIPCClient<{
        getById: (id: string) => Promise<ServiceResult>;
      }>('contact');
      await (client as any).getById('uuid-123');

      expect(mockKg.invoke).toHaveBeenCalledWith('contact:getById', 'uuid-123');
    });

    it('returns ServiceResult passthrough when response has success field', async () => {
      const backendResult = {
        success: true,
        data: { name: 'Ada' },
        code: 'OK',
      };
      mockKg.invoke.mockResolvedValue(backendResult);

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'entity'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ name: 'Ada' });
    });

    it('wraps raw data response in {success: true, data: ...} when no success field', async () => {
      const rawResponse = { id: '42', label: 'test' };
      mockKg.invoke.mockResolvedValue(rawResponse);

      const client = createIPCClient<{ fetch: () => Promise<ServiceResult> }>(
        'search'
      );
      const result = await (client as any).fetch();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(rawResponse);
    });

    it('returns {success: false, code: INVALID_RESPONSE} for null response', async () => {
      mockKg.invoke.mockResolvedValue(null);

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.code).toBe('INVALID_RESPONSE');
    });

    it('returns {success: false, code: INVALID_RESPONSE} for string response', async () => {
      mockKg.invoke.mockResolvedValue('raw string');

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.code).toBe('INVALID_RESPONSE');
    });
  });

  describe('error handling', () => {
    it('returns {success: false, code: NOT_FOUND} when error contains "No handler registered"', async () => {
      mockKg.invoke.mockRejectedValue(
        new Error('No handler registered for channel')
      );

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.code).toBe('API_UNAVAILABLE');
      expect(result.error).toMatch(/No handler registered/);
    });

    it('returns {success: false, code: IPC_ERROR} for generic errors', async () => {
      mockKg.invoke.mockRejectedValue(new Error('Something went wrong'));

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.code).toBe('IPC_ERROR');
      expect(result.error).toBe('Something went wrong');
    });

    it('handles string errors', async () => {
      mockKg.invoke.mockRejectedValue('plain string error');

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.error).toBe('plain string error');
    });

    it('handles object errors with message property', async () => {
      mockKg.invoke.mockRejectedValue({ message: 'object error message' });

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.error).toBe('object error message');
    });

    it('handles unknown error types with fallback message', async () => {
      mockKg.invoke.mockRejectedValue(42);

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'ns'
      );
      const result = await (client as any).get();

      expect(result.success).toBe(false);
      expect(result.error).toBe('An unknown error occurred');
    });
  });

  describe('prepareIPCArguments', () => {
    it('passes {} when called with 0 args', async () => {
      mockKg.invoke.mockResolvedValue({ success: true });

      const client = createIPCClient<{ doIt: () => Promise<ServiceResult> }>(
        'ns'
      );
      await (client as any).doIt();

      expect(mockKg.invoke).toHaveBeenCalledWith('ns:doIt', {});
    });

    it('passes the single arg directly when called with 1 arg', async () => {
      mockKg.invoke.mockResolvedValue({ success: true });

      const client = createIPCClient<{
        doIt: (x: string) => Promise<ServiceResult>;
      }>('ns');
      await (client as any).doIt('hello');

      expect(mockKg.invoke).toHaveBeenCalledWith('ns:doIt', 'hello');
    });

    it('passes array when called with multiple args', async () => {
      mockKg.invoke.mockResolvedValue({ success: true });

      const client = createIPCClient<{
        doIt: (a: string, b: number) => Promise<ServiceResult>;
      }>('ns');
      await (client as any).doIt('first', 2);

      expect(mockKg.invoke).toHaveBeenCalledWith('ns:doIt', ['first', 2]);
    });
  });

  describe('transformToSnakeCase option', () => {
    it('converts camelCase argument keys to snake_case when enabled', async () => {
      mockKg.invoke.mockResolvedValue({ success: true });

      const client = createIPCClient<{
        create: (data: object) => Promise<ServiceResult>;
      }>('contact', { transformToSnakeCase: true });
      await (client as any).create({ firstName: 'Ada', lastName: 'Lovelace' });

      const [, args] = mockKg.invoke.mock.calls[0];
      expect(args).toEqual({ first_name: 'Ada', last_name: 'Lovelace' });
    });

    it('does NOT transform keys when disabled', async () => {
      mockKg.invoke.mockResolvedValue({ success: true });

      const client = createIPCClient<{
        create: (data: object) => Promise<ServiceResult>;
      }>('contact', { transformToSnakeCase: false });
      await (client as any).create({ firstName: 'Ada' });

      const [, args] = mockKg.invoke.mock.calls[0];
      expect(args).toEqual({ firstName: 'Ada' });
    });
  });

  describe('transformToCamelCase option', () => {
    it('converts snake_case response data keys to camelCase when enabled', async () => {
      mockKg.invoke.mockResolvedValue({
        success: true,
        data: { first_name: 'Ada', last_name: 'Lovelace' },
      });

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'contact',
        { transformToCamelCase: true }
      );
      const result = await (client as any).get();

      expect(result.data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    });

    it('keeps a failure code and camelCases its details (Story 95.2)', async () => {
      mockKg.invoke.mockResolvedValue({
        success: false,
        error: 'already recorded',
        code: 'DUPLICATE_RELATION',
        details: {
          from_entity_id: 'a',
          relation_type: 'knows',
          is_ended: true,
        },
      });

      const client = createIPCClient<{ create: () => Promise<ServiceResult> }>(
        'kg:relation',
        { transformToCamelCase: true }
      );
      const result = await (client as any).create();

      expect(result).toMatchObject({
        success: false,
        error: 'already recorded',
        code: 'DUPLICATE_RELATION',
        details: { fromEntityId: 'a', relationType: 'knows', isEnded: true },
      });
    });

    it('leaves string-array details (VALIDATION_ERROR) intact', async () => {
      const details = ['from_entity_id: Invalid uuid', 'id: Required'];
      mockKg.invoke.mockResolvedValue({
        success: false,
        error: 'Invalid request parameters',
        code: 'VALIDATION_ERROR',
        details,
      });

      const client = createIPCClient<{ end: () => Promise<ServiceResult> }>(
        'kg:relation',
        { transformToCamelCase: true }
      );
      const result = await (client as any).end();

      expect(result.code).toBe('VALIDATION_ERROR');
      expect(result.details).toEqual(details);
    });

    it('converts raw snake_case response to camelCase when enabled', async () => {
      mockKg.invoke.mockResolvedValue({ first_name: 'Ada' });

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'contact',
        { transformToCamelCase: true }
      );
      const result = await (client as any).get();

      expect(result.data).toEqual({ firstName: 'Ada' });
    });

    it('does NOT transform keys when disabled', async () => {
      mockKg.invoke.mockResolvedValue({
        success: true,
        data: { first_name: 'Ada' },
      });

      const client = createIPCClient<{ get: () => Promise<ServiceResult> }>(
        'contact',
        { transformToCamelCase: false }
      );
      const result = await (client as any).get();

      expect(result.data).toEqual({ first_name: 'Ada' });
    });
  });

  describe('symbol property access', () => {
    it('returns undefined for symbol properties', () => {
      const client = createIPCClient<object>('ns') as any;
      expect(client[Symbol.iterator]).toBeUndefined();
    });
  });
});

// -------------------------------------------------------------------
// createDirectIPCClient
// -------------------------------------------------------------------

describe('createDirectIPCClient', () => {
  it('returns API_UNAVAILABLE when window.kg is undefined', async () => {
    setWindowKg(undefined);

    const client = createDirectIPCClient<{ get: () => Promise<ServiceResult> }>(
      'entity'
    );
    const result = await (client as any).get();

    expect(result.success).toBe(false);
    expect(result.code).toBe('API_UNAVAILABLE');
  });

  it('returns API_NOT_FOUND when the api path does not exist on window.kg', async () => {
    // window.kg exists but has no 'nonExistent' property
    const client = createDirectIPCClient<{ get: () => Promise<ServiceResult> }>(
      'nonExistent'
    );
    const result = await (client as any).get();

    expect(result.success).toBe(false);
    expect(result.code).toBe('API_NOT_FOUND');
  });

  it('returns METHOD_NOT_FOUND when method is not a function', async () => {
    (globalThis as any).window.kg.entity = { notAFunction: 'string value' };

    const client = createDirectIPCClient<{
      notAFunction: () => Promise<ServiceResult>;
    }>('entity');
    const result = await (client as any).notAFunction();

    expect(result.success).toBe(false);
    expect(result.code).toBe('METHOD_NOT_FOUND');
  });

  it('calls the direct method and returns its result', async () => {
    const getMethod = vi
      .fn()
      .mockResolvedValue({ success: true, data: { id: 'e1' } });
    (globalThis as any).window.kg.entity = { get: getMethod };

    const client = createDirectIPCClient<{
      get: (params: object) => Promise<ServiceResult>;
    }>('entity');
    const result = await (client as any).get({ id: 'e1' });

    expect(getMethod).toHaveBeenCalledWith({ id: 'e1' });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ id: 'e1' });
  });

  it('applies transformToSnakeCase to args before calling the method', async () => {
    const createMethod = vi.fn().mockResolvedValue({ success: true });
    (globalThis as any).window.kg.entity = { create: createMethod };

    const client = createDirectIPCClient<{
      create: (data: object) => Promise<ServiceResult>;
    }>('entity', { transformToSnakeCase: true });
    await (client as any).create({ firstName: 'Ada' });

    expect(createMethod).toHaveBeenCalledWith({ first_name: 'Ada' });
  });

  it('returns IPC_ERROR on method throw', async () => {
    const failMethod = vi
      .fn()
      .mockRejectedValue(new Error('direct call failed'));
    (globalThis as any).window.kg.entity = { get: failMethod };

    const client = createDirectIPCClient<{ get: () => Promise<ServiceResult> }>(
      'entity'
    );
    const result = await (client as any).get();

    expect(result.success).toBe(false);
    expect(result.code).toBe('IPC_ERROR');
    expect(result.error).toBe('direct call failed');
  });

  it('navigates nested dot-path (e.g. "entity.contact")', async () => {
    const getMethod = vi.fn().mockResolvedValue({ success: true, data: [] });
    (globalThis as any).window.kg.entity = { contact: { get: getMethod } };

    const client = createDirectIPCClient<{ get: () => Promise<ServiceResult> }>(
      'entity.contact'
    );
    const result = await (client as any).get();

    expect(result.success).toBe(true);
    expect(getMethod).toHaveBeenCalled();
  });

  it('returns symbol properties as undefined', () => {
    const client = createDirectIPCClient<object>('entity') as any;
    expect(client[Symbol.toPrimitive]).toBeUndefined();
  });
});
