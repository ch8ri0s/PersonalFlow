// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's client for the agent ledger (Story 70.5): the proxy half of
 * the mutual HMAC `hello` (Story 70.1) and one ledger `call` per host
 * `tools/call`.
 *
 * - The connection opens on the first call, never at connect. A dropped
 *   connection is re-opened on the next call, re-reading the descriptor.
 * - The ledger proves the key first: its `ledger_proof` is checked with
 *   `timingSafeEqual` before `proxy_proof` is sent. A mismatch closes the
 *   connection without answering.
 * - Ledger frames are untrusted: a frame over 1 MiB, one that is not a JSON
 *   object, or a reply without a usable `result` / `error` closes the
 *   connection, and the call returns `LEDGER_NOT_RUNNING`. A reply to an
 *   unknown id is dropped.
 * - A call with no reply within {@link LEDGER_CALL_TIMEOUT_MS} returns
 *   `TIMEOUT` and closes the connection (a stuck handler would block every
 *   later frame); the next call re-opens it. Nothing is ever retried, so a
 *   write is never retried either.
 * - Calls on one connection are answered in order: the ledger runs one
 *   session's calls one at a time, in order (Story 70.4). Replies are still
 *   matched by id, because a `catalog` or `status` reply can overtake a
 *   queued call's.
 * - Story 70.6: a `notify disabled` or `notify shutdown` retires the
 *   session. No new request goes on it; replies still pending on it resolve
 *   until its socket closes; the next call opens a fresh session, re-reading
 *   the descriptor. The proxy never exits on a ledger event.
 * - "Disabled" (Q4): the live marker is the source. The flag a `notify
 *   disabled` sets is cleared by `notify shutdown` and by any open attempt
 *   that finds neither a descriptor nor a live marker, so an app that quit
 *   while access was off reads `LEDGER_NOT_RUNNING`.
 */
import { connect as netConnect, type Socket } from 'node:net';
import { attachFrameReader } from '../../electron/main/ipcSocket/frameReader';
import {
  LEDGER_PROTOCOL_VERSION,
  computeLedgerProof,
  computeProxyProof,
  generateNonce,
  isWireNonce,
  proofsMatch,
} from '../../shared/agentLedger/proof';
import {
  LEDGER_CALL_TIMEOUT_MS,
  LEDGER_MAX_FRAME_BYTES,
  LEDGER_METHODS,
  LEDGER_RPC_ERRORS,
} from '../../shared/agentLedger/wire';
import type { AssistantHostId } from '../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../catalog/types';
import {
  isLedgerDisabled,
  readLedgerDescriptor,
  type LedgerFileDeps,
} from './descriptorReader';

/** How long one call (connection and `hello` included) may take. */
export { LEDGER_CALL_TIMEOUT_MS };

/** The typed refusals the client itself produces. */
export type LedgerRefusalCode =
  'LEDGER_NOT_RUNNING' | 'MCP_DISABLED' | 'PROTOCOL_MISMATCH' | 'TIMEOUT';

export type LedgerCallOutcome =
  | { kind: 'result'; result: Record<string, unknown> }
  | { kind: 'refused'; code: LedgerRefusalCode };

/** Why a call returned `LEDGER_NOT_RUNNING` instead of a ledger reply. */
export class LedgerUnavailableError extends Error {
  constructor(readonly code: Exclude<LedgerRefusalCode, 'MCP_DISABLED'>) {
    super(code);
    this.name = 'LedgerUnavailableError';
  }
}

export interface LedgerClientOptions {
  descriptorPath: string | null;
  host: AssistantHostId;
  profile: AgentProfile;
  timeoutMs?: number;
  /** File seams (platform, uid, `process.kill`) for the descriptor reader. */
  files?: LedgerFileDeps;
  /** Opens the socket; defaults to `net.connect`. */
  connect?: (endpoint: string) => Socket;
  /** Fixed English diagnostics to stderr. */
  log?: (line: string) => void;
}

interface ReplyFrame {
  result?: unknown;
  error?: { code?: unknown; data?: { code?: unknown } };
}

interface PendingRequest {
  resolve: (frame: ReplyFrame) => void;
  reject: (error: LedgerUnavailableError) => void;
  timer: NodeJS.Timeout;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** One socket to the ledger; owns frame reading and the pending replies. */
class LedgerSession {
  private readonly pending = new Map<number, PendingRequest>();
  private nextId = 1;
  private closed = false;
  private retired = false;

