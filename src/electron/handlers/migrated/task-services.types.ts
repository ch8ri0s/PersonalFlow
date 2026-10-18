// SPDX-License-Identifier: EUPL-1.2
/**
 * Narrow service interface for the task IPC handler factory (M9).
 *
 * Slice m9-1 serves only the pure `kg:task:parseDue` channel, so nothing is
 * injected yet. Slice m9-2 adds the `TaskService` here.
 */
export interface TaskHandlerServices {}
