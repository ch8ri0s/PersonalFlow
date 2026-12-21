// SPDX-License-Identifier: EUPL-1.2
import type { Change } from './UnifiedDataFacade.types';

/** Ids a change covers: a coalesced broadcast lists them all in `entityIds` (AD-28). */
export function changedIds(change: Change): readonly string[] {
  return change.entityIds?.length ? change.entityIds : [change.entityId];
}

/** Whether `change` touches entity `id`, including non-first ids of a coalesced broadcast. */
export function changeTouches(change: Change, id: string): boolean {
  return changedIds(change).includes(id);
}
