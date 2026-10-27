// SPDX-License-Identifier: EUPL-1.2
/**
 * Status slice — the shell's announcements (Story 87.8, AD-111).
 *
 * `announce(key, params?)` stores `{ id, key, params }` with a fully
 * qualified translation key and a fresh `id` on every call, so the same
 * message announced twice is still a change. Ids come from a module-level
 * counter, so they keep increasing even after `announcement` is reset to
 * `null`. Nothing renders `announcement` yet: the status region that speaks
 * it arrives with Story 88.1, which also owns any coalescing.
 */

import type { StatusSlice, UISliceCreator } from './types';

/** The last announcement id handed out; only ever increases. */
let lastAnnouncementId = 0;

export const createStatusSlice: UISliceCreator<StatusSlice> = (set) => ({
  announcement: null,

  announce: (key, params) => {
    lastAnnouncementId += 1;
    set(
      { announcement: { id: lastAnnouncementId, key, params } },
      false,
      'announce'
    );
  },
});
