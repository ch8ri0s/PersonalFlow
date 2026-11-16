// SPDX-License-Identifier: EUPL-1.2
/**
 * One proxy connection to the ledger (Story 70.1). The connection is a small
 * state machine:
 *
 *   awaiting_hello → awaiting_proof → ready → closed
 *
 * Until `hello` succeeds, any other frame (a `call`, garbage, a frame that is
 * too large, silence past the freshness window) closes the connection and is
 * audited as a refused `hello`. Frames are handled one at a time, in order.
 */
import { randomUUID } from 'node:crypto';
import type { Socket } from 'node:net';
import { logger } from '../../../utils/logger';
import { agentErrorResult } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { attachFrameReader, writeFrame } from '../ipcSocket/frameReader';
import type {
  AgentSession,
  AgentSessionRegistry,
} from './agentSessionRegistry';
import {
  HELLO_FRESHNESS_MS,
  LEDGER_PROTOCOL_VERSION,
  computeLedgerProof,
  generateNonce,
  validateHelloStart,
  verifyHelloProof,
  type HelloRefusalReason,
  type HelloStart,
  type IssuedChallenge,
  type NonceLedger,
} from './helloHandshake';
import type { LedgerAuditor } from './ledgerAudit';
import type {
  AgentLedgerCallContext,
  AgentLedgerCallHandler,
} from './ledgerCallHandler';
import {
  LEDGER_METHODS,
  LEDGER_RPC_ERRORS,
  errorFrame,
  normalizeRequestId,
  notifyFrame,
  parseLedgerRequest,
  resultFrame,
  type LedgerRequest,
  type LedgerRequestId,
} from './ledgerWire';

/** Grace period for a refused peer to read its error before the socket dies. */
const CLOSE_GRACE_MS = 1000;

export const CONSENT_REVOKED_MESSAGE =
  'Access for this assistant was turned off in PersonalFLOW.';
export const PROTOCOL_MISMATCH_MESSAGE =
  'PersonalFLOW speaks a different agent protocol version. Restart the assistant to reconnect.';

/** Reasons a peer may learn; proof and nonce failures stay generic. */
const DISCLOSED_REASONS: ReadonlySet<HelloRefusalReason> = new Set([
  'not_hello',
  'invalid_frame',
  'invalid_host',
  'invalid_profile',
  'frame_too_large',
]);

export interface LedgerConnectionDeps {
  key: Buffer;
  nonces: NonceLedger;
  sessions: AgentSessionRegistry;
  auditor: LedgerAuditor;
  callHandler: () => AgentLedgerCallHandler;
  now: () => number;
  helloTimeoutMs?: number;
}

type ConnectionState =
  | { stage: 'awaiting_hello' }
  | { stage: 'awaiting_proof'; hello: HelloStart; challenge: IssuedChallenge }
  | { stage: 'ready'; session: AgentSession }
  | { stage: 'closed' };

export class LedgerConnection {
  private state: ConnectionState = { stage: 'awaiting_hello' };
  private queue: Promise<void> = Promise.resolve();
  private readonly helloTimer: NodeJS.Timeout;

  /**
   * Take over `socket`: frame reading, the `hello` timer and the session
   * lifecycle. The connection owns itself through the socket's listeners.
   */
  static attach(socket: Socket, deps: LedgerConnectionDeps): LedgerConnection {
    return new LedgerConnection(socket, deps);
  }

  private constructor(
    private readonly socket: Socket,
    private readonly deps: LedgerConnectionDeps
  ) {
    attachFrameReader(socket, {
      onFrame: (frame) => this.enqueue(frame),
      onOverflow: () => this.onOverflow(),
    });
    socket.on('error', (error) => {
      logger.debug('Agent ledger connection error', { error: error.message });
    });
    socket.on('close', () => this.onClosed());
    this.helloTimer = setTimeout(
      () => this.refuse(this.pendingHost(), 'hello_timeout', null),
      this.freshnessMs()
    );
    this.helloTimer.unref?.();
  }

