// SPDX-License-Identifier: EUPL-1.2
/**
 * Composition for the task reminder scheduler (M9, AD-19): connects
 * `TaskReminderScheduler` to the task list, the Activity Center, the settings
 * store (reminder watermark) and a desktop platform (notifications, system
 * resume, locale). No Electron import: `src/electron/taskReminders.ts` binds
 * the real platform.
 */
import type { TaskService } from './TaskService';
import {
  TaskReminderScheduler,
  type ReminderLogger,
  type ReminderWatermarkStore,
} from './TaskReminderScheduler';

export const REMINDER_WATERMARK_SETTING = 'tasks.reminder_watermark';

/** Activity Center workflow type for a fired reminder. */
export const TASK_REMINDER_WORKFLOW = 'task_reminder' as const;

export interface ReminderPlatform {
  showNotification(notification: { title: string; body: string }): void;
  /** Subscribe to system resume / unlock; returns the unsubscribe function. */
  onResume(listener: () => void): () => void;
  locale(): string | undefined;
}

interface SettingsPort {
  getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  setSetting(options: {
    key: string;
    value: unknown;
    category: string;
  }): Promise<unknown>;
}

interface ActivityPort {
  registerActivity(options: {
    workflow_type: typeof TASK_REMINDER_WORKFLOW;
    title: string;
    status: 'running';
    context: Record<string, unknown>;
  }): { id: string };
  completeActivity(id: string): void;
}

export interface TaskReminderRuntimeDeps {
  taskService: Pick<TaskService, 'list'>;
  settings: SettingsPort | null;
  activityRegistry: ActivityPort | null;
  platform: ReminderPlatform;
  log: ReminderLogger;
}

export interface TaskReminderRuntime {
  start(): Promise<void>;
  stop(): void;
  /** Call after any task create / update / delete. */
  notifyTaskWrite(): void;
}

function createWatermarkStore(
  settings: SettingsPort | null
): ReminderWatermarkStore {
  return {
    async get() {
      if (!settings) return null;
      const result = await settings.getSetting(REMINDER_WATERMARK_SETTING);
      return result.success && typeof result.data === 'number'
        ? result.data
        : null;
    },
    async set(ms) {
      await settings?.setSetting({
        key: REMINDER_WATERMARK_SETTING,
        value: ms,
        category: 'tasks',
      });
    },
  };
}

export function createTaskReminderRuntime(
  deps: TaskReminderRuntimeDeps
): TaskReminderRuntime {
  const { taskService, settings, activityRegistry, platform, log } = deps;
  let unsubscribeResume: (() => void) | null = null;
  let started = false;

  const scheduler = new TaskReminderScheduler({
    log,
    locale: () => platform.locale(),
    watermarkStore: createWatermarkStore(settings),
    source: {
      async listOpenTasks() {
        const tasks = await taskService.list({});
        return tasks.map((t) => ({
          id: t.id,
          content: t.content,
          reminder_at: t.reminder_at,
        }));
      },
    },
    notifier: {
      show: ({ title, body }) => platform.showNotification({ title, body }),
    },
    activity: {
      record: ({ title, taskIds }) => {
        if (!activityRegistry) return;
        const activity = activityRegistry.registerActivity({
          workflow_type: TASK_REMINDER_WORKFLOW,
          title,
          status: 'running',
          context: { task_ids: taskIds },
        });
        activityRegistry.completeActivity(activity.id);
      },
    },
  });

  return {
    async start() {
      started = true;
      unsubscribeResume = platform.onResume(() => {
        scheduler.resume().catch((error: unknown) => {
          log.warn('Task reminders: resume failed', {
            error: error instanceof Error ? error.message : String(error),
          });
        });
      });
      await scheduler.start();
    },
    stop() {
      started = false;
      unsubscribeResume?.();
      unsubscribeResume = null;
      scheduler.stop();
    },
    notifyTaskWrite() {
      if (!started) return;
      scheduler.rearm().catch((error: unknown) => {
        log.warn('Task reminders: re-arm failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
    },
  };
}
