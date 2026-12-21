// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the task IPC handler factory (M9).
 * `kg:task:parseDue` is pure, so it works even when no service is injected.
 */
import type { TaskService } from '../../../services/kg/tasks/TaskService';

import type { GraphChangePort } from '../../../services/kg/graphChange';

export interface TaskHandlerServices {
  taskService?: TaskService | null;
  /** AD-28: where committed task changes are announced (no-op when absent). */
  graphChangePort?: GraphChangePort | null;
  /** Called after a successful create / update / delete (re-arms reminders). */
  onTasksChanged?: () => void;
}