  /** One window for the connection timer and the challenge expiry. */
  private freshnessMs(): number {
    return this.deps.helloTimeoutMs ?? HELLO_FRESHNESS_MS;
  }

  private enqueue(frame: string): void {
    this.queue = this.queue
      .then(() => this.handleFrame(frame))
      .catch((error: unknown) => {
        logger.error('Agent ledger frame handling threw', {
          error: error instanceof Error ? error.message : String(error),
        });
      });
  }

  private async handleFrame(frame: string): Promise<void> {
    if (this.state.stage === 'closed') return;
    const request = parseLedgerRequest(frame);
    if (this.state.stage === 'ready') {
      await this.handleSessionFrame(this.state.session, request);
      return;
    }
    if (!request) {
      this.refuse(this.pendingHost(), 'invalid_frame', null);
      return;
    }
    const id = normalizeRequestId(request.id);
    if (request.method !== LEDGER_METHODS.HELLO) {
      this.refuse(this.pendingHost(), 'not_hello', id);
      return;
    }
    if (this.state.stage === 'awaiting_hello') this.onHelloStart(request, id);
    else this.onHelloProof(this.state, request, id);
  }

  private pendingHost(): AssistantHostId | null {
    return this.state.stage === 'awaiting_proof'
      ? this.state.hello.host_id
      : null;
  }

  private onHelloStart(request: LedgerRequest, id: LedgerRequestId): void {
    const outcome = validateHelloStart(request.params, this.deps.nonces);
    if (!outcome.ok) {
      this.refuse(outcome.host_id, outcome.reason, id);
      return;
    }
    const challenge: IssuedChallenge = {
      server_nonce: generateNonce(),
      issued_at: this.deps.now(),
    };
    this.state = { stage: 'awaiting_proof', hello: outcome.hello, challenge };
    writeFrame(
      this.socket,
      resultFrame(id, {
        server_nonce: challenge.server_nonce,
        ledger_proof: computeLedgerProof(
          this.deps.key,
          outcome.hello.client_nonce,
          challenge.server_nonce
        ),
      })
    );
  }

  private onHelloProof(
    state: Extract<ConnectionState, { stage: 'awaiting_proof' }>,
    request: LedgerRequest,
    id: LedgerRequestId
  ): void {
    const outcome = verifyHelloProof({
      params: request.params,
      key: this.deps.key,
      hello: state.hello,
      challenge: state.challenge,
      nonces: this.deps.nonces,
      now: this.deps.now(),
      freshness_ms: this.freshnessMs(),
    });
    if (!outcome.ok) {
      this.refuse(state.hello.host_id, outcome.reason, id);
      return;
    }
    clearTimeout(this.helloTimer);
    // Minted here; any session id the peer put on the wire is ignored.
    const session = this.createSession(state.hello);
    this.deps.sessions.add(session);
    this.state = { stage: 'ready', session };
    this.deps.auditor.helloAccepted(session);
    writeFrame(
      this.socket,
      resultFrame(id, {
        session_id: session.session_id,
        protocol: LEDGER_PROTOCOL_VERSION,
      })
    );
  }

  private createSession(hello: HelloStart): AgentSession {
    const socket = this.socket;
    return {
      session_id: randomUUID(),
      host_id: hello.host_id,
      profile: hello.profile,
      protocol: hello.protocol,
      created_at: new Date(this.deps.now()).toISOString(),
      revoked: false,
      notify: (type) => writeFrame(socket, notifyFrame(type)),
      close: () => this.close(),
    };
  }

  private async handleSessionFrame(
    session: AgentSession,
    request: LedgerRequest | null
  ): Promise<void> {
    if (!request) {
      this.send(null, LEDGER_RPC_ERRORS.PARSE_ERROR, 'Parse error');
      return;
    }
    const id = normalizeRequestId(request.id);
    switch (request.method) {
      case LEDGER_METHODS.STATUS:
        writeFrame(this.socket, resultFrame(id, statusOf(session)));
        return;
      case LEDGER_METHODS.CATALOG:
      case LEDGER_METHODS.CALL:
        await this.dispatch(session, request, id);
        return;
      case LEDGER_METHODS.HELLO:
        this.send(
          id,
          LEDGER_RPC_ERRORS.INVALID_REQUEST,
          'Already authenticated'
        );
        return;
      default:
        this.send(id, LEDGER_RPC_ERRORS.METHOD_NOT_FOUND, 'Method not found');
    }
  }

