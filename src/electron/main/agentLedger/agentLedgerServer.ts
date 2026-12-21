// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent ledger listener (Story 70.1, AD-21): a private Unix domain socket
 * Electron main binds so a stdio proxy can reach the running app.
 *
 * Start order, each step refusing on failure:
 *   1. the `0700` directories exist with the right owner and mode;
 *   2. a socket file already at the path is unlinked only when `connect()`
 *      to it fails with `ECONNREFUSED`;
 *   3. a fresh per-launch key is generated and the `0600` descriptor written;
 *   4. the socket binds inside its `0700` directory and is set `0600`.
 *
 * There is no TCP listener and no fallback: when a check fails, `start()`
 * throws and nothing is served.
 *
 * Stop (Story 70.6): `stop('disabled')` drains (no new connection, every
 * session told `disabled`, queued calls refused, executing calls finish,
 * capped at 30 s) before closing; quit runs `beginShutdownSync()` first,
 * synchronously, then `stop('shutdown')` closes the sessions and awaits the
 * audit summary writes.
 */
import type { Socket } from 'node:net';
import { logger } from '../../../utils/logger';
import type { AuditLogSink } from '../../../mcp/auditSink';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { chmodSync } from 'node:fs';
import {
  PRIVATE_SOCKET_MODE,
  clearStaleSocket,
  ensurePrivateDirectory,
  unlinkSocketFile,
} from '../ipcSocket/socketEndpoint';
import { LocalSocketListener } from '../ipcSocket/socketServerBase';
import {
  AgentSessionRegistry,
  type LedgerEndingType,
  type LedgerNotifyType,
} from './agentSessionRegistry';
import { LEDGER_CALL_TIMEOUT_MS } from '../../../shared/agentLedger/wire';
import {
  generateLedgerKey,
  removeDescriptor,
  writeDescriptor,
} from './descriptorFile';
import {
  removeFallbackDirectory,
  type LedgerEndpointPaths,
} from './endpointPath';
import { NonceLedger } from './helloHandshake';
import { AgentCallQueue } from './agentCallQueue';
import { LedgerAuditor } from './ledgerAudit';
import type { AgentLedgerCallHandler } from './ledgerCallHandler';
import { LedgerConnection } from './ledgerConnection';

/** How long `stop()` lets sessions read their `notify` before cutting them. */
const STOP_DRAIN_MS = 250;

export interface AgentLedgerServerOptions {
  endpoint: LedgerEndpointPaths;
  /** Read at write time: `services.auditLogService` may still be null. */
  audit: () => AuditLogSink | null;
  /** Read per call, so 70.2 can inject the dispatcher after start. */
  callHandler: () => AgentLedgerCallHandler;
  now?: () => number;
  /** Override of the hello freshness window (tests). */
  helloTimeoutMs?: number;
  /** Uid the private directories must belong to (tests); defaults to ours. */
  expectedUid?: number | null;
  /**
   * Cap on the access-off drain of executing calls (Story 70.6, D3);
   * defaults to the proxy's call timeout, `LEDGER_CALL_TIMEOUT_MS`.
   */
  drainTimeoutMs?: number;
}

export class AgentLedgerServer {
  private listener: LocalSocketListener | null = null;
  private descriptorWritten = false;
  private readonly sessions = new AgentSessionRegistry();
  /** Story 70.4: the one call queue every connection of this server shares. */
  private readonly callQueue = new AgentCallQueue();
  private readonly nonces: NonceLedger;
  private readonly auditor: LedgerAuditor;
  private readonly now: () => number;
  private key: Buffer | null = null;
  private aborted = false;
  /** Set by {@link beginShutdownSync}. */
  private shuttingDown = false;
  /** Ends a running access-off drain early (quit). */
  private cutDrain: (() => void) | null = null;
  private readonly drainTimeoutMs: number;

