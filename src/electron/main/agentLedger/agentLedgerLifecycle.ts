// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent ledger lifecycle (Story 70.1, AD-21) — what `src/main/index.ts` and
 * the settings handlers call, through `./index.ts`.
 *
 * The ledger binds only when all of these hold:
 *   - this process holds the single-instance lock;
 *   - services are ready (`startAgentLedger` is called from that hook);
 *   - `mcp_enabled` reads true (`readMcpEnabled`, which fails closed);
 *   - the platform is macOS or Linux. Windows refuses with a notice: no named
 *     pipe, and never a pipe with Node's default DACL (deferred story).
 *
 * Every refusal is fail closed and shows a non-blocking notice; nothing falls
 * back to a weaker endpoint. Main-process strings are English, as in the
 * existing `dialog` calls.
 *
 * Story 70.5 (D2): while `mcp_enabled` reads false (and this process holds
 * the lock), the "agent access is off" marker sits beside the descriptor so
 * a proxy can answer `MCP_DISABLED`. It is removed when the ledger binds,
 * on quit (synchronously, with the descriptor) and on any unbind other than
 * `disabled`; every reconcile rewrites or removes it, so a crash leftover is
 * corrected on the next launch.
 *
 * Story 70.6:
 *   - Turning access off writes the marker first (Q4: the marker is the one
 *     source for "disabled"), then drains the server (`stop('disabled')`).
 *   - {@link isAgentAccessOn} answers synchronously from the last reconcile,
 *     for the main window's `close` (fail closed: false until a reconcile
 *     read `true`).
 *   - Quit runs {@link discardAgentLedgerFilesSync} first: every session,
 *     a draining one included, is told `shutdown`; the files go.
 */
import { join } from 'node:path';
import { app, Notification } from 'electron';
import { logger } from '../../../utils/logger';
import { agentLedgerPathsFor, paths } from '../../../config/applicationPaths';
import { readMcpEnabled } from '../../../mcp/consent';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AuditLogSink } from '../../../mcp/auditSink';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import {
  EndpointRefusedError,
  unlinkSocketFile,
} from '../ipcSocket/socketEndpoint';
import { removeDescriptor } from './descriptorFile';
import { removeDisabledMarker, writeDisabledMarker } from './disabledMarker';
import { AgentLedgerServer } from './agentLedgerServer';
import {
  recordedFallbackDirectory,
  removeFallbackDirectory,
  LEDGER_SOCKET_FILE_NAME,
  resolveLedgerEndpoint,
} from './endpointPath';
import {
  notServedYetCallHandler,
  type AgentLedgerCallHandler,
} from './ledgerCallHandler';

/** Where the ledger stands after the last reconcile. */
export type AgentLedgerState =
  | 'listening'
  | 'disabled'
  | 'not_configured'
  | 'refused_platform'
  | 'refused_lock'
  | 'refused_endpoint'
  | 'refused_settings';

export interface AgentLedgerStatus {
  state: AgentLedgerState;
  socket_path: string | null;
  session_count: number;
}

export interface StartAgentLedgerOptions {
  /** `services.kgSettingsService`; null reads as "cannot tell" (fail closed). */
  getSettingsService: () => SettingsService | null;
  /** `services.auditLogService` (nullable). */
  getAuditLogService: () => AuditLogSink | null;
  /** Defaults to Electron's single-instance lock. */
  hasSingleInstanceLock?: () => boolean;
  /** Defaults to an Electron `Notification`. */
  showNotice?: (message: string) => void;
  /** Overrides for tests. */
  platform?: NodeJS.Platform;
  userDataPath?: string;
  tmpdir?: string;
  expectedUid?: number | null;
  helloTimeoutMs?: number;
}

export const WINDOWS_NOT_SUPPORTED_NOTICE =
  'AI agent access is not available on Windows yet. PersonalFLOW did not open an agent connection.';
export const ENDPOINT_REFUSED_NOTICE =
  'PersonalFLOW could not open a private connection for AI agents, so agent access stays off. Check that the PersonalFLOW data folder belongs to you and is not shared.';

let context: StartAgentLedgerOptions | null = null;
let server: AgentLedgerServer | null = null;
/** A server whose `start()` is still in flight. */
let binding: AgentLedgerServer | null = null;
/** A server still draining an access-off `stop('disabled')`. */
let stopping: AgentLedgerServer | null = null;
/** True only when the last reconcile read `mcp_enabled === true`. */
let accessOn = false;
/** Set by `discardAgentLedgerFilesSync`: no bind may complete after it. */
let shuttingDown = false;
let state: AgentLedgerState = 'not_configured';
let callHandler: AgentLedgerCallHandler = notServedYetCallHandler;
let pending: Promise<AgentLedgerStatus> = Promise.resolve(currentStatus());

/**
 * Called once services are ready. Records how to reach settings and audit,
 * then binds if `mcp_enabled` is on. Never throws.
 */
