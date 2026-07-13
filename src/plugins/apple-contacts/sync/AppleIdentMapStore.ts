// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleIdentMapStore -- durable localIdent -> Apple-assigned-id rekey index
 * (Story 53.5 review PATCH F1).
 *
 * Apple assigns its OWN identifier when a local-only contact is first pushed
 * (`AppleContactWritePort.create()`). The shared, UNMODIFIED `SyncEngine`
 * (ADR-E2) calls `SyncConnector.upload(ident, payload)`/`deleteRemote(ident)`
 * with the ORIGINAL local `ident` on every subsequent call for that same
 * item -- the engine never threads `remote_ref`/base-snapshot state back into
 * the connector (confirmed against `SyncConnector.types.ts`/`SyncEngine.ts`:
 * `applyItem`'s `COPY_LOCAL_TO_REMOTE`/`DELETE_REMOTE` branches always pass
 * `state.ident`, never `remote.ref`/`base?.remote_ref`). Without a durable
 * rekey, editing that SAME local-only contact a second time re-hits
 * `upload()`'s create-vs-update decision under the ORIGINAL local ident
 * (never recognized as a known Apple id) and silently DUPLICATES the Apple
 * contact instead of updating the one already created; `deleteRemote()`
 * would similarly target a non-existent Apple id.
 *
 * `AppleSyncConnector` persists the create-time `ident -> appleId` mapping
 * here (settings-service-backed, same pattern as `AppleSyncTokenStore`) so
 * the rekey survives a process restart -- an in-memory `Map`/`Set` alone
 * would not (see the 53.5 Dev Agent Record's prior "known limitation" note,
 * corrected by this patch).
 *
 * @module plugins/apple-contacts/sync/AppleIdentMapStore
 */
import type { AppleSyncTokenSettingsPort } from './AppleSyncTokenStore';

/** The settings key holding the JSON-encoded `{ [localIdent]: appleId }` map. */
export const APPLE_SYNC_IDENT_MAP_KEY = 'appleSync.engine.identMap';

/** The settings category new engine-connector state is filed under (matches `AppleSyncTokenStore`). */
const IDENT_MAP_SETTING_CATEGORY = 'apple_sync_engine';

/** Structural persistence contract `AppleSyncConnector` depends on -- never a
 * concrete class -- so unit tests can inject a trivial in-memory fake. */
export interface AppleIdentMapPersistence {
  load(): Promise<Map<string, string>>;
  save(map: Map<string, string>): Promise<void>;
}

/**
 * Settings-backed rekey index (production). Reuses `AppleSyncTokenSettingsPort`
 * -- structurally identical to the settings surface `AppleSyncTokenStore`
 * already depends on -- rather than declaring a second, duplicate port type.
 */
export class AppleIdentMapStore implements AppleIdentMapPersistence {
  constructor(private readonly settings: AppleSyncTokenSettingsPort) {}

  /** Load the persisted rekey index, or an empty map when none is stored yet
   * or the stored value is corrupt/foreign (defensive -- never throws). */
  async load(): Promise<Map<string, string>> {
    const result = await this.settings.getSetting(APPLE_SYNC_IDENT_MAP_KEY);
    if (!result.success || typeof result.data !== 'string' || !result.data) {
      return new Map();
    }
    try {
      const parsed: unknown = JSON.parse(result.data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return new Map();
      }
      const entries = Object.entries(parsed as Record<string, unknown>).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      );
      return new Map(entries);
    } catch {
      return new Map();
    }
  }

  /** Persist the full rekey index (write-through). The map holds one entry
   * per local-only contact this connector has ever pushed to Apple for the
   * first time -- small relative to the store, never worth a delta encoding. */
  async save(map: Map<string, string>): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_IDENT_MAP_KEY,
      value: JSON.stringify(Object.fromEntries(map)),
      category: IDENT_MAP_SETTING_CATEGORY,
    });
  }

  /** Clear the persisted rekey index (Story 53.6 Patch F: reset/disconnect
   * must forget every `localIdent -> appleId` rekey, or a later re-import
   * could mis-key a brand-new local contact against a stale Apple id). */
  async clear(): Promise<void> {
    await this.settings.setSetting({
      key: APPLE_SYNC_IDENT_MAP_KEY,
      value: null,
      category: IDENT_MAP_SETTING_CATEGORY,
    });
  }
}

/**
 * In-memory fallback (test/dev default) when no durable settings port is
 * wired. NOT used in production composition -- `composeAppleSyncEngine.ts`
 * always wires the settings-backed `AppleIdentMapStore` above. Exists purely
 * so `AppleSyncConnector`'s many existing 2-arg unit-test call sites
 * (`new AppleSyncConnector(bridge, writePort)`) keep working unchanged: they
 * only ever exercise a single connector instance within one test, so
 * in-process-only persistence is sufficient there.
 */
export class InMemoryAppleIdentMapStore implements AppleIdentMapPersistence {
  private map = new Map<string, string>();

  async load(): Promise<Map<string, string>> {
    return new Map(this.map);
  }

  async save(map: Map<string, string>): Promise<void> {
    this.map = new Map(map);
  }
}
