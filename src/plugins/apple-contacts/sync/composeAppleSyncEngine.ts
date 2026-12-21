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
 * Story 53.5 made no `SyncEngine.ts` edits (AC7): this file composes the
 * shared engine with Apple-specific pieces. DW-160 later added one additive,
 * provider-neutral engine seam (`SyncConnector.canWriteRemote` +
 * `SyncRunSummary.deferred`).
 *
 * DW-160 (FR32/FR33): the Apple write port is wrapped in the upload-side write
 * gate (`AppleRemoteWriteGate.ts`) before the connector sees it. Every
 * upload/delete the engine decides on re-reads `macContacts.writeBackEnabled`
 * and the `mac_contacts` consent gate first; a refusal defers just that write
 * through that seam (`canWriteRemote()`, counted in `deferred`; a no-op for
 * connectors without the check), so local rows stay local and un-synced
 * while the read half of the pass keeps importing.
 *
 * @module plugins/apple-contacts/sync/composeAppleSyncEngine
 */

import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { EntityService } from '../../../services/kg/EntityService.types';
import { SyncEngine } from '../../../services/kg/sync/SyncEngine';
import { SyncStatusRepository } from '../../../services/kg/sync/SyncStatusRepository';
import { SyncConflictRepository } from '../../../services/kg/sync/SyncConflictRepository';
import { PolicyDrivenConflictSink } from '../../../services/kg/sync/PolicyDrivenConflictSink';
import { ConflictResolutionService } from '../../../services/kg/sync/ConflictResolutionService';
import {
  DEFAULT_CONFLICT_RESOLUTION_POLICY,
  type ConflictPolicyConfig,
  type ConflictResolutionPolicyValue,
} from '../../../services/kg/sync/ConflictResolutionPolicy';
import type {
  RawRecord,
  SyncRunSummary,
} from '../../../services/kg/sync/SyncConnector.types';
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';
import { ObservationRepository } from '../../../repositories/ObservationRepository';
import { SyncCursorStore } from '../../../repositories/SyncCursorStore';
import {
  AppleLocalStore,
  APPLE_SOURCE_CONNECTOR,
  isAppleSourceRecordTombstoned,
  type AppleEntityResolver,
} from './AppleLocalStore';
import {
  AppleSyncConnector,
  AppleChangeHistoryTokenError,
  type AppleContactWritePort,
} from './AppleSyncConnector';
import {
  AppleSyncTokenStore,
  type AppleSyncTokenSettingsPort,
} from './AppleSyncTokenStore';
import { AppleIdentMapStore } from './AppleIdentMapStore';
import {
  gateAppleWritePort,
  isAppleRemoteWriteAllowed,
} from './AppleRemoteWriteGate';
import type { ConsentDecision } from '../services/appleConsentGate';
import type { AppleChangeHistoryBridge } from '../native/AppleChangeHistoryBridge.types';
import type { AppleContactsAutoSyncScheduler } from '../services/AppleContactsAutoSyncScheduler';

/** The engine `source` the Apple connector reports (`AppleSyncConnector.source`)
 * — the key `PolicyDrivenConflictSink` looks the resolution policy up under. */
const APPLE_CONFLICT_POLICY_SOURCE = 'apple';

/** Settings key holding the user's Apple conflict-resolution policy (Story 53.2/53.7). */
const APPLE_CONFLICT_POLICY_SETTING_KEY =
  'macContacts.conflictResolutionPolicy';

/**
 * Review P1 (HIGH — vocabulary mismatch): the settings UI
 * (`WriteBackSettings.tsx` / `useAppleSync.ts`'s `ConflictPolicy` type)
 * persists `macContacts.conflictResolutionPolicy` using its OWN vocabulary
 * ('prefer_personalflow' | 'prefer_apple' | 'always_ask'), never the
 * engine's ('prefer_local' | 'prefer_remote' | 'review'). Without this
 * translation table every UI choice fails the old strict equality check
 * below and silently degrades to 'review' on every run, so a user who picks
 * "prefer PersonalFLOW" or "prefer Apple" never actually gets auto-resolution.
 * The engine vocabulary is ALSO accepted unchanged (e.g. a caller/test that
 * writes it directly) -- both are valid inputs to this reader. The settings
 * WRITE path is untouched: the UI keeps persisting its own vocabulary.
 */