  constructor(
    private readonly socket: Socket,
    private readonly onNotify: (type: unknown) => void,
    private readonly onClosed: (session: LedgerSession) => void
  ) {
    attachFrameReader(socket, {
      maxFrameBytes: LEDGER_MAX_FRAME_BYTES,
      onFrame: (frame) => this.onFrame(frame),
      onOverflow: () => this.close(),
    });
    socket.on('error', () => this.close());
    socket.on('close', () => this.close());
  }

  get isClosed(): boolean {
    return this.closed;
  }

  /** True once the ledger said `disabled` or `shutdown` (Story 70.6). */
  get isRetired(): boolean {
    return this.retired;
  }

  /**
   * Takes no new request; replies already pending still resolve until the
   * ledger closes the socket (Story 70.6).
   */
  retire(): void {
    this.retired = true;
  }

  /** Resolves once connected; rejects `LEDGER_NOT_RUNNING` or `TIMEOUT`. */
  connected(deadline: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.close();
          reject(new LedgerUnavailableError('TIMEOUT'));
        },
        Math.max(0, deadline - Date.now())
      );
      timer.unref?.();
      this.socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      this.socket.once('close', () => {
        clearTimeout(timer);
        reject(new LedgerUnavailableError('LEDGER_NOT_RUNNING'));
      });
    });
  }

  /** Sends one request; resolves with its reply frame. */
  request(
    method: string,
    params: unknown,
    deadline: number
  ): Promise<ReplyFrame> {
    if (this.closed) {
      return Promise.reject(new LedgerUnavailableError('LEDGER_NOT_RUNNING'));
    }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          reject(new LedgerUnavailableError('TIMEOUT'));
          // The ledger serves one frame at a time, so a stuck handler would
          // time out every later call on this connection: drop it. The next
          // call re-opens, re-reading the descriptor; the late reply is lost.
          this.close();
        },
        Math.max(0, deadline - Date.now())
      );
      timer.unref?.();
      this.pending.set(id, { resolve, reject, timer });
      this.socket.write(
        `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`
      );
    });
  }

  private onFrame(frame: string): void {
    if (this.closed) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(frame);
    } catch {
      this.close();
      return;
    }
    if (!isObject(parsed)) {
      this.close();
      return;
    }
    if (parsed.method === LEDGER_METHODS.NOTIFY && parsed.id === undefined) {
      this.onNotify(isObject(parsed.params) ? parsed.params.type : undefined);
      return;
    }
    const id = parsed.id;
    const waiting = typeof id === 'number' ? this.pending.get(id) : undefined;
    if (!waiting) return; // unknown id: dropped
    const hasResult = isObject(parsed.result);
    const hasError = isObject(parsed.error);
    if (hasResult === hasError) {
      this.close();
      return;
    }
    this.pending.delete(id as number);
    clearTimeout(waiting.timer);
    waiting.resolve(parsed as ReplyFrame);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const waiting of this.pending.values()) {
      clearTimeout(waiting.timer);
      waiting.reject(new LedgerUnavailableError('LEDGER_NOT_RUNNING'));
    }
    this.pending.clear();
    this.socket.destroy();
    this.onClosed(this);
  }
}

export class LedgerClient {
  private session: LedgerSession | null = null;
  private opening: Promise<LedgerSession> | null = null;
  /**
   * Set by `notify disabled`; cleared by `notify shutdown`, by the next
   * successful `hello`, and by an open attempt that finds neither a
   * descriptor nor a live marker (70.6, Q4).
   */
  private disabledNotified = false;
  private readonly timeoutMs: number;

  constructor(private readonly options: LedgerClientOptions) {
    this.timeoutMs = options.timeoutMs ?? LEDGER_CALL_TIMEOUT_MS;
  }

  /** Relays one `tools/call` as one ledger `call`. Never throws. */
  async call(params: {
    name: string;
    arguments?: unknown;
  }): Promise<LedgerCallOutcome> {
    const deadline = Date.now() + this.timeoutMs;
    try {
      const session = await this.ensureSession(deadline);
      const reply = await session.request(
        LEDGER_METHODS.CALL,
        params,
        deadline
      );
      if (isObject(reply.result))
        return { kind: 'result', result: reply.result };
      // A JSON-RPC error on `call` (the ledger's handler threw).
      return { kind: 'refused', code: 'LEDGER_NOT_RUNNING' };
    } catch (error) {
      return { kind: 'refused', code: this.refusalFor(error) };
    }
  }

  /** True when a ledger answers `hello` (protocol mismatch included). */
  async isRunning(): Promise<boolean> {
    try {
      await this.ensureSession(Date.now() + this.timeoutMs);
      return true;
    } catch (error) {
      return (
        error instanceof LedgerUnavailableError &&
        error.code === 'PROTOCOL_MISMATCH'
      );
    }
  }

