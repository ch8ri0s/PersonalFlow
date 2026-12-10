// SPDX-License-Identifier: EUPL-1.2
/**
 * Input caps of the plain-language question entry points (Story 91.5),
 * shared by the IPC schemas and the renderer so an over-cap question is
 * refused client-side with the same "too long" copy, never cut.
 */

/** Command palette question (`kg:intelligence:nlQuery`), trimmed characters. */
export const NL_QUERY_MAX_CHARS = 500;

/** Chat message (`kg:chat:query`), characters. */
export const CHAT_QUERY_MAX_CHARS = 2000;
