// SPDX-License-Identifier: EUPL-1.2
/**
 * Plugin Core Type Definitions
 *
 * Pure type file — ZERO implementation imports.
 * Defines the contract for Plugins (lifecycle bundles), their lifecycle,
 * and the scoped service context they receive.
 *
 * See CONTEXT.md "Extension layer" and ADR-011 for the canonical terms.
 */

import type {
  Entity,
  EntityService,
} from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { TransactionManager } from '../../services/kg/TransactionManager';
import type { IPCHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { AuditLogService } from '../../services/kg/privacy/AuditLogService';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { GraphChangePort } from '../../services/kg/graphChange/GraphChangePort';
import type { ConnectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import type { ContactWorkflowService } from '../../services/kg/workflows/ContactWorkflowService';
import type {
  SyncConnector,
  SyncRunSummary,
} from '../../services/kg/sync/SyncConnector.types';

// ---------------------------------------------------------------------------
// Plugin lifecycle
// ---------------------------------------------------------------------------

/** Status of a plugin in the registry. */
export type PluginStatus =
  | 'registered'
  | 'loaded'
  | 'error'
  | 'disabled'
  | 'unloaded'
  /** AD-31: on the build-time hidden-sources list; never loaded. */
  | 'hidden';

/**
 * Core interface for connector plugins.
 *
 * Plugins implement this to participate in the plugin lifecycle.
 * They receive services exclusively through PluginContext —
 * direct imports from src/services/ or src/repositories/ are
 * blocked by ESLint.
 */
export interface Plugin {
  readonly name: string;
  onLoad(context: PluginContext): Promise<void>;
  onUnload(): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
}

// ---------------------------------------------------------------------------
// Scoped settings accessor
// ---------------------------------------------------------------------------

/**
 * Scoped settings accessor for a single plugin.
 *
 * Auto-prefixes all keys with `plugin.{pluginName}.` so plugins
 * use simple keys like `enabled`, `lastSyncDate`.
 */
export interface PluginSettingsAccessor {
  get(key: string): Promise<unknown>;
  set(key: string, value: string): Promise<void>;
}

// ---------------------------------------------------------------------------
// Host capability interfaces (composed into PluginContext below)
// ---------------------------------------------------------------------------

/**
 * OS-level secure credential storage (macOS Keychain, Windows DPAPI,
 * Linux Secret Service).
 *
 * Plugins MUST use this interface instead of importing `src/utils/keychain`
 * directly — the ESLint plugin boundary blocks that import.
 */
export interface SecureStorage {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

/**
 * OAuth redirect handler — plugins use this for OAuth flows and deep link
 * handling.
 */
export interface OAuthAccess {
  startLoopbackServer(config: { port: number; host: string }): Promise<string>;
  registerCallback(
    state: string,
    handler: (data: {
      code: string;
      state: string;
      error?: string;
      error_description?: string;
    }) => Promise<void>
  ): void;
  unregisterCallback(state: string): void;
  /**
   * Stop the shared loopback server. Only call this from a flow that itself
   * started the server — it is a single host-wide slot, so stopping it from
   * a flow that lost the race would kill another plugin's in-flight OAuth.
   */
  stopLoopbackServer(): void;
  /** Register the LinkedIn deep-link import handler. There is one global slot. */
  registerLinkedinImportHandler(
    handler: (data: Record<string, any>) => Promise<void>
  ): void;
  /** Clear the LinkedIn deep-link import handler slot without draining pending imports. */
  clearLinkedinImportHandler(): void;
}

/**
 * HTTP route registration — plugins register/unregister route prefixes on
 * the shared server.
 */
export interface HttpServerAccess {
  getPort(): number;
  registerRoutes(
    prefix: string,
    handler: (
      req: import('node:http').IncomingMessage,
      res: import('node:http').ServerResponse,
      url: URL
    ) => boolean | void
  ): void;
  unregisterRoutes(prefix: string): void;
}

/** Electron shell & window utilities exposed to plugins. */
export interface ElectronAccess {
  openExternalUrl(url: string): Promise<void>;
  openPath(path: string): Promise<string>;
  getResourcePath(...segments: string[]): Promise<string>;
  sendToRenderer(channel: string, data: any): Promise<void>;
  /**
   * Story 54.5 — call `callback` whenever an app window gains focus
   * (Electron `browser-window-focus`). Returns the unsubscribe; plugins must
   * call it on unload.
   */
  onWindowFocus(callback: () => void): () => void;
}

/** Secure config — read-only access to encrypted OAuth credentials. */
export interface SecureConfigAccess {
  getOAuthCredential(
    provider: string,
    key: string
  ): Promise<string | undefined>;
}

/**
 * Story 50.5 — outcome of routing a matched LinkedIn capture through the
 * shared diff/apply reconciliation engine.
 */
export interface CaptureReconcileSummary {
  /** Fields auto-applied through the diff/apply engine this call. */
  appliedFields: string[];
  /** Fields that disagreed with an already-stored value and were queued to the Review Inbox instead. */
  conflictFields: string[];
  /** Count of NEW Review Inbox suggestions created (excludes already-queued matches). */
  queuedConflicts: number;
  /** Fields applied successfully whose post-commit provenance observation write failed (empty on the happy path). */
  provenanceIncompleteFields: string[];
}

/**
 * Story 50.5 — reconciles a matched LinkedIn capture's company/job_title/
 * location against the contact's stored values via the diff/apply engine.
 * Plugins access this ONLY through `PluginContext.captureReconciler` — the
 * concrete engine lives in `src/electron/services/linkedinCaptureReconcile.ts`
 * and is off-limits to direct plugin imports (see the plugin boundary
 * ESLint rule).
 */
export interface CaptureReconciliationAccess {
  reconcileCapture(
    contactId: string,
    capture: Record<string, unknown>
  ): Promise<{
    success: boolean;
    data?: CaptureReconcileSummary;
    error?: string;
  }>;
}

// ---------------------------------------------------------------------------
// Post-commit entity-change subscription (Story 53.7 AC1)
// ---------------------------------------------------------------------------

/**
 * A single post-commit KG entity mutation, normalized for plugin consumers.
 *
 * Fires AFTER the KG transaction commits (sourced from the main-process
 * `EntityEventEmitter`, Story 45.1 post-commit semantics) so a plugin that
 * projects the edit onto its own connector's local side (e.g. the Apple
 * write-back tap, Story 53.7) never dirties that side for a KG write that
 * ultimately rolled back.
 */
export interface PluginEntityChange {
  readonly operation: 'created' | 'updated' | 'deleted';
  readonly entityId: string;
  /** The entity's `type` (e.g. `'Contact'`) — never lowercased here. */
  readonly entityType: string;
  /** Post-mutation state. Present for `created`/`updated`; the last-known
   * state for `deleted`. Absent only when the host could not capture it. */
  readonly entity?: Entity;
  /** Pre-mutation state — present for `updated` (and `deleted` where the host
   * captured it) so consumers can diff old vs new field values. */
  readonly oldEntity?: Entity;
}

/**
 * Subscribe to post-commit entity mutations. Returns an unsubscribe function
 * the caller MUST invoke on plugin unload/rollback (the underlying
 * `EntityService.onEntityEvent` has no per-listener removal, so the host
 * manages a fan-out registry behind this hook and the returned closure removes
 * exactly this listener — no cross-load leak).
 */
export type PluginEntityChangeUnsubscribe = () => void;

// ---------------------------------------------------------------------------
// Contact sync engine capability (Story 54.2)
// ---------------------------------------------------------------------------

/**
 * One run of the host-composed contact sync engine over a single delta
 * stream. The plugin only translates its provider's change feed into a
 * `SyncConnector`; the host owns the engine, the raw source-record layer,
 * the cursor store and the `kg:change` broadcast (ADR-E2 — the engine is
 * never forked or constructed inside a plugin).
 */
export interface PluginContactSyncRequest {
  /**
   * Sync scope — exactly one delta stream's authority, e.g.
   * `outlook:<Graph user id>`. Must be prefixed with the connector the host
   * bound to this plugin (`<connector>:`); any other source is refused.
   */
  readonly source: string;
  /**
   * Build this run's connector from the persisted cursor (`null` on the
   * first sync, or after the cursor was cleared). The connector's `source`
   * must equal `source` — the engine refuses a mismatch.
   */
  makeConnector(cursor: string | null): SyncConnector;
}

/**
 * Host-composed contact sync, injected as `PluginContext.contactSync`. The
 * host saves the run's new cursor only when the engine returns one, and
 * broadcasts `kg:change` when the run changed contact data.
 */
export interface PluginContactSyncAccess {
  /** Run the shared `SyncEngine` once for `request.source`. */
  runSync(request: PluginContactSyncRequest): Promise<SyncRunSummary>;
  /** ISO time of the last fully successful run of `source`, or null. */
  lastCompletedAt(source: string): string | null;
  /**
   * Live (non-tombstoned) raw records `source` holds — Story 54.3: a full
   * listing of zero while this is above zero blocks the run.
   */
  liveRecordCount(source: string): number;
  /**
   * Up to `limit` live records whose photo is pending: their stored photo
   * change key differs from the engine's `remote_version` (Story 54.3).
   */
  listPhotoPending(source: string, limit: number): PluginPhotoPending[];
  /**
   * Store a fetched contact photo on its raw record (fill-only display,
   * excluded from change detection). `bytes === null` means "no photo"
   * (404); the change key is recorded either way so it is not refetched.
   * True when the record's stored photo changed.
   */
  setPhoto(
    source: string,
    ident: string,
    changeKey: string,
    bytes: Uint8Array | null
  ): boolean;
  /** Broadcast `kg:change` once after a photo pass that stored photos. */
  notifyPhotosStored(source: string, count: number): void;
  /** Read-only sync-health counters for `source` (Story 54.3). */
  getHealth(source: string): PluginContactSyncHealth;
}

/** One photo-pending record (Story 54.3). */
export interface PluginPhotoPending {
  readonly ident: string;
  /** The engine's `remote_version` (Graph `changeKey`) to record. */
  readonly change_key: string;
}

/** Host-side sync-health counters for one source (Story 54.3). */
export interface PluginContactSyncHealth {
  readonly last_completed_at: string | null;
  /** The persisted cursor (the plugin's own format), or null. */
  readonly cursor: string | null;
  readonly open_conflicts: number;
  readonly quarantined: number;
  readonly photos_pending: number;
}

/**
 * DW-282 — host duplicate check for contacts a plugin created OUTSIDE the
 * contact workflow facade (e.g. the Apple engine resolver). The host
 * recomputes their blocking keys from stored state (properties, Email/Phone
 * entities, source records), then runs the unified matcher for them against
 * the whole base and queues likely duplicates for review. Review-only: it
 * never auto-merges. Best-effort: never throws.
 */
export interface ContactDedupPort {
  checkNewContacts(entityIds: readonly string[]): Promise<void>;
  /**
   * DW-302 — recompute the blocking keys of EXISTING contacts whose stored
   * state the plugin changed outside the facade (an updated or tombstoned
   * source record). Re-key only: no duplicate check. Each id is isolated;
   * best-effort, never throws.
   */
  rekeyContacts(entityIds: readonly string[]): Promise<void>;
}

// ---------------------------------------------------------------------------
// PluginContext — the unified host-injected dependency bag
// ---------------------------------------------------------------------------

/**
 * Service context the host injects into a Plugin via `onLoad()`.
 *
 * This is the ONLY way a Plugin should access host services — direct imports
 * from `src/services/` or `src/repositories/` are blocked by ESLint.
 *
 * Carries the Knowledge Graph services, the Plugin's scoped settings
 * accessor, and the host capability primitives (OAuth, secure storage,
 * HTTP routing, IPC factory, secure config, Electron shell). See
 * CONTEXT.md "Extension layer" and ADR-011.
 *
 * Note: this interface used to be split into a cross-platform base and an
 * Electron-specific extension — collapsed in ADR-011 because the only host
 * today is Electron and the speculative split was paying a persistent cast
 * tax in every plugin.
 */
export interface PluginContext {
  // --- Knowledge Graph services ---
  readonly entityService: EntityService;
  readonly relationshipService: RelationshipService;
  readonly searchService: SearchService;
  readonly transactionManager: TransactionManager;
  readonly settings: PluginSettingsAccessor;

  // --- Host services (Electron-bound today; see ADR-011) ---
  /** IPC handler factory — plugins use this to register kg:* channels. */
  readonly ipcFactory: IPCHandlerFactory;
  /** Raw SettingsService — for OAuth config, connector settings. */
  readonly settingsService: SettingsService;
  /** AI suggestion repository — for contact suggestion CRUD. */
  readonly suggestionRepository: AISuggestionRepository;
  /** Audit log service — for privacy-compliant event logging. */
  readonly auditLogService: AuditLogService | null;
  /**
   * Host ConsentService — one instance for the process (ElectronAdapter).
   * Plugins must not construct ConsentService; pass this into gates
   * (`appleConsentGate` / Pick getConsent).
   */
  readonly consentService: ConsentService;
  /** Activity registry — for activity centre integration. */
  readonly activityRegistryService: ActivityRegistryService | null;
  /** Raw DB access — for skip-cache SQL queries. */
  readonly db: IDatabaseAccess | null;
  /** Connector registry — plugins register their IDataConnector here. */
  readonly connectorRegistry: ConnectorRegistry;
  /** OS keychain — secure credential storage for OAuth tokens and secrets. */
  readonly secureStorage: SecureStorage;
  /** Contact workflow service — for contact CRUD operations. */
  readonly contactWorkflowService: ContactWorkflowService;
  /** OAuth redirect handler — for OAuth flows and deep link handling. */
  readonly oauth: OAuthAccess;
  /** HTTP server — register/unregister route prefixes on the shared server. */
  readonly httpServer: HttpServerAccess;
  /** Electron shell & window utilities. */
  readonly electron: ElectronAccess;
  /**
   * AD-28 / AD-8 (Story 80.3) — the host's outward channel for committed
   * graph changes. A plugin whose writes bypass the entity / relationship
   * facades (sync passes updating counters, raw records) announces them
   * here; it never constructs a port or imports the Electron adapter, and
   * never sends `kg:change` through `electron.sendToRenderer`.
   */
  readonly graphChangePort: GraphChangePort;
  /** Secure config — read-only access to encrypted OAuth credentials. */
  readonly secureConfig: SecureConfigAccess;
  /**
   * Story 50.5 — LinkedIn capture reconciliation through the diff/apply
   * engine. `null` when the host hasn't wired it yet (boot-time gating,
   * mirroring `db` / `auditLogService`'s existing pattern) — callers must
   * fall back gracefully rather than throw.
   */
  readonly captureReconciler: CaptureReconciliationAccess | null;
  /**
   * Story 54.2 — the host-composed contact sync engine, bound to this
   * plugin's provenance connector. `null` for plugins that own no contact
   * delta stream (or before the host wires it).
   */
  readonly contactSync: PluginContactSyncAccess | null;
  /**
   * DW-282 — the host duplicate check for contacts the plugin created
   * outside the contact facade. `null` for plugins that create none (or
   * before the host wires it); callers then skip the check.
   */
  readonly contactDedup: ContactDedupPort | null;
  /**
   * Story 53.7 (AC1) — subscribe to post-commit KG entity mutations. Wired in
   * `PluginContextFactory` from the `EntityService` event bus; the returned
   * function unsubscribes exactly this listener.
   */
  readonly onEntityChange: (
    listener: (change: PluginEntityChange) => void
  ) => PluginEntityChangeUnsubscribe;
}

// ---------------------------------------------------------------------------
// Plugin capability interfaces
// ---------------------------------------------------------------------------

/**
 * Plugin that exposes a scan service for workflow retry (reinvokeWorkflow).
 * Cast `connector` to this when the plugin is known to support scanning.
 */
export interface IScanCapablePlugin extends Plugin {
  readonly scanService: { startScan(): Promise<unknown> } | null;
}

// ---------------------------------------------------------------------------
// Email/metadata header envelope (Epic 46)
// ---------------------------------------------------------------------------

/**
 * Normalized header-only envelope consumed by the email-metadata tag workflow
 * (Epic 46). A connector plugin (Gmail today; Outlook 365 later) emits one of
 * these per synced message; calendar events are adapted into the same shape via
 * `calendarEventToEnvelope` so a single workflow serves both sources.
 *
 * Header-only contract — see Epic 46 NFR-EM1. Body, snippet, attachments, and
 * BCC MUST NOT be added to this type. The privacy boundary is enforced at the
 * type level: a future change that tried to add body data would be a visible,
 * review-failing diff everywhere downstream.
 */
export interface EmailHeaderEnvelope {
  /** Stable per-message id from the source (Gmail messageId, calendar externalId). */
  readonly messageId: string;
  /** ISO-8601 UTC instant the message/event occurred. */
  readonly internalDate: string;
  /** Subject / event title. Empty string when absent — never null/undefined. */
  readonly subject: string;
  /** Sender / organizer email, lowercased + trimmed. Empty string when absent. */
  readonly fromEmail: string;
  /** To recipients / attendees, lowercased + trimmed. Empty array, never null. */
  readonly toEmails: string[];
  /** CC recipients, lowercased + trimmed. Empty array, never null. */
  readonly ccEmails: string[];
  /** Which connector produced this envelope. */
  readonly sourcePlugin: 'gmail' | 'outlook' | 'calendar';
}

/** Options narrowing which envelopes a connector streams. */
export interface EmitHeadersOptions {
  /** Only emit envelopes with `internalDate` >= this ISO-8601 instant. */
  readonly sinceInternalDate?: string;
  /** Stop after this many envelopes. Unbounded when omitted. */
  readonly limit?: number;
}

/**
 * Optional capability: a plugin that can stream header envelopes. Non-mail
 * plugins (LinkedIn, Apple Contacts) do not implement this.
 *
 * The `isEmailHeaderEmitter` type guard lives in `./emailHeaderEmitter` because
 * `types.ts` is enforced as a pure-type file (no runtime declarations).
 */
export interface IEmailHeaderEmittingPlugin extends Plugin {
  emitHeaders(options?: EmitHeadersOptions): AsyncIterable<EmailHeaderEnvelope>;
}

// ---------------------------------------------------------------------------
// Data connector contract (re-exported for the plugin boundary)
// ---------------------------------------------------------------------------

/**
 * The `ConnectorRegistry` contract, re-exported type-only so a plugin can
 * implement `IDataConnector` without importing `src/services/**` at all
 * (Story 54.1 strict boundary — the Outlook plugin reaches these only here).
 */
export type {
  AuthState,
  ConnectorConfig,
  ConnectorMetadata,
  ContactData,
  HealthCheckResult,
  IDataConnector,
  InteractionData,
  SyncOptions,
  SyncResult,
  ValidationResult,
} from '../../services/kg/integrations/connectors/types';

// ---------------------------------------------------------------------------
// Contact sync engine contract (re-exported for the plugin boundary)
// ---------------------------------------------------------------------------

/**
 * The shared sync engine's connector contract, re-exported type-only so a
 * plugin implements `SyncConnector` without importing `src/services/**`
 * (Story 54.2 — the Outlook plugin reaches these only here).
 */
export type {
  ConnectorEvent,
  RawRecord,
  SyncConnector,
  SyncRunSummary,
} from '../../services/kg/sync/SyncConnector.types';