  constructor(private readonly options: AgentLedgerServerOptions) {
    this.now = options.now ?? Date.now;
    this.drainTimeoutMs = options.drainTimeoutMs ?? LEDGER_CALL_TIMEOUT_MS;
    this.nonces = new NonceLedger(this.now);
    this.auditor = new LedgerAuditor(options.audit, this.now);
  }

  get socketPath(): string {
    return this.options.endpoint.socketPath;
  }

  get descriptorPath(): string {
    return this.options.endpoint.descriptorPath;
  }

  get isListening(): boolean {
    return this.listener?.isListening ?? false;
  }

  get sessionCount(): number {
    return this.sessions.size;
  }

  /** Agent calls queued or executing, across every session (Story 70.4). */
  get pendingCallCount(): number {
    return this.callQueue.pending;
  }

  /** The bound address: a filesystem path, never a port. */
  address(): string | null {
    return this.listener?.address() ?? null;
  }

  /** Binds. Throws (`EndpointRefusedError` or bind error) when it must not serve. */
  async start(): Promise<void> {
    if (this.isListening) return;
    this.aborted = false;
    const { endpoint, expectedUid } = this.options;

    ensurePrivateDirectory(endpoint.ledgerDirectory, { expectedUid });
    if (endpoint.socketDirectory !== endpoint.ledgerDirectory) {
      ensurePrivateDirectory(endpoint.socketDirectory, { expectedUid });
    }
    if ((await clearStaleSocket(endpoint.socketPath)) === 'cleared') {
      logger.warn('Removed stale agent ledger socket', {
        socketPath: endpoint.socketPath,
      });
    }
    if (this.aborted) {
      removeFallbackDirectory(endpoint);
      this.throwIfAborted();
    }

    const key = generateLedgerKey();
    writeDescriptor(endpoint.descriptorPath, {
      endpoint: endpoint.socketPath,
      key,
    });
    this.descriptorWritten = true;
    this.key = key;

    await this.bind(endpoint.socketPath);
    logger.info('Agent ledger listening', {
      socketPath: endpoint.socketPath,
      tmpdirFallback: endpoint.usesTmpdirFallback,
    });
  }

  private async bind(socketPath: string): Promise<void> {
    let bindError: Error | null = null;
    const listener = new LocalSocketListener({
      socketPath,
      onConnection: (socket) => this.accept(socket),
      onError: (error) => {
        bindError = error;
        logger.error('Agent ledger socket error', { error: error.message });
      },
    });
    // Visible before the bind resolves, so `beginShutdownSync` can unlink it.
    this.listener = listener;
    const listening = await listener.listen();
    try {
      if (!listening) {
        throw bindError ?? new Error('Agent ledger socket could not bind');
      }
      this.throwIfAborted();
      // The socket sits in a verified `0700` directory, so the default mode
      // between bind and this chmod is unreachable for other users. The
      // process-wide umask is never changed.
      chmodSync(socketPath, PRIVATE_SOCKET_MODE);
    } catch (error) {
      this.listener = null;
      await listener.close();
      removeFallbackDirectory(this.options.endpoint);
      this.discardDescriptor();
      throw error;
    }
  }

  private throwIfAborted(): void {
    if (this.aborted) throw new Error('Agent ledger start aborted');
  }

  /**
   * Synchronous quit step (Story 70.6; Electron does not wait for an async
   * `before-quit`). Every session, a draining one included, is sent `notify
   * shutdown` and marked shutting down, and its queued calls are answered
   * `LEDGER_NOT_RUNNING`; no connection is accepted any more; the
   * descriptor is removed and the socket unlinked; an in-flight `start()`
   * gives up and an access-off drain stops waiting. An executing call is not
   * awaited (Q1). {@link stop} then closes the sessions.
   */
  beginShutdownSync(): void {
    this.aborted = true;
    this.shuttingDown = true;
    this.endSessions('shutdown');
    this.stopAccepting();
    if (this.listener) {
      unlinkSocketFile(this.options.endpoint.socketPath);
      removeFallbackDirectory(this.options.endpoint);
    }
    this.cutDrain?.();
  }