  private async dispatch(
    session: AgentSession,
    request: LedgerRequest,
    id: LedgerRequestId
  ): Promise<void> {
    if (session.revoked) {
      writeFrame(this.socket, resultFrame(id, revokedResult()));
      return;
    }
    const context: AgentLedgerCallContext = {
      session_id: session.session_id,
      host_id: session.host_id,
      profile: session.profile,
    };
    try {
      const handler = this.deps.callHandler();
      const result =
        request.method === LEDGER_METHODS.CATALOG
          ? await handler.catalog(context)
          : await handler.call(context, request.params);
      // A revoke that landed while the handler ran wins over its result.
      writeFrame(
        this.socket,
        resultFrame(id, session.revoked ? revokedResult() : result)
      );
    } catch (error) {
      logger.error('Agent ledger call handler threw', {
        error: error instanceof Error ? error.message : String(error),
      });
      this.send(id, LEDGER_RPC_ERRORS.INTERNAL_ERROR, 'Internal error');
    }
  }

  private onOverflow(): void {
    if (this.state.stage === 'ready') {
      this.send(null, LEDGER_RPC_ERRORS.INVALID_REQUEST, 'Frame too large');
      this.close();
      return;
    }
    this.refuse(this.pendingHost(), 'frame_too_large', null);
  }

  /** Answers a refused `hello`, audits it and closes the connection. */
  private refuse(
    host_id: AssistantHostId | null,
    reason: HelloRefusalReason,
    id: LedgerRequestId
  ): void {
    if (this.state.stage === 'closed' || this.state.stage === 'ready') return;
    this.deps.auditor.helloRefused(host_id, reason);
    if (reason === 'protocol_mismatch') {
      writeFrame(
        this.socket,
        errorFrame(id, {
          code: LEDGER_RPC_ERRORS.HELLO_REFUSED,
          message: PROTOCOL_MISMATCH_MESSAGE,
          data: { code: 'PROTOCOL_MISMATCH' },
        })
      );
    } else {
      writeFrame(
        this.socket,
        errorFrame(id, {
          code: LEDGER_RPC_ERRORS.HELLO_REFUSED,
          message: 'Hello refused',
          ...(DISCLOSED_REASONS.has(reason) ? { data: { reason } } : {}),
        })
      );
    }
    this.close();
  }

  private send(id: LedgerRequestId, code: number, message: string): void {
    writeFrame(this.socket, errorFrame(id, { code, message }));
  }

  /** Ends the connection: flush, then destroy after a short grace period. */
  close(): void {
    if (this.state.stage === 'closed') return;
    this.forget();
    this.state = { stage: 'closed' };
    this.socket.end();
    const timer = setTimeout(() => this.socket.destroy(), CLOSE_GRACE_MS);
    timer.unref?.();
  }

  private onClosed(): void {
    this.forget();
    this.state = { stage: 'closed' };
  }

  private forget(): void {
    clearTimeout(this.helloTimer);
    if (this.state.stage === 'ready') {
      this.deps.sessions.remove(this.state.session.session_id);
    }
  }
}

function revokedResult(): unknown {
  return agentErrorResult('CONSENT_REVOKED', CONSENT_REVOKED_MESSAGE);
}

function statusOf(session: AgentSession): Record<string, unknown> {
  return {
    ledger: 'running',
    mcp_enabled: true,
    protocol: LEDGER_PROTOCOL_VERSION,
    session_id: session.session_id,
    host_id: session.host_id,
    profile: session.profile,
    revoked: session.revoked,
  };
}
