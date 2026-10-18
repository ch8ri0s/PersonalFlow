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