export function startAgentLedger(
  options: StartAgentLedgerOptions
): Promise<AgentLedgerStatus> {
  context = options;
  shuttingDown = false;
  return schedule(reconcile);
}

/**
 * Synchronous quit step, run first in `before-quit` (Electron does not wait
 * for an async handler). For an update it runs after `quitAndInstall` closed
 * the windows; only `beginAppQuit` runs before `quitAndInstall`. Every
 * session (also of a server still draining an access-off) is sent `notify
 * shutdown` and its queued calls are answered `LEDGER_NOT_RUNNING`; no new
 * connection is accepted; the descriptor, the socket and the marker are
 * removed, also for a bind still in flight; and no later bind can complete.
 * The executing call is not awaited (Q1). The async {@link stopAgentLedger}
 * then closes the sessions and awaits the audit summary writes.
 */
export function discardAgentLedgerFilesSync(): void {
  shuttingDown = true;
  server?.beginShutdownSync();
  stopping?.beginShutdownSync();
  binding?.beginShutdownSync();
  if (context) {
    removeLeftoverFiles(context);
    syncDisabledMarker(context, false);
  }
}

/** Unbinds (notifying sessions with `shutdown`) and forgets the context. */
export function stopAgentLedger(): Promise<AgentLedgerStatus> {
  return schedule(async () => {
    await unbind('shutdown');
    if (context) syncDisabledMarker(context, false);
    context = null;
    accessOn = false;
    state = 'not_configured';
  });
}

/**
 * True only when the last reconcile read `mcp_enabled === true` (Story 70.6,
 * D2). False before services are ready, after stop, and when the setting is
 * unreadable (fail closed): the window then closes as it always did.
 */
export function isAgentAccessOn(): boolean {
  return accessOn;
}

/**
 * The `mcp_enabled` setting was written. Re-reads it (fail closed) and binds
 * or unbinds without a restart. A no-op before services are ready.
 */
export function notifyMcpEnabledChanged(): Promise<AgentLedgerStatus> {
  return schedule(reconcile);
}

/**
 * Revokes a host's live sessions: each gets `notify {type: 'revoked'}` and
 * its next call returns `CONSENT_REVOKED`. Epic 71's grants call this.
 */
export function revokeHost(host_id: AssistantHostId): number {
  return server?.revokeHost(host_id) ?? 0;
}

/**
 * Story 71.4: a revoked host was enabled again. Its still-open sessions stop
 * refusing `CONSENT_REVOKED`; their next call follows the grant.
 */
export function restoreHost(host_id: AssistantHostId): number {
  return server?.restoreHost(host_id) ?? 0;
}

/** Installs the handler `catalog` / `call` go to (Story 70.2). */
export function setAgentLedgerCallHandler(
  handler: AgentLedgerCallHandler | null
): void {
  callHandler = handler ?? notServedYetCallHandler;
}

export function getAgentLedgerStatus(): AgentLedgerStatus {
  return currentStatus();
}

function currentStatus(): AgentLedgerStatus {
  return {
    state,
    socket_path: server?.isListening ? server.socketPath : null,
    session_count: server?.sessionCount ?? 0,
  };
}

