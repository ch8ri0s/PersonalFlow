// SPDX-License-Identifier: EUPL-1.2
/**
 * Electron binding for the task reminder runtime (M9, AD-19).
 *
 * Starts one `TaskReminderScheduler` for the app: desktop `Notification`,
 * `powerMonitor` resume / unlock for catch-up, the main-window locale, the
 * Activity Center and the settings store. Started after the IPC handlers are
 * registered (`src/main/index.ts`), stopped on quit, and re-armed by the task
 * handlers through `notifyTaskWrite`.
 */
import { app, Notification, powerMonitor } from 'electron';
import { logger } from '../utils/logger';
import type { EntityServiceFacade } from '../services/kg/EntityServiceFacade';
import type { RelationshipServiceFacade } from '../services/kg/RelationshipServiceFacade';
import { createTaskService } from '../services/kg/tasks/createTaskService';
import {
  createTaskReminderRuntime,
  type ReminderPlatform,
  type TaskReminderRuntime,
} from '../services/kg/tasks/createTaskReminderRuntime';

export interface TaskReminderServices {
  kgEntityService?: EntityServiceFacade | null;
  kgRelationshipService?: RelationshipServiceFacade | null;
  kgSettingsService?: unknown;
  activityRegistryService?: unknown;
}

export function createElectronReminderPlatform(): ReminderPlatform {
  return {
    showNotification({ title, body }) {
      if (!Notification.isSupported()) return;
      new Notification({ title, body }).show();
    },
    onResume(listener) {
      powerMonitor.on('resume', listener);
      powerMonitor.on('unlock-screen', listener);
      return () => {
        powerMonitor.removeListener('resume', listener);
        powerMonitor.removeListener('unlock-screen', listener);
      };
    },
    locale: () => app.getLocale(),
  };
}

let runtime: TaskReminderRuntime | null = null;

export async function startTaskReminders(
  services: TaskReminderServices
): Promise<void> {
  stopTaskReminders();
  const taskService = createTaskService(services);
  if (!taskService) {
    logger.warn('Task reminders not started: KG services unavailable');
    return;
  }
  const next = createTaskReminderRuntime({
    taskService,
    settings: (services.kgSettingsService as never) ?? null,
    activityRegistry: (services.activityRegistryService as never) ?? null,
    platform: createElectronReminderPlatform(),
    log: logger,
  });
  runtime = next;
  await next.start();
}

export function stopTaskReminders(): void {
  runtime?.stop();
  runtime = null;
}

/** Re-arm the reminder timer after a task create / update / delete. */
export function notifyTaskWrite(): void {
  runtime?.notifyTaskWrite();
}
