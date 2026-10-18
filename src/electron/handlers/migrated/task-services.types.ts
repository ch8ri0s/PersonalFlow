// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the task IPC handler factory (M9).
 * `kg:task:parseDue` is pure, so it works even when no service is injected.
 */
import type { TaskService } from '../../../services/kg/tasks/TaskService';

export interface TaskHandlerServices {
  taskService?: TaskService | null;
  /** Called after a successful create / update / delete (re-arms reminders). */
  onTasksChanged?: () => void;
}
