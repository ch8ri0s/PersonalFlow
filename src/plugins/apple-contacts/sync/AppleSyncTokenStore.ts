// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleSyncTokenStore -- Story 54.0 AC8 shrink: cursor persistence (the
 * base64 CNChangeHistory token, the "last completed run" marker) moved to
 * the source-scoped `SyncCursorStore` (`src/repositories/SyncCursorStore.ts`)
 * over the `sync_cursors` table. This module now holds ONLY the Story 53.6
 * cutover-resync one-time flag.
 *
 * Kept as its own lightweight, dependency-free module (rather than folded
 * into `composeAppleSyncEngine.ts`) so the cutover migration's `down()`
 * (Patch H) and its test suite can import `APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY`
 * without pulling in the full engine composition root.
 *
 * @module plugins/apple-contacts/sync/AppleSyncTokenStore
 */

/**
 * Settings key marking that the Story 53.6 cutover's one-time forced resync
 * (Patch A) has already run. Lives here (rather than in
 * `composeAppleSyncEngine.ts`) so the cutover migration's `down()` (Patch H)
 * and its test suite can import this single lightweight, dependency-free
 * module instead of pulling in the full engine composition root.
 */
export const APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY =
  'appleSync.engine.cutoverResyncDone';

/** The settings category new engine-connector state is filed under. */
const TOKEN_SETTING_CATEGORY = 'apple_sync_engine';

/**
 * Minimal structural interface over `SettingsService` (mirrors
 * `MacContactsChangeDetector.ChangeTokenStore`) so this store depends on an
 * interface, never a concrete service -- unit tests inject an in-memory fake.
 */
export interface AppleSyncTokenSettingsPort {
  getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
  setSetting(options: {
    key: string;
    value: unknown;
    category: string;
  }): Promise<{ success: boolean }>;
}

export class AppleSyncTokenStore {
  constructor(private readonly settings: AppleSyncTokenSettingsPort) {}

  /** Whether the one-time cutover resync has already run. */
  async loadCutoverResyncDone(): Promise<boolean> {
    const result = await this.settings.getSetting(
      APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY
    );
    return result.success && result.data === true;
  }

  /** Mark the one-time cutover resync as done. */
  async saveCutoverResyncDone(): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_CUTOVER_RESYNC_FLAG_KEY,
      value: true,
      category: TOKEN_SETTING_CATEGORY,
    });
  }
}
