/**
 * TaskReminderScheduler (M9, AD-19): AC-301..AC-307.
 * Fake timers; ports for tasks, notifications, Activity Center and the
 * persisted "reminders handled up to" watermark.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  TaskReminderScheduler,
  type ReminderTask,
} from '../../../../../src/services/kg/tasks/TaskReminderScheduler';

const T0 = Date.UTC(2026, 2, 25, 10, 0, 0);
const MIN = 60_000;
const DAY = 86_400_000;

function setup(initialWatermark: number | null = T0) {
  let tasks: ReminderTask[] = [];
  let watermark = initialWatermark;
  let tz = 'Europe/Zurich';
  const notifier = { show: vi.fn() };
  const activity = { record: vi.fn() };
  const store = {
    get: vi.fn(async () => watermark),
    set: vi.fn(async (ms: number) => {
      watermark = ms;
    }),
  };
  const source = { listOpenTasks: vi.fn(async () => tasks) };
  const log = { debug: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const scheduler = new TaskReminderScheduler({
    source,
    notifier,
    activity,
    watermarkStore: store,
    now: () => Date.now(),
    timeZone: () => tz,
    locale: () => 'en-US',
    log,
  });
  return {
    scheduler,
    notifier,
    activity,
    store,
    source,
    log,
    setTasks: (t: ReminderTask[]) => {
      tasks = t;
    },
    setTz: (z: string) => {
      tz = z;
    },
    watermark: () => watermark,
  };
}

const task = (id: string, content: string, reminder_at: number | null) => ({
  id,
  content,
  reminder_at,
});

describe('TaskReminderScheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('arming and firing (AC-301, AC-302)', () => {
    it('arms one timer for the earliest future reminder and fires it once', async () => {
      const s = setup();
      s.setTasks([
        task('late', 'Later', T0 + 20 * MIN),
        task('soon', 'Call Anna', T0 + 5 * MIN),
      ]);
      await s.scheduler.start();
      expect(vi.getTimerCount()).toBe(1);

      await vi.advanceTimersByTimeAsync(5 * MIN - 1);
      expect(s.notifier.show).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(1);
      expect(s.notifier.show).toHaveBeenCalledTimes(1);
      expect(s.notifier.show).toHaveBeenCalledWith({
        title: 'Task reminder',
        body: 'Call Anna',
        taskIds: ['soon'],
      });
      expect(s.activity.record).toHaveBeenCalledTimes(1);
      expect(s.activity.record).toHaveBeenCalledWith({
        title: 'Call Anna',
        taskIds: ['soon'],
      });
    });

    it('re-arms after each fire and fires every reminder exactly once', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 5 * MIN), task('b', 'B', T0 + 20 * MIN)]);
      await s.scheduler.start();

      await vi.advanceTimersByTimeAsync(30 * MIN);
      expect(s.notifier.show.mock.calls.map((c) => c[0].taskIds)).toEqual([
        ['a'],
        ['b'],
      ]);
      expect(vi.getTimerCount()).toBe(0);
    });

    it('persists the watermark when it fires', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 5 * MIN)]);
      await s.scheduler.start();
      await vi.advanceTimersByTimeAsync(5 * MIN);
      expect(s.watermark()).toBe(T0 + 5 * MIN);
    });

    it('ignores tasks without a reminder and reminders already handled', async () => {
      const s = setup(T0);
      s.setTasks([task('none', 'x', null), task('old', 'y', T0 - MIN)]);
      await s.scheduler.start();
      expect(vi.getTimerCount()).toBe(0);
      expect(s.notifier.show).not.toHaveBeenCalled();
    });

    it('fires coincident reminders individually', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + MIN), task('b', 'B', T0 + MIN)]);
      await s.scheduler.start();
      await vi.advanceTimersByTimeAsync(MIN);
      expect(s.notifier.show).toHaveBeenCalledTimes(2);
    });
  });

  describe('boot: missed reminders collapse (AC-303)', () => {
    it('collapses several missed reminders into one notification and one activity item', async () => {
      const s = setup(T0 - DAY);
      s.setTasks([
        task('a', 'A', T0 - 5 * MIN),
        task('b', 'B', T0 - 3 * MIN),
        task('c', 'C', T0 - MIN),
      ]);
      await s.scheduler.start();

      expect(s.notifier.show).toHaveBeenCalledTimes(1);
      expect(s.notifier.show).toHaveBeenCalledWith({
        title: '3 tasks overdue',
        body: 'A, B, C',
        taskIds: ['a', 'b', 'c'],
      });
      expect(s.activity.record).toHaveBeenCalledTimes(1);
      expect(s.activity.record).toHaveBeenCalledWith({
        title: '3 tasks overdue',
        taskIds: ['a', 'b', 'c'],
      });
      expect(s.watermark()).toBe(T0);
    });

    it('a single missed reminder uses the normal single-task message', async () => {
      const s = setup(T0 - DAY);
      s.setTasks([task('a', 'Call Anna', T0 - MIN)]);
      await s.scheduler.start();
      expect(s.notifier.show).toHaveBeenCalledWith({
        title: 'Task reminder',
        body: 'Call Anna',
        taskIds: ['a'],
      });
    });

    it('does not fire the missed reminders a second time', async () => {
      const s = setup(T0 - DAY);
      s.setTasks([task('a', 'A', T0 - MIN), task('b', 'B', T0 - 2 * MIN)]);
      await s.scheduler.start();
      await s.scheduler.rearm();
      await vi.advanceTimersByTimeAsync(DAY);
      expect(s.notifier.show).toHaveBeenCalledTimes(1);
    });

    it('the first ever run (no watermark) sets it to now and fires nothing old', async () => {
      const s = setup(null);
      s.setTasks([task('a', 'A', T0 - MIN)]);
      await s.scheduler.start();
      expect(s.notifier.show).not.toHaveBeenCalled();
      expect(s.watermark()).toBe(T0);
    });
  });

  describe('task writes (AC-304)', () => {
    it('re-arming after a write picks up an earlier reminder', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 60 * MIN)]);
      await s.scheduler.start();

      s.setTasks([task('a', 'A', T0 + 2 * MIN)]);
      await s.scheduler.rearm();
      await vi.advanceTimersByTimeAsync(2 * MIN);
      expect(s.notifier.show).toHaveBeenCalledTimes(1);
    });

    it('completing or deleting a task cancels its pending reminder', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 10 * MIN)]);
      await s.scheduler.start();
      expect(vi.getTimerCount()).toBe(1);

      s.setTasks([]); // the open-task list no longer contains it
      await s.scheduler.rearm();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(DAY);
      expect(s.notifier.show).not.toHaveBeenCalled();
    });

    it('rapid duplicate rearms keep a single timer', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 10 * MIN)]);
      await s.scheduler.start();
      await Promise.all([s.scheduler.rearm(), s.scheduler.rearm()]);
      expect(vi.getTimerCount()).toBe(1);
    });
  });

  describe('long delays (AC-305)', () => {
    it('never arms a timer longer than the setTimeout limit, then fires on time', async () => {
      const s = setup();
      const far = T0 + 40 * DAY;
      s.setTasks([task('far', 'Far', far)]);
      const spy = vi.spyOn(globalThis, 'setTimeout');
      await s.scheduler.start();
      const delays = spy.mock.calls.map((c) => c[1] as number);
      expect(Math.max(...delays)).toBeLessThanOrEqual(2 ** 31 - 1);

      await vi.advanceTimersByTimeAsync(40 * DAY - 1);
      expect(s.notifier.show).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(s.notifier.show).toHaveBeenCalledTimes(1);
      spy.mockRestore();
    });
  });

  describe('resume and time zone (AC-306)', () => {
    it('after the machine slept through reminders, resume fires them once, collapsed', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 5 * MIN), task('b', 'B', T0 + 6 * MIN)]);
      await s.scheduler.start();

      // The laptop sleeps: wall clock jumps, no timer callbacks run.
      vi.setSystemTime(T0 + 3 * 60 * MIN);
      await s.scheduler.resume();

      expect(s.notifier.show).toHaveBeenCalledTimes(1);
      expect(s.notifier.show.mock.calls[0][0].title).toBe('2 tasks overdue');
    });

    it('re-arms on resume even when nothing is due', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 60 * MIN)]);
      await s.scheduler.start();
      const calls = s.source.listOpenTasks.mock.calls.length;
      await s.scheduler.resume();
      expect(s.source.listOpenTasks.mock.calls.length).toBeGreaterThan(calls);
      expect(vi.getTimerCount()).toBe(1);
    });

    it('a time zone change is detected and logged without refiring', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + 60 * MIN)]);
      await s.scheduler.start();
      s.setTz('America/New_York');
      await s.scheduler.resume();
      expect(s.log.debug).toHaveBeenCalledWith(
        'TaskReminderScheduler: time zone changed, re-armed',
        expect.objectContaining({
          from: 'Europe/Zurich',
          to: 'America/New_York',
        })
      );
      expect(s.notifier.show).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(1);
    });
  });

  describe('lifecycle and resilience (AC-307)', () => {
    it('stop() clears the timer and nothing fires afterwards', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + MIN)]);
      await s.scheduler.start();
      s.scheduler.stop();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(DAY);
      expect(s.notifier.show).not.toHaveBeenCalled();
    });

    it('rearm after stop() does not re-arm', async () => {
      const s = setup();
      s.setTasks([task('a', 'A', T0 + MIN)]);
      await s.scheduler.start();
      s.scheduler.stop();
      await s.scheduler.rearm();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('a failing notification still records the Activity Center item and moves on', async () => {
      const s = setup();
      s.notifier.show.mockImplementation(() => {
        throw new Error('no notification support');
      });
      s.setTasks([task('a', 'A', T0 + MIN), task('b', 'B', T0 + 2 * MIN)]);
      await s.scheduler.start();
      await vi.advanceTimersByTimeAsync(3 * MIN);
      expect(s.activity.record).toHaveBeenCalledTimes(2);
      expect(s.log.warn).toHaveBeenCalled();
    });

    it('a failing task listing is retried instead of crashing', async () => {
      const s = setup();
      s.source.listOpenTasks.mockRejectedValueOnce(new Error('db busy'));
      s.setTasks([task('a', 'A', T0 + 90_000)]);
      await s.scheduler.start();
      expect(s.log.warn).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(1); // retry timer

      await vi.advanceTimersByTimeAsync(2 * MIN);
      expect(s.notifier.show).toHaveBeenCalledTimes(1);
    });

    it('never logs task content (privacy)', async () => {
      const s = setup(T0 - DAY);
      s.setTasks([task('a', 'Secret merger call', T0 - MIN)]);
      await s.scheduler.start();
      const logged = JSON.stringify([
        ...s.log.debug.mock.calls,
        ...s.log.warn.mock.calls,
        ...s.log.error.mock.calls,
      ]);
      expect(logged).not.toContain('Secret merger call');
    });
  });
});
