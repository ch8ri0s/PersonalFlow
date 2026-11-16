/**
 * taskClient: typed renderer IPC client (M9, AC-406). snake_case behind the
 * bridge, camelCase in React (AD-5).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { taskClient } from '../../../../src/renderer/src/ipc/clients';

const invoke = vi.fn();

beforeEach(() => {
  invoke.mockReset();
  Object.defineProperty(globalThis, 'window', {
    value: { kg: { invoke } },
    writable: true,
    configurable: true,
  });
});

afterEach(() => {
  Object.defineProperty(globalThis, 'window', {
    value: {},
    writable: true,
    configurable: true,
  });
});

describe('taskClient.parseDue', () => {
  it('invokes kg:task:parseDue and camelCases the result', async () => {
    invoke.mockResolvedValue({
      success: true,
      data: { due_at: 1774483200000, due_has_time: false },
    });

    const result = await taskClient.parseDue({
      text: 'tomorrow',
      now: 1774430000000,
      tz: 'Europe/Zurich',
    });

    expect(invoke).toHaveBeenCalledWith('kg:task:parseDue', {
      text: 'tomorrow',
      now: 1774430000000,
      tz: 'Europe/Zurich',
    });
    expect(result).toEqual({
      success: true,
      data: { dueAt: 1774483200000, dueHasTime: false },
    });
  });

  it('passes a null parse result through unchanged', async () => {
    invoke.mockResolvedValue({ success: true, data: null });
    const result = await taskClient.parseDue({
      text: '???',
      now: 1,
      tz: 'UTC',
    });
    expect(result.success).toBe(true);
    expect(result.data).toBeNull();
  });
});

describe('taskClient CRUD (AC-406)', () => {
  const wireTask = {
    id: 't1',
    content: 'Call Anna',
    due_at: 100,
    due_has_time: true,
    completed_at: null,
    reminder_at: 50,
    record_ids: ['c1'],
  };
  const uiTask = {
    id: 't1',
    content: 'Call Anna',
    dueAt: 100,
    dueHasTime: true,
    completedAt: null,
    reminderAt: 50,
    recordIds: ['c1'],
  };

  it('create sends snake_case and returns camelCase', async () => {
    invoke.mockResolvedValue({ success: true, data: wireTask });
    const result = await taskClient.create({
      content: 'Call Anna',
      dueAt: 100,
      dueHasTime: true,
      reminderAt: 50,
      recordIds: ['c1'],
    });
    expect(invoke).toHaveBeenCalledWith('kg:task:create', {
      content: 'Call Anna',
      due_at: 100,
      due_has_time: true,
      reminder_at: 50,
      record_ids: ['c1'],
    });
    expect(result.data).toEqual(uiTask);
  });

  it('update nests a snake_case patch', async () => {
    invoke.mockResolvedValue({ success: true, data: wireTask });
    await taskClient.update({
      id: 't1',
      patch: { completed: true, dueAt: null, recordIds: ['c2'] },
    });
    expect(invoke).toHaveBeenCalledWith('kg:task:update', {
      id: 't1',
      patch: { completed: true, due_at: null, record_ids: ['c2'] },
    });
  });

  it('delete sends the id', async () => {
    invoke.mockResolvedValue({ success: true, data: { deleted: true } });
    const result = await taskClient.delete({ id: 't1' });
    expect(invoke).toHaveBeenCalledWith('kg:task:delete', { id: 't1' });
    expect(result.data).toEqual({ deleted: true });
  });

  it('list sends snake_case filters and returns camelCase tasks', async () => {
    invoke.mockResolvedValue({ success: true, data: [wireTask] });
    const result = await taskClient.list({
      bucket: 'today',
      recordId: 'c1',
      includeCompleted: true,
    });
    expect(invoke).toHaveBeenCalledWith('kg:task:list', {
      bucket: 'today',
      record_id: 'c1',
      include_completed: true,
    });
    expect(result.data).toEqual([uiTask]);
  });
});