  /**
   * Stops serving. `disabled` (access turned off) drains first: no new
   * connection, descriptor removed, every session told `disabled`, queued
   * calls answered `MCP_DISABLED`, then executing calls finish and write
   * their replies, for at most {@link AgentLedgerServerOptions.drainTimeoutMs}.
   * `shutdown` runs {@link beginShutdownSync} unless it already ran. Both then
   * close the sessions, await the audit summary writes, unbind and unlink.
   */
  async stop(type: LedgerNotifyType = 'shutdown'): Promise<void> {
    if (type === 'disabled' && !this.shuttingDown) {
      this.stopAccepting();
      this.endSessions('disabled');
      await this.drainExecuting();
    } else if (!this.shuttingDown) {
      this.beginShutdownSync();
    }
    const listener = this.listener;
    this.listener = null;
    this.sessions.closeAll();
    await this.flushAudit();
    if (listener) {
      await drain(listener, STOP_DRAIN_MS);
      await listener.close();
      removeFallbackDirectory(this.options.endpoint);
    }
  }

  /** No new connection: the listener stops accepting and the descriptor goes. */
  private stopAccepting(): void {
    this.key = null;
    this.listener?.stopAccepting();
    this.discardDescriptor();
  }

  /**
   * Tells every session `type` and answers its queued calls (Story 70.6).
   * The notify is written before the refusals.
   */
  private endSessions(type: LedgerEndingType): void {
    for (const session of this.sessions.markEnding(type)) {
      this.callQueue.dropSession(session.session_id);
    }
  }

  /**
   * Waits for every executing call to finish, capped at `drainTimeoutMs`;
   * a quit ({@link beginShutdownSync}) stops the wait at once.
   */
  private async drainExecuting(): Promise<void> {
    const idle = Promise.all(
      this.sessions
        .all()
        .map((session) => this.callQueue.whenIdle(session.session_id))
    );
    let timer: NodeJS.Timeout | undefined;
    const capped = new Promise<void>((resolve) => {
      this.cutDrain = resolve;
      timer = setTimeout(resolve, this.drainTimeoutMs);
      timer.unref?.();
    });
    await Promise.race([idle, capped]);
    clearTimeout(timer);
    this.cutDrain = null;
  }

  /** Writes pending coalesced audit summaries and awaits the call handler's. */
  private async flushAudit(): Promise<void> {
    await this.auditor.flush();
    try {
      await this.options.callHandler().flush?.();
    } catch (error) {
      logger.warn('Agent ledger: call handler flush failed', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
  }

  /** Sends `notify revoked` to `host_id`'s sessions; see the registry. */
  revokeHost(host_id: AssistantHostId): number {
    return this.sessions.revokeHost(host_id);
  }

  /** Clears `revoked` on `host_id`'s sessions (Story 71.4); see the registry. */
  restoreHost(host_id: AssistantHostId): number {
    return this.sessions.restoreHost(host_id);
  }

  private accept(socket: Socket): void {
    const key = this.key;
    if (!key) {
      socket.destroy();
      return;
    }
    LedgerConnection.attach(socket, {
      key,
      nonces: this.nonces,
      sessions: this.sessions,
      auditor: this.auditor,
      callHandler: this.options.callHandler,
      callQueue: this.callQueue,
      now: this.now,
      helloTimeoutMs: this.options.helloTimeoutMs,
    });
  }

  private discardDescriptor(): void {
    if (!this.descriptorWritten) return;
    this.descriptorWritten = false;
    removeDescriptor(this.options.endpoint.descriptorPath);
  }
}

/** Waits until every connection has closed, or `timeoutMs` (polls every 10ms). */
function drain(
  listener: LocalSocketListener,
  timeoutMs: number
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const poll = (): void => {
      if (listener.connectionCount === 0 || Date.now() >= deadline) {
        resolve();
        return;
      }
      setTimeout(poll, 10);
    };
    poll();
  });
}