const CONFLICT_POLICY_ALIASES: Record<string, ConflictResolutionPolicyValue> = {
  prefer_personalflow: 'prefer_local',
  prefer_local: 'prefer_local',
  prefer_apple: 'prefer_remote',
  prefer_remote: 'prefer_remote',
  always_ask: 'review',
  review: 'review',
};

/** Read the live conflict-resolution policy from settings, defaulting to
 * `review` when unset or invalid (Story 53.7 AC3). Live per call — never
 * cached at construction (MCP-consent memory: gates re-check per run). */
async function readConflictPolicy(
  settings: AppleSyncTokenSettingsPort
): Promise<ConflictResolutionPolicyValue> {
  try {
    const result = await settings.getSetting(APPLE_CONFLICT_POLICY_SETTING_KEY);
    const value = result.success ? result.data : undefined;
    if (typeof value === 'string' && value in CONFLICT_POLICY_ALIASES) {
      return CONFLICT_POLICY_ALIASES[value];
    }
  } catch {
    // fall through to the safe default
  }
  return DEFAULT_CONFLICT_RESOLUTION_POLICY;
}

export interface AppleSyncEngineDeps {
  db: IDatabaseAccess;
  bridge: AppleChangeHistoryBridge;
  /** The RAW Apple write port. Never handed to the connector as-is: it is
   * wrapped in the DW-160 write gate first (see {@link composeAppleSyncEngine}). */
  writePort: AppleContactWritePort;
  settings: AppleSyncTokenSettingsPort;
  entityService: EntityService;
  /**
   * DW-160: the `mac_contacts` consent gate, consulted by the write gate on
   * every Apple write (after `macContacts.writeBackEnabled`). Must re-read on
   * every call; anything other than `'allow'` defers the write.
   */
  checkMacContactsConsent: () => Promise<ConsentDecision>;
}

export interface AppleSyncEngineComposition {
  engine: SyncEngine;
  connector: AppleSyncConnector;
  tokenStore: AppleSyncTokenStore;
  cursorStore: SyncCursorStore;
  /** Re-read the live conflict-resolution policy into the sink's config
   * (Story 53.7 AC3). Called by {@link runAppleSyncOnce} before each run so a
   * settings change takes effect on the very next sync without reconstruction. */
  refreshConflictPolicy: () => Promise<void>;
  /**
   * Review P4 (MED — broadcast gate misses policy auto-resolution): the
   * shared `SyncRunSummary` the engine returns has no "conflicts
   * auto-resolved this run" signal -- only the raw `conflicts` count
   * (open + resolved combined) and `conflictOutcomes`. A `prefer_local` /
   * `prefer_remote` run can mutate contact data via auto-resolution while
   * `summary.applied` stays 0 (the mutation happened inside
   * `PolicyDrivenConflictSink.record()`, not `AppleLocalStore.apply`), so
   * callers that gate a `kg:change` broadcast on `applied > 0` alone
   * (`../index.ts#runEngineOnce`) miss it. Exposed here (rather than
   * widening the shared `SyncRunSummary` type) so this stays Apple-connector
   * -local; {@link runAppleSyncOnce} resets it at the start of every run.
   */
  conflictSink: PolicyDrivenConflictSink;
  /**
   * DW-282: the ids of the Contacts the engine's resolver provisioned since
   * the last drain, cleared by the call. The resolver creates them outside
   * the contact facade (first/last name only; emails/phones live in the
   * source records), so the caller hands them to the host duplicate check
   * (`PluginContext.contactDedup`) after the run has written their records.
   */
  drainCreatedEntityIds: () => string[];
  /**
   * DW-302: the ids of EXISTING Contacts whose Apple source record the engine
   * wrote or tombstoned since the last drain (minus the ids it created, which
   * {@link drainCreatedEntityIds} hands to the duplicate check), cleared by
   * the call. The caller re-keys them through `PluginContext.contactDedup`.
   * Created ids are excluded whichever drain runs first: `drainCreatedEntityIds`
   * removes them from the touched set, and this drain filters out any still
   * pending in the created set.
   */
  drainUpdatedEntityIds: () => string[];
}

/** Extract normalized (trimmed/lowercased), non-empty email values from an
 * Apple `RawRecord`'s `methods` array (Patch B natural-key dedup guard). */
