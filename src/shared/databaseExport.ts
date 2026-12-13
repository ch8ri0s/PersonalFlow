// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 6-3 AC4 — `kg:settings:exportDatabase` answers this error when the
 * user closes the save dialog. Main and renderer share it so the renderer
 * can tell a cancel (no message) from a real failure.
 */
export const DATABASE_EXPORT_CANCELLED = 'Export cancelled by user';
