// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleSyncTokenStore -- persistence for the Story 53.5 engine-based Apple
 * connector's CNChangeHistory cursor (AC2, Task 3.1, Open Question 1).
 *
 * Deliberately NOT `apple_sync_state` (a PER-CONTACT row keyed by
 * `apple_identifier`, Story 9.x) and NOT the legacy
 * `macContacts.changeHistoryToken` settings key `MacContactsChangeDetector`
 * already owns (`native/helpers/change-history.ts` /
 * `MacContactsChangeDetector.ts`) -- that key belongs to the OLD
 * `getChanges`/unified-contact-identity path (AC8: stays fully working,
 * untouched by this story). The new engine-based connector fetches through a
 * SEPARATE RPC method with its own, unrelated CNChangeHistory anchor
 * (per-container, `shouldUnifyResults=false`), so sharing a settings key
 * with the legacy path would silently cross-contaminate two independent
 * cursors.
 *
 * A small, connector-owned key-value row (same settings-service pattern as
 * `MacContactsChangeDetector`'s `ChangeTokenStore`) rather than a new table --
 * migration-friendly per Open Question 1: Story 53.6 discards ALL legacy
 * hash tokens and does a clean resync at cutover, so this token only needs to
 * survive between 53.5-era runs, not across the 53.6 migration boundary.
 *
 * @module plugins/apple-contacts/sync/AppleSyncTokenStore
 */

/** The settings key holding the engine connector's base64 CN history token. */
export const APPLE_SYNC_ENGINE_TOKEN_KEY = 'appleSync.engine.historyToken';

/**
 * The settings key holding the ISO timestamp of the last fully successful
 * engine run (Story 53.6 Patch J — health-readout honesty). Stamped
 * alongside the token on every `save()` call, i.e. only on a genuinely
 * completed, non-aborted, zero-failure run — never on construction or on a
 * migration write, unlike `sync_status.updated_at` (which the pre-Patch-J
 * health readout wrongly read as "last sync").
 */
export const APPLE_SYNC_LAST_COMPLETED_AT_KEY =
  'appleSync.engine.lastSyncCompletedAt';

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

  /** Load the persisted history token, or `undefined` when none is stored yet. */
  async load(): Promise<string | undefined> {
    const result = await this.settings.getSetting(APPLE_SYNC_ENGINE_TOKEN_KEY);
    if (!result.success || typeof result.data !== 'string' || !result.data) {
      return undefined;
    }
    return result.data;
  }

  /**
   * Persist the connector's cursor after a fully successful, non-aborted run
   * (AC2). `undefined` means the run aborted or had per-item failures -- the
   * caller MUST NOT call `save` in that case (the engine's `newToken` is
   * `undefined` precisely to signal "keep the current token").
   */
  async save(token: string): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_ENGINE_TOKEN_KEY,
      value: token,
      category: TOKEN_SETTING_CATEGORY,
    });
    // Patch J: stamp "last completed run" alongside the token — this only
    // ever fires on a fully successful, non-aborted, zero-failure run (see
    // `runAppleSyncOnce`'s doc comment), so it is a truthful completion
    // marker, unlike the migration-timestamp-polluted `sync_status.updated_at`
    // the health readout previously read.
    await this.settings.setSetting({
      key: APPLE_SYNC_LAST_COMPLETED_AT_KEY,
      value: new Date().toISOString(),
      category: TOKEN_SETTING_CATEGORY,
    });
  }

  /** Clear the stored token (drives the resync-first path, AC5). */
  async clear(): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_ENGINE_TOKEN_KEY,
      value: null,
      category: TOKEN_SETTING_CATEGORY,
    });
  }

  /** The ISO timestamp of the last fully successful engine run, or `null`
   * when no run has ever completed (Patch J). */
  async loadLastSyncCompletedAt(): Promise<string | null> {
    const result = await this.settings.getSetting(
      APPLE_SYNC_LAST_COMPLETED_AT_KEY
    );
    if (!result.success || typeof result.data !== 'string' || !result.data) {
      return null;
    }
    return result.data;
  }
}