  /** Closes the connection, if any. */
  close(): void {
    this.session?.close();
    this.session = null;
  }

  private refusalFor(error: unknown): LedgerRefusalCode {
    const code =
      error instanceof LedgerUnavailableError
        ? error.code
        : 'LEDGER_NOT_RUNNING';
    if (code !== 'LEDGER_NOT_RUNNING') return code;
    // D2: no live ledger answered.
    return this.isDisabled() ? 'MCP_DISABLED' : code;
  }

  /**
   * D2: a live marker, or a `notify disabled` on this process's last
   * session, means the app runs with agent access off.
   */
  isDisabled(): boolean {
    return (
      this.disabledNotified ||
      isLedgerDisabled(this.options.descriptorPath, this.options.files)
    );
  }

  private ensureSession(deadline: number): Promise<LedgerSession> {
    if (this.session && !this.session.isClosed && !this.session.isRetired) {
      return Promise.resolve(this.session);
    }
    if (!this.opening) {
      this.opening = this.openSession(deadline).finally(() => {
        this.opening = null;
      });
    }
    return this.opening;
  }

  private async openSession(deadline: number): Promise<LedgerSession> {
    const outcome = readLedgerDescriptor(
      this.options.descriptorPath,
      this.options.files
    );
    if (!outcome.ok) {
      this.log(`PersonalFLOW proxy: no agent ledger (${outcome.reason}).`);
      // Q4: no descriptor and no live marker: the app is not running at all.
      if (!isLedgerDisabled(this.options.descriptorPath, this.options.files)) {
        this.disabledNotified = false;
      }
      throw new LedgerUnavailableError('LEDGER_NOT_RUNNING');
    }
    const { endpoint, key } = outcome.descriptor;
    let socket: Socket;
    try {
      socket = (this.options.connect ?? netConnect)(endpoint);
    } catch {
      throw new LedgerUnavailableError('LEDGER_NOT_RUNNING');
    }
    socket.unref?.();
    const session = new LedgerSession(
      socket,
      (type) => this.onNotify(session, type),
      (closed) => {
        if (this.session === closed) this.session = null;
      }
    );
    try {
      await session.connected(deadline);
      await this.hello(session, key, deadline);
    } catch (error) {
      session.close();
      throw error;
    }
    this.session = session;
    this.disabledNotified = false;
    return session;
  }

  /** The proxy half of the mutual `hello`. */
  private async hello(
    session: LedgerSession,
    key: Buffer,
    deadline: number
  ): Promise<void> {
    const clientNonce = generateNonce();
    const challenge = await session.request(
      LEDGER_METHODS.HELLO,
      {
        protocol: LEDGER_PROTOCOL_VERSION,
        host: this.options.host,
        profile: this.options.profile,
        client_nonce: clientNonce,
      },
      deadline
    );
    if (!isObject(challenge.result)) throw helloRefusal(challenge);
    const { server_nonce, ledger_proof } = challenge.result;
    if (
      typeof server_nonce !== 'string' ||
      !isWireNonce(server_nonce) ||
      typeof ledger_proof !== 'string' ||
      !proofsMatch(
        computeLedgerProof(key, clientNonce, server_nonce),
        ledger_proof
      )
    ) {
      // The peer does not hold the key: never answer it.
      this.log('PersonalFLOW proxy: the agent ledger failed to prove itself.');
      throw new LedgerUnavailableError('LEDGER_NOT_RUNNING');
    }
    const done = await session.request(
      LEDGER_METHODS.HELLO,
      {
        server_nonce,
        proxy_proof: computeProxyProof(key, server_nonce, clientNonce),
      },
      deadline
    );
    if (!isObject(done.result) || typeof done.result.session_id !== 'string') {
      throw helloRefusal(done);
    }
  }

  private onNotify(session: LedgerSession, type: unknown): void {
    if (type !== 'disabled' && type !== 'shutdown') return;
    this.disabledNotified = type === 'disabled';
    session.retire();
    if (this.session === session) this.session = null;
  }

  private log(line: string): void {
    this.options.log?.(line);
  }
}

/** `PROTOCOL_MISMATCH` when the ledger says so; otherwise not running. */
function helloRefusal(frame: ReplyFrame): LedgerUnavailableError {
  const error = frame.error;
  if (
    isObject(error) &&
    error.code === LEDGER_RPC_ERRORS.HELLO_REFUSED &&
    isObject(error.data) &&
    error.data.code === 'PROTOCOL_MISMATCH'
  ) {
    return new LedgerUnavailableError('PROTOCOL_MISMATCH');
  }
  return new LedgerUnavailableError('LEDGER_NOT_RUNNING');
}
