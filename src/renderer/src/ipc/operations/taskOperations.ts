// SPDX-License-Identifier: EUPL-1.2
/**
 * Task IPC Operations (M9)
 *
 * Type definitions for `kg:task:*` channels handled by
 * `src/electron/handlers/migrated/taskHandlers.ts`.
 *
 * Channel pattern: kg:task:${methodName}
 */

import type { ServiceResult } from '../createIPCClient';

export interface ParsedDue {
  /** UTC ms. Date-only dues are local midnight in the supplied zone. */
  dueAt: number;
  dueHasTime: boolean;
}

export interface TaskOperations {
  /**
   * Channel: kg:task:parseDue
   * Pure local natural-language date parse. `data` is null when not understood.
   */
  parseDue: (params: {
    text: string;
    now: number;
    tz: string;
  }) => Promise<ServiceResult<ParsedDue | null>>;
}
