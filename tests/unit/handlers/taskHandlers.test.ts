/**
 * Task IPC handlers (M9): kg:task:{create,update,delete,list,parseDue}.
 * AC-109, AC-206, AC-207.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerTaskHandlers } from '../../../src/electron/handlers/migrated/taskHandlers';
import type { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import { ServiceError, ValidationError } from '../../../src/utils/errors';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const broadcastKgChange = vi.fn();
vi.mock('../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: (...args: unknown[]) => broadcastKgChange(...args),
}));

import {
  createRecordingGraphChangePort,
  type RecordingGraphChangePort,
} from '../../../src/services/kg/graphChange';

const NOW = Date.UTC(2026, 2, 25, 9, 30);

const TASK = {
  id: 't1',
  content: 'Call Anna',
  due_at: null,
  due_has_time: false,
  completed_at: null,
  reminder_at: null,
  record_ids: ['c1'],
};

describe('Task IPC handlers', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, any>;
  let port: RecordingGraphChangePort;
  let taskService: {
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
  };

  const call = (channel: string, params: unknown) =>
    registeredHandlers.get(channel)!.handler(params);
  const schemaOf = (channel: string) => registeredHandlers.get(channel)!.schema;

  beforeEach(() => {
    broadcastKgChange.mockClear();
    port = createRecordingGraphChangePort();
    ({ factory, registeredHandlers } = makeMockFactory());
    taskService = {
      create: vi.fn().mockResolvedValue(TASK),
      update: vi.fn().mockResolvedValue({ ...TASK, completed_at: NOW }),
      delete: vi.fn().mockResolvedValue(undefined),
      list: vi.fn().mockResolvedValue([TASK]),
    };
    registerTaskHandlers(factory, {
      taskService: taskService as any,
      graphChangePort: port,
    });
  });

  it('AC-207: registers exactly the five task channels', () => {
    expectRegisteredChannels(factory, [
      'kg:task:create',
      'kg:task:update',
      'kg:task:delete',
      'kg:task:list',
      'kg:task:parseDue',
    ]);
  });

  describe('kg:task:create', () => {
    it('schema accepts the documented input and defaults record_ids to []', () => {
      const schema = schemaOf('kg:task:create');
      const ok = schema.safeParse({
        content: 'Call Anna',
        due_at: NOW,
        due_has_time: true,
        reminder_at: null,
        record_ids: ['c1'],
      });
      expect(ok.success).toBe(true);
      expect(schema.parse({ content: 'x' }).record_ids).toEqual([]);
    });

    it('schema rejects bad input', () => {
      const schema = schemaOf('kg:task:create');
      expect(schema.safeParse({ content: '' }).success).toBe(false);
      expect(schema.safeParse({ content: 'x'.repeat(2001) }).success).toBe(
        false
      );
      expect(schema.safeParse({ content: 'x', due_at: 1.5 }).success).toBe(
        false
      );
      expect(schema.safeParse({ content: 'x', record_ids: [1] }).success).toBe(
        false
      );
    });

    it('creates through the service and broadcasts kg:change (AC-206)', async () => {
      const input = { content: 'Call Anna', record_ids: ['c1'] };
      const result = await call('kg:task:create', input);
      expect(taskService.create).toHaveBeenCalledWith(input);
      expect(result).toEqual({ success: true, data: TASK });
      expect(port.changes).toEqual([
        { entity_type: 'task', operation: 'created', entity_ids: ['t1'] },
      ]);
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('maps ValidationError to VALIDATION_ERROR without broadcasting', async () => {
      taskService.create.mockRejectedValue(new ValidationError('bad record'));
      const result = await call('kg:task:create', {
        content: 'x',
        record_ids: [],
      });
      expect(result).toEqual({
        success: false,
        error: 'bad record',
        code: 'VALIDATION_ERROR',
      });
      expect(broadcastKgChange).not.toHaveBeenCalled();
      expect(port.changes).toEqual([]);
    });
  });

  describe('kg:task:update', () => {
    it('schema requires id and a patch object', () => {
      const schema = schemaOf('kg:task:update');
      expect(
        schema.safeParse({ id: 't1', patch: { completed: true } }).success
      ).toBe(true);
      expect(schema.safeParse({ id: 't1' }).success).toBe(false);
      expect(
        schema.safeParse({ id: 't1', patch: { completed: 'yes' } }).success
      ).toBe(false);
    });

    it('updates and broadcasts', async () => {
      const result = await call('kg:task:update', {
        id: 't1',
        patch: { completed: true },
      });
      expect(taskService.update).toHaveBeenCalledWith({
        id: 't1',
        patch: { completed: true },
      });
      expect(result).toMatchObject({ success: true });
      expect(port.changes).toEqual([
        { entity_type: 'task', operation: 'updated', entity_ids: ['t1'] },
      ]);
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('maps NOT_FOUND', async () => {
      taskService.update.mockRejectedValue(
        new ServiceError('Task t9 not found', 'NOT_FOUND')
      );
      const result = await call('kg:task:update', { id: 't9', patch: {} });
      expect(result).toEqual({
        success: false,
        error: 'Task t9 not found',
        code: 'NOT_FOUND',
      });
    });
  });

  describe('kg:task:delete', () => {
    it('deletes and broadcasts', async () => {
      const result = await call('kg:task:delete', { id: 't1' });
      expect(taskService.delete).toHaveBeenCalledWith('t1');
      expect(result).toEqual({ success: true, data: { deleted: true } });
      expect(port.changes).toEqual([
        { entity_type: 'task', operation: 'deleted', entity_ids: ['t1'] },
      ]);
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('wraps an unexpected error without leaking a code', async () => {
      taskService.delete.mockRejectedValue(new Error('disk'));
      const result = await call('kg:task:delete', { id: 't1' });
      expect(result).toEqual({ success: false, error: 'disk' });
    });
  });

  describe('kg:task:list', () => {
    it('schema validates bucket values', () => {
      const schema = schemaOf('kg:task:list');
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ bucket: 'overdue' }).success).toBe(true);
      expect(schema.safeParse({ bucket: 'someday' }).success).toBe(false);
    });

    it('lists through the service', async () => {
      const result = await call('kg:task:list', {
        bucket: 'today',
        include_completed: true,
      });
      expect(taskService.list).toHaveBeenCalledWith({
        bucket: 'today',
        include_completed: true,
      });
      expect(result).toEqual({ success: true, data: [TASK] });
      expect(broadcastKgChange).not.toHaveBeenCalled();
      expect(port.changes).toEqual([]);
    });
  });

  describe('reminder re-arm hook (AC-304)', () => {
    let onTasksChanged: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      onTasksChanged = vi.fn();
      ({ factory, registeredHandlers } = makeMockFactory());
      registerTaskHandlers(factory, {
        taskService: taskService as any,
        onTasksChanged,
      });
    });

    it('is called after a successful create, update and delete', async () => {
      await call('kg:task:create', { content: 'x', record_ids: [] });
      await call('kg:task:update', { id: 't1', patch: { completed: true } });
      await call('kg:task:delete', { id: 't1' });
      expect(onTasksChanged).toHaveBeenCalledTimes(3);
    });

    it('is not called on failure or for list / parseDue', async () => {
      taskService.create.mockRejectedValue(new Error('nope'));
      await call('kg:task:create', { content: 'x', record_ids: [] });
      await call('kg:task:list', {});
      await call('kg:task:parseDue', { text: 'today', now: NOW, tz: 'UTC' });
      expect(onTasksChanged).not.toHaveBeenCalled();
    });

    it('a throwing hook never fails the mutation', async () => {
      onTasksChanged.mockImplementation(() => {
        throw new Error('scheduler down');
      });
      const result = await call('kg:task:create', {
        content: 'x',
        record_ids: [],
      });
      expect(result).toMatchObject({ success: true });
    });
  });

  describe('service unavailable', () => {
    it('returns SERVICE_UNAVAILABLE for the four data channels', async () => {
      ({ factory, registeredHandlers } = makeMockFactory());
      registerTaskHandlers(factory, {});
      for (const [channel, params] of [
        ['kg:task:create', { content: 'x', record_ids: [] }],
        ['kg:task:update', { id: 't', patch: {} }],
        ['kg:task:delete', { id: 't' }],
        ['kg:task:list', {}],
      ] as const) {
        expect(await call(channel, params)).toMatchObject({
          success: false,
          code: 'SERVICE_UNAVAILABLE',
        });
      }
    });
  });

  describe('kg:task:parseDue', () => {
    it('AC-109: schema accepts {text, now, tz}', () => {
      expect(
        schemaOf('kg:task:parseDue').safeParse({
          text: 'tomorrow',
          now: NOW,
          tz: 'Europe/Zurich',
        }).success
      ).toBe(true);
    });

    it('AC-109: schema rejects missing/invalid fields', () => {
      const schema = schemaOf('kg:task:parseDue');
      expect(schema.safeParse({ text: 'x', now: NOW }).success).toBe(false);
      expect(schema.safeParse({ text: 1, now: NOW, tz: 'UTC' }).success).toBe(
        false
      );
      expect(
        schema.safeParse({ text: 'x', now: 'soon', tz: 'UTC' }).success
      ).toBe(false);
      expect(
        schema.safeParse({ text: 'x'.repeat(201), now: NOW, tz: 'UTC' }).success
      ).toBe(false);
    });

    it('returns the parsed due date wrapped in a ServiceResult', async () => {
      const result = await call('kg:task:parseDue', {
        text: 'tomorrow 14:30',
        now: NOW,
        tz: 'Europe/Zurich',
      });
      expect(result).toEqual({
        success: true,
        data: { due_at: Date.UTC(2026, 2, 26, 13, 30), due_has_time: true },
      });
    });

    it('returns success with null data when the text is not understood', async () => {
      const result = await call('kg:task:parseDue', {
        text: 'whenever',
        now: NOW,
        tz: 'Europe/Zurich',
      });
      expect(result).toEqual({ success: true, data: null });
    });

    it('works without a task service', async () => {
      ({ factory, registeredHandlers } = makeMockFactory());
      registerTaskHandlers(factory, {});
      const result = await call('kg:task:parseDue', {
        text: 'today',
        now: NOW,
        tz: 'UTC',
      });
      expect(result.success).toBe(true);
    });
  });
});