function extractNormalizedEmails(payload: RawRecord): string[] {
  const rawMethods = (payload as { methods?: unknown }).methods;
  const methods = Array.isArray(rawMethods) ? rawMethods : [];
  const emails: string[] = [];
  for (const entry of methods) {
    if (!entry || typeof entry !== 'object') continue;
    const method = entry as Record<string, unknown>;
    if (
      typeof method.method_type === 'string' &&
      method.method_type.toLowerCase() === 'email' &&
      typeof method.value === 'string'
    ) {
      const normalized = method.value.trim().toLowerCase();
      if (normalized) emails.push(normalized);
    }
  }
  return emails;
}

/** Normalized `"first last"` name key, or `null` when neither name is set. */
function normalizedFullName(payload: RawRecord): string | null {
  const first =
    typeof payload.first_name === 'string' ? payload.first_name.trim() : '';
  const last =
    typeof payload.last_name === 'string' ? payload.last_name.trim() : '';
  const full = `${first} ${last}`.trim().toLowerCase();
  return full.length > 0 ? full : null;
}

/**
 * Story 53.6 Patch B (HIGH — duplicate KG entities on ident divergence):
 * on an exact-ident miss, look for an existing entity this connector already
 * has an Apple source record for — under a DIFFERENT ident — that matches on
 * a stable natural key (normalized email, else an UNAMBIGUOUS normalized full
 * name). This is the cutover risk the 53.6 migration's Dev Notes Q2 flags as
 * residual: a cross-container linked Apple card can report a per-container
 * ident that differs from the migrated legacy unified ident, and without
 * this guard the exact-ident-only lookup in `resolveEntityId` mints a brand
 * new (duplicate) KG entity for what is really the same contact.
 *
 * Deliberately NOT the full `UnifiedDedupMatcher`/Fellegi-Sunter pipeline —
 * that requires blocking-key candidate generation and heavier scoring
 * infrastructure this narrow, per-event resolver seam isn't set up to carry.
 * A stable email match is decisive — including a *failed* email match.
 * When the incoming card has emails and none of them overlap a candidate,
 * that is a different person: do not fall through to unique-name matching.
 * Name matching is only the "else" (no emails on the incoming card), and
 * an ambiguous name match (more than one candidate shares the normalized
 * full name) is deliberately NOT trusted — risking a wrong auto-merge is
 * worse than the rare, review-net-covered duplicate this guard targets.
 * Provider-neutral to the shared engine: this lives in the connector
 * composition (never `SyncEngine`/`AppleLocalStore`), so ADR-E2 (engine
 * frozen) holds.
 */
function findExistingEntityByNaturalKey(
  sourceRecordRepo: ContactSourceRecordRepository,
  ident: string,
  payload: RawRecord
): string | null {
  const emails = extractNormalizedEmails(payload);
  const fullName = normalizedFullName(payload);
  if (emails.length === 0 && !fullName) return null;

  const candidates = sourceRecordRepo
    .getBySourceConnector('apple')
    .filter(
      (record) =>
        record.remoteId !== ident && !isAppleSourceRecordTombstoned(record)
    );

  if (emails.length > 0) {
    for (const candidate of candidates) {
      const candidatePayload = candidate.payload as RawRecord | null;
      if (!candidatePayload) continue;
      const candidateEmails = extractNormalizedEmails(candidatePayload);
      if (candidateEmails.some((email) => emails.includes(email))) {
        return candidate.entityId;
      }
    }
    // Emails were present and none matched. Falling through to a unique
    // name would collapse two different people who share a common name
    // (the sequential "only one Jane Doe so far" case) onto one KG
    // contact; write-back then unions both Apple cards.
    return null;
  }

  if (fullName) {
    const nameMatches = candidates.filter((candidate) => {
      const candidatePayload = candidate.payload as RawRecord | null;
      return (
        !!candidatePayload && normalizedFullName(candidatePayload) === fullName
      );
    });
    if (nameMatches.length === 1) {
      return nameMatches[0].entityId;
    }
  }

  return null;
}

