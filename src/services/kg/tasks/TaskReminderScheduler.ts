// SPDX-License-Identifier: EUPL-1.2
/**
 * TaskReminderScheduler (M9, AD-19): a domain scheduler, not a job table.
 *
 * - One `setTimeout` armed for the earliest open reminder, re-armed after each
 *   fire, after every task write and after a system resume.
 * - A persisted watermark ("reminders handled up to") makes firing idempotent
 *   across restarts and defines what was missed while the app was closed.
 * - Reminders missed while the app was closed (or the machine slept) fire once
 *   on boot / resume, collapsed into a single "N tasks overdue" notification.
 * - Task content is user data: it goes into the notification and the Activity
 *   Center item, never into logs.
 *
 * The scheduler is side-effect free by itself: tasks, notifications, the
 * Activity Center and the watermark are ports (see
 * `src/electron/taskReminderRuntime.ts` for the Electron adapters).
 */
import {
  overdueMessage,
  reminderMessage,
  resolveReminderLocale,
} from './taskReminderMessages';

export interface ReminderTask {
  id: string;
  content: string;
  reminder_at: number | null;
}

export interface ReminderSource {
  /** Open (not completed, not deleted) tasks. */
  listOpenTasks(): Promise<ReminderTask[]>;
}

export interface ReminderNotifier {
  show(notification: { title: string; body: string; taskIds: string[] }): void;
}

export interface ReminderActivitySink {
  record(item: { title: string; taskIds: string[] }): void;
}

export interface ReminderWatermarkStore {
  get(): Promise<number | null>;
  set(ms: number): Promise<void>;
}

export interface ReminderLogger {
  debug(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  error(message: string, meta?: Record<string, unknown>): void;
}

export interface TaskReminderSchedulerDeps {
  source: ReminderSource;
  notifier: ReminderNotifier;
  activity: ReminderActivitySink;
  watermarkStore: ReminderWatermarkStore;
  log: ReminderLogger;
  now?: () => number;
  timeZone?: () => string;
  locale?: () => string | undefined;
}

/** setTimeout stores its delay in a signed 32-bit integer. */
const MAX_TIMER_MS = 2 ** 31 - 1;
const RETRY_MS = 60_000;

export class TaskReminderScheduler {
  private readonly deps: TaskReminderSchedulerDeps;
  private readonly now: () => number;
  private readonly timeZone: () => string;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private watermark = 0;
  private stopped = true;
  private lastTimeZone = '';
  private queue: Promise<void> = Promise.resolve();

  constructor(deps: TaskReminderSchedulerDeps) {
    this.deps = deps;
    this.now = deps.now ?? (() => Date.now());
    this.timeZone =
      deps.timeZone ?? (() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  }

  /** Load the watermark, fire what was missed (collapsed) and arm the timer. */
  async start(): Promise<void> {
    this.stopped = false;
    this.lastTimeZone = this.timeZone();
    await this.enqueue(async () => {
      let stored: number | null = null;
      try {
        stored = await this.deps.watermarkStore.get();
      } catch (error) {
        this.warn('could not read the reminder watermark', error);
      }
      if (stored === null) {
        // First run: nothing is "missed" yet.
        this.watermark = this.now();
        await this.persistWatermark();
      } else {
        this.watermark = stored;
      }
      await this.cycle(true);
    });
  }

  /** Call after any task write: re-reads the open tasks and re-arms. */
  rearm(): Promise<void> {
    return this.enqueue(() => this.cycle(true));
  }

  /** Call after system resume / unlock: catches up, then re-arms. */
  resume(): Promise<void> {
    return this.enqueue(async () => {
      const current = this.timeZone();
      if (current !== this.lastTimeZone) {
        this.deps.log.debug(
          'TaskReminderScheduler: time zone changed, re-armed',
          { from: this.lastTimeZone, to: current }
        );
        this.lastTimeZone = current;
      }
      await this.cycle(true);
    });
  }

  stop(): void {
    this.stopped = true;
    this.clearTimer();
  }

  // ───────────────────────── internals ─────────────────────────

  private enqueue(job: () => Promise<void>): Promise<void> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Fire what is due, then arm the timer for the next reminder.
   * `collapse`: several due reminders become one "N tasks overdue" message
   * (boot, resume, task writes). Timer expiry fires coincident ones one by one.
   */
  private async cycle(collapse: boolean): Promise<void> {
    this.clearTimer();
    if (this.stopped) return;

    let tasks: ReminderTask[];
    try {
      tasks = await this.deps.source.listOpenTasks();
    } catch (error) {
      this.warn('could not list tasks, retrying', error);
      this.arm(RETRY_MS, true);
      return;
    }
    if (this.stopped) return;

    const now = this.now();
    const pending = tasks
      .filter((t): t is ReminderTask & { reminder_at: number } => {
        return t.reminder_at !== null && t.reminder_at > this.watermark;
      })
      .sort((a, b) => a.reminder_at - b.reminder_at);

    const due = pending.filter((t) => t.reminder_at <= now);
    if (due.length > 0) {
      this.fire(due, collapse);
      this.watermark = now;
      await this.persistWatermark();
    }

    const next = pending.find((t) => t.reminder_at > now);
    if (next) {
      this.arm(Math.min(next.reminder_at - now, MAX_TIMER_MS), false);
    }
  }

  private arm(delayMs: number, collapse: boolean): void {
    this.timer = setTimeout(
      () => {
        this.timer = null;
        void this.enqueue(() => this.cycle(collapse));
      },
      Math.max(0, delayMs)
    );
  }

  private fire(due: ReminderTask[], collapse: boolean): void {
    const locale = resolveReminderLocale(this.deps.locale?.());
    if (collapse && due.length > 1) {
      const message = overdueMessage(
        due.map((t) => t.content),
        locale
      );
      this.deliver(message.title, message.body, due, message.title);
    } else {
      for (const task of due) {
        const message = reminderMessage(task.content, locale);
        this.deliver(message.title, message.body, [task], task.content);
      }
    }
    this.deps.log.debug('TaskReminderScheduler: fired reminders', {
      count: due.length,
    });
  }

  private deliver(
    title: string,
    body: string,
    tasks: ReminderTask[],
    activityTitle: string
  ): void {
    const taskIds = tasks.map((t) => t.id);
    try {
      this.deps.notifier.show({ title, body, taskIds });
    } catch (error) {
      this.warn('desktop notification failed', error);
    }
    try {
      this.deps.activity.record({ title: activityTitle, taskIds });
    } catch (error) {
      this.warn('activity center item failed', error);
    }
  }

  private async persistWatermark(): Promise<void> {
    try {
      await this.deps.watermarkStore.set(this.watermark);
    } catch (error) {
      this.warn('could not persist the reminder watermark', error);
    }
  }

  /** Errors are logged by message only; never task content. */
  private warn(what: string, error: unknown): void {
    this.deps.log.warn(`TaskReminderScheduler: ${what}`, {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
