/**
 * createTaskReminderRuntime: wires TaskReminderScheduler to a task source,
 * the Activity Center, persisted settings and a desktop platform (M9, AD-19).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  createTaskReminderRuntime,
  TASK_REMINDER_WORKFLOW,
} from '../../../../../src/services/kg/tasks/createTaskReminderRuntime';
import { WORKFLOW_NOTIFICATION_TIERS } from '../../../../../src/services/kg/orchestration/ActivityRegistry.types';

const T0 = Date.UTC(2026, 2, 25, 10, 0, 0);
const MIN = 60_000;

function setup(opts: { settings?: boolean; activity?: boolean } = {}) {
  const withSettings = opts.settings ?? true;
  const withActivity = opts.activity ?? true;
  let stored: unknown = T0;
  const taskService = {
    list: vi.fn(async () => [
      {
        id: 't1',
        content: 'Call Anna',
        due_at: null,
        due_has_time: false,
        completed_at: null,
        reminder_at: T0 + 5 * MIN,
        record_ids: [],
      },
      {
        id: 't2',
        content: 'No reminder',
        due_at: null,
        due_has_time: false,
        completed_at: null,
        reminder_at: null,
        record_ids: [],
      },
    ]),
  };
  const settings = {
    getSetting: vi.fn(async () => ({ success: true, data: stored })),
    setSetting: vi.fn(async (o: { key: string; value: unknown }) => {
      stored = o.value;
      return { success: true };
    }),
  };
  const registry = {
    registerActivity: vi.fn(() => ({ id: 'act-1' })),
    completeActivity: vi.fn(),
  };
  let resumeListener: (() => void) | null = null;
  const unsubscribe = vi.fn();
  const platform = {
    showNotification: vi.fn(),
    onResume: vi.fn((l: () => void) => {
      resumeListener = l;
      return unsubscribe;
    }),
    locale: vi.fn(() => 'fr-CH'),
  };
  const log = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const runtime = createTaskReminderRuntime({
    taskService: taskService as any,
    settings: withSettings ? (settings as any) : null,
    activityRegistry: withActivity ? (registry as any) : null,
    platform,
    log,
  });
  return {
    runtime,
    taskService,
    settings,
    registry,
    platform,
    log,
    unsubscribe,
    fireResume: () => resumeListener?.(),
    stored: () => stored,
  };
}

describe('createTaskReminderRuntime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('start() lists tasks, arms a timer and subscribes to system resume', async () => {
    const s = setup();
    await s.runtime.start();
    expect(s.taskService.list).toHaveBeenCalledWith({});
    expect(vi.getTimerCount()).toBe(1);
    expect(s.platform.onResume).toHaveBeenCalledTimes(1);
  });

  it('fires a desktop notification (in the platform locale) and an Activity Center item', async () => {
    const s = setup();
    await s.runtime.start();
    await vi.advanceTimersByTimeAsync(5 * MIN);

    expect(s.platform.showNotification).toHaveBeenCalledWith({
      title: 'Rappel de tâche',
      body: 'Call Anna',
    });
    expect(s.registry.registerActivity).toHaveBeenCalledWith({
      workflow_type: 'task_reminder',
      title: 'Call Anna',
      status: 'running',
      context: { task_ids: ['t1'] },
    });
    expect(s.registry.completeActivity).toHaveBeenCalledWith('act-1');
  });

  it('persists the watermark under the settings key', async () => {
    const s = setup();
    await s.runtime.start();
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(s.settings.setSetting).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'tasks.reminder_watermark',
        value: T0 + 5 * MIN,
        category: 'tasks',
      })
    );
  });

  it('reads a stored watermark back (restart does not refire)', async () => {
    const s = setup();
    s.settings.getSetting.mockResolvedValue({
      success: true,
      data: T0 + 10 * MIN,
    });
    vi.setSystemTime(T0 + 20 * MIN);
    await s.runtime.start();
    // t1 was due at T0+5 which is before the watermark T0+10: handled already
    expect(s.platform.showNotification).not.toHaveBeenCalled();
  });

  it('treats a missing or non-numeric stored watermark as a first run', async () => {
    const s = setup();
    s.settings.getSetting.mockResolvedValue({ success: true, data: 'junk' });
    await s.runtime.start();
    expect(s.platform.showNotification).not.toHaveBeenCalled();
    expect(s.stored()).toBe(T0);
  });

  it('works without a settings service and without an Activity Center', async () => {
    const s = setup({ settings: false, activity: false });
    await s.runtime.start();
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(s.platform.showNotification).toHaveBeenCalledTimes(1);
  });

  it('notifyTaskWrite() re-arms from the fresh task list', async () => {
    const s = setup();
    await s.runtime.start();
    const calls = s.taskService.list.mock.calls.length;
    s.runtime.notifyTaskWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.taskService.list.mock.calls.length).toBeGreaterThan(calls);
  });

  it('system resume triggers a catch-up cycle', async () => {
    const s = setup();
    await s.runtime.start();
    vi.setSystemTime(T0 + 60 * MIN);
    s.fireResume();
    await vi.advanceTimersByTimeAsync(0);
    expect(s.platform.showNotification).toHaveBeenCalledTimes(1);
  });

  it('stop() unsubscribes and clears the timer', async () => {
    const s = setup();
    await s.runtime.start();
    s.runtime.stop();
    expect(s.unsubscribe).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('notifyTaskWrite() before start() is a no-op', async () => {
    const s = setup();
    expect(() => s.runtime.notifyTaskWrite()).not.toThrow();
    expect(s.taskService.list).not.toHaveBeenCalled();
  });

  it('a failing settings write is logged, not thrown', async () => {
    const s = setup();
    s.settings.setSetting.mockRejectedValue(new Error('db locked'));
    await s.runtime.start();
    await vi.advanceTimersByTimeAsync(5 * MIN);
    expect(s.log.warn).toHaveBeenCalled();
    expect(s.platform.showNotification).toHaveBeenCalledTimes(1);
  });
});

describe('task_reminder activity type', () => {
  it('is a registered workflow type with a toast notification tier', () => {
    expect(TASK_REMINDER_WORKFLOW).toBe('task_reminder');
    expect(WORKFLOW_NOTIFICATION_TIERS[TASK_REMINDER_WORKFLOW]).toBe('toast');
  });
});