/**
 * Default entity provisioner (Task 2, Open Question 3): the 52.1 raw layer
 * requires an existing `entities.id` for every source record. Reuses the
 * entity already backing a previously-seen ident; on a miss, checks the
 * Patch B natural-key dedup guard before falling through to provisioning a
 * brand-new minimal `Contact` entity. Injected as an `AppleEntityResolver`
 * (not hard-coded into `AppleLocalStore`) so unit tests can substitute a
 * trivial fake instead of a real `EntityService`. Exported for the
 * integration test suite to drive the REAL production resolver rather than a
 * bespoke fake (Story 53.6 review: the cutover test must prove the actual
 * fix, not a re-implementation of it).
 *
 * DW-282: when `createdIds` is given, every entity the resolver provisions
 * is recorded there (never a reused/natural-key match) so the composition
 * can hand the new contacts to the host duplicate check after the run.
 */
export function makeDefaultEntityResolver(
  sourceRecordRepo: ContactSourceRecordRepository,
  entityService: EntityService,
  createdIds?: Set<string>
): AppleEntityResolver {
  return {
    async resolveEntityId(ident, payload) {
      const existing = sourceRecordRepo.getByConnectorRemoteId('apple', ident);
      if (existing) return existing.entityId;

      const dedupMatch = findExistingEntityByNaturalKey(
        sourceRecordRepo,
        ident,
        payload
      );
      if (dedupMatch) return dedupMatch;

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
      createdIds?.add(result.data.id);
      return result.data.id;
    },
  };
}

/**
 * Story 53.6 Patch A (HIGH — first run must be a clean resync): the 53.5
 * dark-launch may have persisted a real `AppleSyncTokenStore` cursor (e.g. a
 * manual/dev exercise of the dark-launched path); the cutover migration is a
 * raw-SQL migration and cannot safely reach into the entity-backed settings
 * store to clear it (Settings are KG `Setting` entities, not a plain table —
 * reaching into that from a migration would be fragile/invasive). Without
 * clearing it, the FIRST post-cutover engine run would resume INCREMENTALLY
 * off that stale per-container cursor instead of running the empty-token ->
 * DropEverything resync AC1/AC5 require against the newly-seeded
 * `sync_status` base snapshot.
 *
 * Gated by a persisted flag so this fires EXACTLY ONCE across the go-live
 * boundary — never on every subsequent app restart, which would defeat
 * incremental sync forever. Routed through `AppleSyncTokenStore`'s
 * `loadCutoverResyncDone`/`saveCutoverResyncDone` accessors (rather than
 * reading/writing the flag inline against `settings`) so those accessors
 * have a genuine production caller instead of sitting orphaned.
 */
