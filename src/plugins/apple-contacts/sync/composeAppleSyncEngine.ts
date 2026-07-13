// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Composition root for the Story 53.5 engine-based Apple sync path (Task 4,
 * AC5/AC7).
 *
 * DARK LAUNCH (AC8, Open Question 2): nothing in production `onLoad()`
 * (`../index.ts`) calls `composeAppleSyncEngine`/`runAppleSyncOnce` yet --
 * they exist, are fully unit-tested, and give Story 53.6 a single tested
 * seam to wire up at cutover instead of re-deriving the construction order.
 * The OLD AppleScript-scan / `MacContactsChangeDetector` path (wired in
 * `../index.ts#onLoad`) is untouched and remains the only path that actually
 * runs in production until 53.6 flips this one on.
 *
 * No `SyncEngine.ts` edits (AC7): this file only composes the existing,
 * unmodified shared engine with Apple-specific pieces.
 *
 * @module plugins/apple-contacts/sync/composeAppleSyncEngine
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import { SyncEngine } from '../../../services/kg/sync/SyncEngine';
import { SyncStatusRepository } from '../../../services/kg/sync/SyncStatusRepository';
import { SyncConflictRepository } from '../../../services/kg/sync/SyncConflictRepository';
import { RepositoryConflictSink } from '../../../services/kg/sync/RepositoryConflictSink';
import type { SyncRunSummary } from '../../../services/kg/sync/SyncConnector.types';
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { AppleLocalStore, type AppleEntityResolver } from './AppleLocalStore';
import {
  AppleSyncConnector,
  type AppleContactWritePort,
} from './AppleSyncConnector';
import {
  AppleSyncTokenStore,
  type AppleSyncTokenSettingsPort,
} from './AppleSyncTokenStore';
import { AppleIdentMapStore } from './AppleIdentMapStore';
import type { AppleChangeHistoryBridge } from '../native/AppleChangeHistoryBridge.types';
import type { AppleContactsAutoSyncScheduler } from '../services/AppleContactsAutoSyncScheduler';

export interface AppleSyncEngineDeps {
  db: IDatabaseAccess;
  bridge: AppleChangeHistoryBridge;
  writePort: AppleContactWritePort;
  settings: AppleSyncTokenSettingsPort;
  entityService: EntityService;
}

export interface AppleSyncEngineComposition {
  engine: SyncEngine;
  connector: AppleSyncConnector;
  tokenStore: AppleSyncTokenStore;
}

/**
 * Default entity provisioner (Task 2, Open Question 3): the 52.1 raw layer
 * requires an existing `entities.id` for every source record. Reuses the
 * entity already backing a previously-seen ident; for a brand-new
 * per-container ident, creates a minimal `Contact` entity to hang the raw
 * record off of. Injected as an `AppleEntityResolver` (not hard-coded into
 * `AppleLocalStore`) so unit tests can substitute a trivial fake instead of
 * a real `EntityService`.
 */
function makeDefaultEntityResolver(
  sourceRecordRepo: ContactSourceRecordRepository,
  entityService: EntityService
): AppleEntityResolver {
  return {
    async resolveEntityId(ident, payload) {
      const existing = sourceRecordRepo.getByConnectorRemoteId('apple', ident);
      if (existing) return existing.entityId;

      const result = await entityService.createEntity('Contact', {
        first_name: payload.first_name ?? undefined,
        last_name: payload.last_name ?? undefined,
        source: 'apple_contacts',
      });
      if (!result.success || !result.data) {
        throw new Error(
          `AppleLocalStore: failed to provision an entity for ident '${ident}': ${
            result.error ?? 'unknown error'
          }`
        );
      }
      return result.data.id;
    },
  };
}

/**
 * Build the full engine-based Apple sync stack (Task 4.1): `SyncEngine`
 * wired with the real `SyncStatusRepository`, `RepositoryConflictSink`
 * (Story 53.2), and `AppleLocalStore` over the 52.1 raw layer, plus the
 * `AppleSyncConnector` that runs on it. NOT invoked from
 * `../index.ts#onLoad()` (AC8) -- see the module doc.
 *
 * F4 (Story 53.5 review PATCH): loads the persisted `AppleSyncTokenStore`
 * cursor and seeds the connector with it when the caller doesn't pass an
 * explicit `initialToken` -- previously nothing ever called `tokenStore.load()`,
 * so every process restart forced a full O(store) resync even though a valid
 * cursor was sitting in settings. An explicit `initialToken` argument (e.g. a
 * test asserting a specific starting point) still wins over the persisted
 * value. Async because loading the token is itself async; this makes the
 * FUNCTION async rather than adding a separate synchronous "seed later" step.
 */
export async function composeAppleSyncEngine(
  deps: AppleSyncEngineDeps,
  initialToken?: string
): Promise<AppleSyncEngineComposition> {
  const statusRepo = new SyncStatusRepository(deps.db);
  const sink = new RepositoryConflictSink(new SyncConflictRepository(deps.db));
  const sourceRecordRepo = new ContactSourceRecordRepository(deps.db);
  const entityResolver = makeDefaultEntityResolver(
    sourceRecordRepo,
    deps.entityService
  );
  const localStore = new AppleLocalStore(sourceRecordRepo, entityResolver);
  const tokenStore = new AppleSyncTokenStore(deps.settings);
  const identMapStore = new AppleIdentMapStore(deps.settings);
  const seededToken = initialToken ?? (await tokenStore.load());
  const connector = new AppleSyncConnector(
    deps.bridge,
    deps.writePort,
    seededToken,
    identMapStore
  );
  const engine = new SyncEngine({ statusRepo, localStore, sink });

  return { engine, connector, tokenStore };
}

/**
 * Run one engine sync and persist the resulting cursor (AC2). The token is
 * saved and the connector's own cursor advanced ONLY on a fully successful,
 * non-aborted, zero-failure run (`summary.newToken !== undefined`) --
 * `undefined` means "keep the currently persisted token" (53.1 Open Q1
 * semantics: an abort or per-item failure must not advance past unretried
 * work), so both stores are deliberately left untouched in that case.
 */
export async function runAppleSyncOnce(
  composition: AppleSyncEngineComposition
): Promise<SyncRunSummary> {
  const summary = await composition.engine.run(composition.connector);
  if (summary.newToken !== undefined) {
    await composition.tokenStore.save(summary.newToken);
    composition.connector.advanceToken(summary.newToken);
  }
  return summary;
}

/**
 * Task 3.2: wire the 53.4 bridge's `on('changed')` wake-up ping into the
 * EXISTING (legacy) auto-sync scheduler as a "sync now" trigger. Independent
 * of the dark-launched engine path above -- this only makes the OLD
 * `MacContactsChangeDetector`-driven scheduler more responsive; AC8 keeps
 * that path fully live, so improving its responsiveness is in scope even
 * though the new engine stays dark. A stateless ping (no payload) -- the
 * scheduler re-derives everything itself via `tick()`. Returns an
 * unsubscribe function.
 */
export function wireChangeNotificationTrigger(
  bridge: AppleChangeHistoryBridge,
  scheduler: AppleContactsAutoSyncScheduler
): () => void {
  const listener = (): void => scheduler.triggerSyncNow();
  bridge.on('changed', listener);
  return () => {
    // F7: `off()` is now a required member of `AppleChangeHistoryBridge`
    // (never `off?()`), so this always removes the real listener instead of
    // silently no-op'ing when an implementer happened to omit it.
    bridge.off('changed', listener);
  };
}
