// SPDX-License-Identifier: EUPL-1.2
/**
 * Task composer slice (M9) — the one open state shared by the `t` shortcut,
 * the Tasks page and the record Tasks tab, with the records to preselect.
 */

import type { TaskComposerSlice, UISliceCreator } from './types';

export const createTaskComposerSlice: UISliceCreator<TaskComposerSlice> = (
  set
) => ({
  taskComposer: { open: false, recordIds: [] },

  openTaskComposer: (recordIds = []) =>
    set({ taskComposer: { open: true, recordIds } }, false, 'openTaskComposer'),

  closeTaskComposer: () =>
    set(
      { taskComposer: { open: false, recordIds: [] } },
      false,
      'closeTaskComposer'
    ),
});