async function ensureCutoverForcesFreshResync(
  tokenStore: AppleSyncTokenStore,
  cursorStore: SyncCursorStore
): Promise<void> {
  const done = await tokenStore.loadCutoverResyncDone();
  if (done) return; // already done -- never repeat
  cursorStore.clear(APPLE_SOURCE_CONNECTOR);
  await tokenStore.saveCutoverResyncDone();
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
  const sourceRecordRepo = new ContactSourceRecordRepository(deps.db);

  // Story 53.7 (AC3): the composition-root conflict sink is the POLICY-DRIVEN
  // one, not a plain RepositoryConflictSink. A both-changed conflict is always
  // persisted, then auto-resolved per the live `macContacts.
  // conflictResolutionPolicy` setting (prefer_local/prefer_remote) or left open
  // for the Review Inbox (review, the default). `policyConfig` is a mutable
  // object the sink reads on every `record()`; `refreshConflictPolicy` re-seeds
  // it before each run so a settings change lands on the next sync.
  const conflictRepo = new SyncConflictRepository(deps.db);
  const resolutionService = new ConflictResolutionService({
    conflictRepo,
    statusRepo,
    sourceRecordRepo,
    observationRepo: new ObservationRepository(deps.db),
    db: deps.db,
  });
  const policyConfig: ConflictPolicyConfig = {};
  const refreshConflictPolicy = async (): Promise<void> => {
    policyConfig[APPLE_CONFLICT_POLICY_SOURCE] = await readConflictPolicy(
      deps.settings
    );
  };
  await refreshConflictPolicy(); // seed before the first run
  const sink = new PolicyDrivenConflictSink({
    conflictRepo,
    resolutionService,
    policyConfig,
  });
  const createdEntityIds = new Set<string>();
  const entityResolver = makeDefaultEntityResolver(
    sourceRecordRepo,
    deps.entityService,
    createdEntityIds
  );
  const touchedEntityIds = new Set<string>();
  const localStore = new AppleLocalStore(
    sourceRecordRepo,
    entityResolver,
    APPLE_SOURCE_CONNECTOR,
    touchedEntityIds
  );
  const cursorStore = new SyncCursorStore(deps.db);
  const tokenStore = new AppleSyncTokenStore(deps.settings);
  const identMapStore = new AppleIdentMapStore(deps.settings);

  // Patch A (HIGH): force exactly one clean resync across the cutover
  // go-live boundary before seeding the connector's starting token.
  await ensureCutoverForcesFreshResync(tokenStore, cursorStore);

  const seededToken =
    initialToken ?? cursorStore.load(APPLE_SOURCE_CONNECTOR) ?? undefined;
  // DW-160 (FR32): the connector only ever sees the GATED port. Each write --
  // and the engine's `canWriteRemote()` check ahead of it -- re-reads
  // `macContacts.writeBackEnabled`, then `mac_contacts` consent; a refusal
  // defers the write without stopping the read half of the pass (FR33).
  const writePort = gateAppleWritePort(deps.writePort, () =>
    isAppleRemoteWriteAllowed({
      settings: deps.settings,
      checkMacContactsConsent: deps.checkMacContactsConsent,
    })
  );
  const connector = new AppleSyncConnector(
    deps.bridge,
    writePort,
    seededToken,
    identMapStore,
    // Patch C (HIGH): a write-back drained before the first resync must see
    // an already-live `contact_source_records` row as KNOWN-ON-APPLE.
    (appleId) => {
      const record = sourceRecordRepo.getByConnectorRemoteId('apple', appleId);
      return !!record && !isAppleSourceRecordTombstoned(record);
    }
  );
  const engine = new SyncEngine({
    statusRepo,
    localStore,
    sink,
    // AC8: per-item status commits run inside a REAL transaction in
    // production -- the engine's documented wiring (`SyncEngine.ts`,
    // `SyncEngineDeps.withTransaction`); without it the default pass-through
    // runner left every status upsert non-transactional. The engine only ever
    // passes SYNCHRONOUS callbacks to this runner (`SyncEngine.commit`), so
    // `IDatabaseAccess.withTransaction`'s sync-callback contract holds.
    withTransaction: <T>(fn: () => T): T => deps.db.withTransaction(fn),
  });

  return {
    engine,
    connector,
    tokenStore,
    cursorStore,
    refreshConflictPolicy,
    conflictSink: sink,
    drainCreatedEntityIds: () => {
      const ids = [...createdEntityIds];
      createdEntityIds.clear();
      // Created ids are re-keyed by the duplicate check: never re-key twice
      // (guards the created-first order; drainUpdatedEntityIds guards the other).
      for (const id of ids) touchedEntityIds.delete(id);
      return ids;
    },
    drainUpdatedEntityIds: () => {
      const ids = [...touchedEntityIds].filter(
        (id) => !createdEntityIds.has(id)
      );
      touchedEntityIds.clear();
      return ids;
    },
  };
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
  let summary: SyncRunSummary;
  try {
    // P4: reset the auto-resolved counter so it reflects only the run about
    // to happen, not any prior run's leftover count.
    composition.conflictSink.resetAutoResolvedCount();
    // AC3: re-read the live conflict policy so a both-changed conflict this run
    // auto-resolves (or lands open) per the CURRENT setting, not a stale one.
    await composition.refreshConflictPolicy();
    summary = await composition.engine.run(composition.connector);
  } catch (error) {
    // change-history-expired / invalid-anchor: the connector already cleared
    // its IN-MEMORY cursor (`AppleSyncConnector.listChanges`), but the
    // PERSISTED token must be invalidated too -- otherwise a process restart
    // reseeds the connector with the stale token and replays one
    // guaranteed-failing run before recovering.
    if (error instanceof AppleChangeHistoryTokenError) {
      composition.cursorStore.clear(APPLE_SOURCE_CONNECTOR);
    }
    throw error;
  }
  if (summary.newToken !== undefined) {
    composition.cursorStore.save(APPLE_SOURCE_CONNECTOR, summary.newToken);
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
