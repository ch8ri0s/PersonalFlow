// SPDX-License-Identifier: EUPL-1.2
/**
 * The LinkedIn column's session memory (Story 87.5, AD-109).
 *
 * A plain renderer module value, never persisted: it reopens the column on
 * the next contact for the rest of the session, and a restart starts with
 * the column closed. It is deliberately separate from
 * `enhancementSidebarOpen`, which is true only while the column is mounted.
 * Only `useLinkedInColumn` reads or writes it.
 */

let rememberedOpen = false;

/** Whether the column should reopen on the next contact detail mount. */
export const isLinkedInColumnRemembered = (): boolean => rememberedOpen;

/** Record the user's open / close (any close ends the memory). */
export const rememberLinkedInColumn = (open: boolean): void => {
  rememberedOpen = open;
};
