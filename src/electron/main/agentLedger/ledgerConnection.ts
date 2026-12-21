// SPDX-License-Identifier: EUPL-1.2
/**
 * One proxy connection to the ledger (Story 70.1). The connection is a small
 * state machine:
 *
 *   awaiting_hello → awaiting_proof → ready → closed
 *
 * Until `hello` succeeds, any other frame (a `call`, garbage, a frame that is
 * too large, silence past the freshness window) closes the connection and is
 * audited as a refused `hello`. Pre-auth frames are handled one at a time, in
 * order.
 *
 * Once ready (Story 70.4), a `call` goes to the ledger-wide
 * {@link AgentCallQueue}: the session's calls run one at a time, in order,
 * with a yield between them; a call over the queue's bound is answered at
 * once with `RATE_LIMITED` / queue full and never queued. Every other frame
 * (`status`, `catalog`, garbage) is answered inline, so its reply can
 * overtake an earlier call's (the proxy matches replies by id). When the
 * connection closes, the session's queued calls are dropped; a call already
 * executing completes.
 *
 * Story 70.6: once the session was told `disabled` (access off) or
 * `shutdown` (quit), its queued calls are answered `MCP_DISABLED` /
 * `LEDGER_NOT_RUNNING` when the server drops them, and every later `call` is
 * answered the same way inline, never queued. A call already executing still
 * writes its reply.
 */
import { randomUUID } from 'node:crypto';
import type { Socket } from 'node:net';
import { logger } from '../../../utils/logger';
import {
  agentErrorResult,
  queueFullResult,
} from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { MCP_DISABLED_MESSAGE } from '../../../mcp/consent';
import { CONSENT_REVOKED_MESSAGE } from '../../../mcp/hostGrantMessages';
import { withAgentMarker } from '../../../mcp/catalog/responseFilter/envelope';
import { attachFrameReader, writeFrame } from '../ipcSocket/frameReader';
import type { AgentCallQueue } from './agentCallQueue';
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

export const PROTOCOL_MISMATCH_MESSAGE =
  'PersonalFLOW speaks a different agent protocol version. Restart the assistant to reconnect.';
/** Story 70.6: a call on a session told `shutdown` (the app is quitting). */
export const LEDGER_QUITTING_MESSAGE =
  'PersonalFLOW is quitting, so its tools cannot answer. Open PersonalFLOW again (or call start-personalflow), then try again.';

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
  /** The ledger-wide call queue (Story 70.4), shared by every connection. */
  callQueue: AgentCallQueue;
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
      onFrame: (frame) => this.onFrame(frame),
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

  private onFrame(frame: string): void {
    if (this.state.stage === 'ready') {
      this.handleSessionFrame(this.state.session, parseLedgerRequest(frame));
      return;
    }
    this.enqueue(frame);
  }

  /** The pre-auth chain: `hello` frames are handled one at a time, in order. */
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
      // A frame that arrived with the proof, before the state turned ready.
      this.handleSessionFrame(this.state.session, request);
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
    const ending = this.deps.sessions.add(session);
    this.state = { stage: 'ready', session };
    this.deps.auditor.helloAccepted(session);
    writeFrame(
      this.socket,
      resultFrame(id, {
        session_id: session.session_id,
        protocol: LEDGER_PROTOCOL_VERSION,
      })
    );
    // Story 70.6: a hello that finished after access went off or quit began
    // is told so right after its result; its calls are already refused.
    if (ending) session.notify(ending);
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

  private handleSessionFrame(
    session: AgentSession,
    request: LedgerRequest | null
  ): void {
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
        void this.dispatch(session, request, id);
        return;
      case LEDGER_METHODS.CALL:
        this.admitCall(session, request, id);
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

  /**
   * Story 70.4: queue the call in the session's lane, or refuse it at once
   * when every queue slot is taken.
   */
  private admitCall(
    session: AgentSession,
    request: LedgerRequest,
    id: LedgerRequestId
  ): void {
    // A revoked or ending session is answered at once: never queued, never
    // told to retry (Story 70.6 for ending).
    const refusal = refusalFor(session);
    if (refusal) {
      writeFrame(this.socket, resultFrame(id, refusal));
      return;
    }
    const admitted = this.deps.callQueue.tryEnqueue(
      session.session_id,
      () => this.dispatch(session, request, id),
      // Dropped before it ran: an ending session answers why (Story 70.6);
      // a closed connection has no reader, so nothing is written.
      () => {
        const dropped = refusalFor(session);
        if (dropped) writeFrame(this.socket, resultFrame(id, dropped));
      }
    );
    if (!admitted) void this.refuseBusy(session, request, id);
  }

  /** Answers a call refused by the full queue; the handler audits it. */
  private async refuseBusy(
    session: AgentSession,
    request: LedgerRequest,
    id: LedgerRequestId
  ): Promise<void> {
    let result: unknown = queueFullResult();
    try {
      const handler = this.deps.callHandler();
      if (handler.refuseBusy) {
        result = await handler.refuseBusy(contextOf(session), request.params);
      }
    } catch (error) {
      logger.error('Agent ledger busy refusal threw', {
        error: error instanceof Error ? error.name : typeof error,
      });
    }
    writeFrame(this.socket, resultFrame(id, result));
  }

  private async dispatch(
    session: AgentSession,
    request: LedgerRequest,
    id: LedgerRequestId
  ): Promise<void> {
    // Nothing starts once the session was revoked or told it is ending.
    const refusal = refusalFor(session);
    if (refusal) {
      writeFrame(this.socket, resultFrame(id, refusal));
      return;
    }
    const context = contextOf(session);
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
      const { session_id } = this.state.session;
      this.deps.sessions.remove(session_id);
      this.deps.callQueue.dropSession(session_id);
    }
  }
}

function contextOf(session: AgentSession): AgentLedgerCallContext {
  return {
    session_id: session.session_id,
    host_id: session.host_id,
    profile: session.profile,
  };
}

/** Story 92.10: the shared revoke text, marked like its sibling refusals. */
function revokedResult(): unknown {
  return withAgentMarker(
    agentErrorResult('CONSENT_REVOKED', CONSENT_REVOKED_MESSAGE)
  );
}

/**
 * Why a call on `session` must not run (null when it may): a revoke wins,
 * then the access-off or quit notice the session received (Story 70.6).
 */
function refusalFor(session: AgentSession): unknown {
  if (session.revoked) return revokedResult();
  if (session.ending === 'disabled') {
    return withAgentMarker(
      agentErrorResult('MCP_DISABLED', MCP_DISABLED_MESSAGE)
    );
  }
  if (session.ending === 'shutdown') {
    return withAgentMarker(
      agentErrorResult('LEDGER_NOT_RUNNING', LEDGER_QUITTING_MESSAGE)
    );
  }
  return null;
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
