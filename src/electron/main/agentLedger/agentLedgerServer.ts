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
  type LedgerNotifyType,
} from './agentSessionRegistry';
import {
  generateLedgerKey,
  removeDescriptor,
  writeDescriptor,
} from './descriptorFile';
import type { LedgerEndpointPaths } from './endpointPath';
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

  constructor(private readonly options: AgentLedgerServerOptions) {
    this.now = options.now ?? Date.now;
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
    this.throwIfAborted();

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
    // Visible before the bind resolves, so `discardFilesSync` can unlink it.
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
      this.discardDescriptor();
      throw error;
    }
  }

  private throwIfAborted(): void {
    if (this.aborted) throw new Error('Agent ledger start aborted');
  }

  /**
   * Synchronous cleanup for quit (Electron does not wait for an async
   * `before-quit`): removes the descriptor and unlinks the socket this server
   * bound, and makes an in-flight `start()` give up.
   */
  discardFilesSync(): void {
    this.aborted = true;
    this.discardDescriptor();
    if (this.listener) unlinkSocketFile(this.options.endpoint.socketPath);
  }

  /**
   * Notifies every session (`shutdown` on quit, `disabled` when access is
   * turned off), closes them, unbinds, and removes the socket and descriptor.
   */
  async stop(type: LedgerNotifyType = 'shutdown'): Promise<void> {
    const listener = this.listener;
    this.listener = null;
    this.sessions.closeAll(type);
    this.auditor.flush();
    try {
      this.options.callHandler().flush?.();
    } catch (error) {
      logger.warn('Agent ledger: call handler flush failed', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
    this.discardDescriptor();
    this.key = null;
    if (listener) {
      await drain(listener, STOP_DRAIN_MS);
      await listener.close();
    }
  }

  /** Sends `notify revoked` to `host_id`'s sessions; see the registry. */
  revokeHost(host_id: AssistantHostId): number {
    return this.sessions.revokeHost(host_id);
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