function schedule(task: () => Promise<void>): Promise<AgentLedgerStatus> {
  pending = pending
    .then(task)
    .catch((error: unknown) => {
      logger.error('Agent ledger lifecycle step failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    })
    .then(currentStatus);
  return pending;
}

async function reconcile(): Promise<void> {
  const options = context;
  if (!options) return;

  const enabled = await readEnabled(options);
  accessOn = enabled === true;
  if (enabled !== true) {
    // 70.6 Q4: the marker is written before any session is told
    // `disabled`, so a proxy that re-opens reads `MCP_DISABLED`.
    // D2: only a setting that reads false is "access off"; unreadable is not.
    if (enabled === false) syncDisabledMarker(options, true);
    await unbind('disabled');
    // A crashed run may have left its descriptor (with a key) and socket.
    removeLeftoverFiles(options);
    if (enabled !== false) syncDisabledMarker(options, false);
    state = enabled === false ? 'disabled' : 'refused_settings';
    return;
  }
  syncDisabledMarker(options, false);
  if (server?.isListening || shuttingDown) return;

  if ((options.platform ?? process.platform) === 'win32') {
    state = 'refused_platform';
    notice(options, WINDOWS_NOT_SUPPORTED_NOTICE);
    return;
  }
  if (!holdsLock(options)) {
    state = 'refused_lock';
    logger.warn('Agent ledger not started: single-instance lock not held');
    return;
  }
  await bind(options);
}

/** `true` / `false`, or `null` when the setting cannot be read. */
async function readEnabled(
  options: StartAgentLedgerOptions
): Promise<boolean | null> {
  const settings = options.getSettingsService();
  if (!settings) return null;
  try {
    return await readMcpEnabled(settings);
  } catch (error) {
    logger.warn('Agent ledger: mcp_enabled unreadable, staying closed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

async function bind(options: StartAgentLedgerOptions): Promise<void> {
  const candidate = createServer(options);
  if (!candidate) return;
  binding = candidate;
  try {
    await candidate.start();
    server = candidate;
    state = 'listening';
  } catch (error) {
    await candidate.stop('shutdown');
    if (shuttingDown) return;
    state = 'refused_endpoint';
    logger.error('Agent ledger refused to listen', {
      reason: error instanceof EndpointRefusedError ? error.reason : 'bind',
      error: error instanceof Error ? error.message : String(error),
    });
    notice(options, ENDPOINT_REFUSED_NOTICE);
  } finally {
    binding = null;
  }
}

function createServer(
  options: StartAgentLedgerOptions
): AgentLedgerServer | null {
  try {
    const endpoint = resolveLedgerEndpoint({
      userDataPath: options.userDataPath ?? paths.userDataPath,
      platform: options.platform,
      tmpdir: options.tmpdir,
    });
    return new AgentLedgerServer({
      endpoint,
      audit: options.getAuditLogService,
      callHandler: () => callHandler,
      expectedUid: options.expectedUid,
      helloTimeoutMs: options.helloTimeoutMs,
    });
  } catch (error) {
    state = 'refused_endpoint';
    logger.error('Agent ledger endpoint unavailable', {
      error: error instanceof Error ? error.message : String(error),
    });
    notice(options, ENDPOINT_REFUSED_NOTICE);
    return null;
  }
}

async function unbind(type: 'disabled' | 'shutdown'): Promise<void> {
  const current = server;
  server = null;
  if (!current) return;
  // Visible to `discardAgentLedgerFilesSync` while an access-off drains.
  stopping = current;
  try {
    await current.stop(type);
  } finally {
    if (stopping === current) stopping = null;
  }
}

/**
 * Removes a leftover descriptor and ledger socket while nothing of ours is
 * bound. Only with the single-instance lock already held (never requested
 * here), so no live peer can own them; never on Windows.
 */
function removeLeftoverFiles(options: StartAgentLedgerOptions): void {
  if (server || binding || stopping) return;
  if ((options.platform ?? process.platform) === 'win32') return;
  try {
    const held = options.hasSingleInstanceLock
      ? options.hasSingleInstanceLock()
      : app.hasSingleInstanceLock();
    if (!held) return;
    const endpoint = resolveLedgerEndpoint({
      userDataPath: options.userDataPath ?? paths.userDataPath,
      platform: options.platform,
      tmpdir: options.tmpdir,
    });
    // A fallback directory has a random name, so the previous run's one is
    // found through the descriptor that recorded it, before that goes.
    const recorded = recordedFallbackDirectory(
      endpoint.descriptorPath,
      options.tmpdir
    );
    removeDescriptor(endpoint.descriptorPath);
    unlinkSocketFile(endpoint.socketPath);
    if (recorded) {
      unlinkSocketFile(join(recorded, LEDGER_SOCKET_FILE_NAME));
      removeFallbackDirectory({
        socketDirectory: recorded,
        usesTmpdirFallback: true,
      });
    }
  } catch (error) {
    logger.debug('Agent ledger leftover cleanup skipped', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Writes (`present`) or removes the disabled marker (Story 70.5, D2). Only
 * with the single-instance lock already held (never requested here), never
 * on Windows, and never written once quit cleanup began. Never throws: a
 * marker that cannot be written leaves proxies answering
 * `LEDGER_NOT_RUNNING`, which is also a refusal.
 */
function syncDisabledMarker(
  options: StartAgentLedgerOptions,
  present: boolean
): void {
  if ((options.platform ?? process.platform) === 'win32') return;
  try {
    const held = options.hasSingleInstanceLock
      ? options.hasSingleInstanceLock()
      : app.hasSingleInstanceLock();
    if (!held) return;
    const { disabledMarkerPath } = agentLedgerPathsFor(
      options.userDataPath ?? paths.userDataPath
    );
    if (present && !shuttingDown) {
      writeDisabledMarker(disabledMarkerPath, {
        expectedUid: options.expectedUid,
      });
    } else {
      removeDisabledMarker(disabledMarkerPath);
    }
  } catch (error) {
    logger.debug('Agent ledger disabled marker not updated', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function holdsLock(options: StartAgentLedgerOptions): boolean {
  try {
    if (options.hasSingleInstanceLock) return options.hasSingleInstanceLock();
    // Development skips the lock in InitializationManager; take it here so
    // a second instance can never bind next to this one.
    return app.hasSingleInstanceLock() || app.requestSingleInstanceLock();
  } catch {
    return false;
  }
}

function notice(options: StartAgentLedgerOptions, message: string): void {
  logger.warn('Agent ledger notice', { message });
  try {
    if (options.showNotice) {
      options.showNotice(message);
      return;
    }
    if (
      typeof Notification?.isSupported === 'function' &&
      Notification.isSupported()
    ) {
      new Notification({ title: 'PersonalFLOW', body: message }).show();
    }
  } catch (error) {
    logger.debug('Agent ledger notice could not be shown', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
