// SPDX-License-Identifier: EUPL-1.2
/**
 * Ledger sessions (Story 70.1, FR-3). One session is one authenticated proxy
 * connection; its id is minted by the ledger. Each session keeps its own
 * `notify` channel, so the ledger can tell a proxy about a revoke, a disable
 * or a shutdown without waiting for its next call.
 */
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../../../mcp/catalog/types';
import type { LedgerNotifyType } from '../../../shared/agentLedger/wire';

/** What a `notify` frame can announce (shared with the proxy). */
export type { LedgerNotifyType } from '../../../shared/agentLedger/wire';

/** Why a session stops serving calls (Story 70.6). */
export type LedgerEndingType = Extract<
  LedgerNotifyType,
  'disabled' | 'shutdown'
>;

export interface AgentSession {
  readonly session_id: string;
  readonly host_id: AssistantHostId;
  readonly profile: AgentProfile;
  readonly protocol: number;
  readonly created_at: string;
  /** Set by {@link AgentSessionRegistry.revokeHost}; calls then refuse. */
  revoked: boolean;
  /**
   * Set by {@link AgentSessionRegistry.markEnding} once the session was told
   * `disabled` or `shutdown`: no call is served on it after that.
   */
  ending?: LedgerEndingType | null;
  /** Sends a ledger-to-proxy `notify` on this session's connection. */
  notify(type: LedgerNotifyType): void;
  /** Ends the connection. */
  close(): void;
}

export class AgentSessionRegistry {
  private readonly sessions = new Map<string, AgentSession>();
  /** Set by {@link markEnding}: sessions added later end the same way. */
  private endingType: LedgerEndingType | null = null;

  get size(): number {
    return this.sessions.size;
  }

  /**
   * Adds a session. Once the registry is ending (Story 70.6), a session that
   * finished its `hello` late is marked with the same ending type; the
   * returned type tells the connection to send it the matching notify.
   */
  add(session: AgentSession): LedgerEndingType | null {
    this.sessions.set(session.session_id, session);
    if (this.endingType) session.ending = this.endingType;
    return this.endingType;
  }

  remove(session_id: string): void {
    this.sessions.delete(session_id);
  }

  get(session_id: string): AgentSession | undefined {
    return this.sessions.get(session_id);
  }

  all(): AgentSession[] {
    return [...this.sessions.values()];
  }

  forHost(host_id: AssistantHostId): AgentSession[] {
    return this.all().filter((session) => session.host_id === host_id);
  }

  /**
   * Marks every session of `host_id` revoked and notifies it. Their next call
   * returns `CONSENT_REVOKED`; other hosts are untouched. Returns the number
   * of sessions revoked.
   */
  revokeHost(host_id: AssistantHostId): number {
    const sessions = this.forHost(host_id);
    for (const session of sessions) {
      session.revoked = true;
      session.notify('revoked');
    }
    return sessions.length;
  }

  /**
   * Story 71.4: the host was enabled again. Clears `revoked` on its still-open
   * sessions, so their next call is gated by the grant again instead of the
   * sticky `CONSENT_REVOKED`. No notify. Returns the sessions restored.
   */
  restoreHost(host_id: AssistantHostId): number {
    const sessions = this.forHost(host_id);
    for (const session of sessions) session.revoked = false;
    return sessions.length;
  }

  /**
   * Story 70.6: sends `notify type` to every session and marks it ending, so
   * its later calls are refused (`MCP_DISABLED` for `disabled`,
   * `LEDGER_NOT_RUNNING` for `shutdown`). A session already shutting down is
   * never moved back to `disabled`. Returns the sessions it marked.
   */
  markEnding(type: LedgerEndingType): AgentSession[] {
    if (this.endingType !== 'shutdown') this.endingType = type;
    const marked: AgentSession[] = [];
    for (const session of this.all()) {
      if (session.ending === 'shutdown' && type === 'disabled') continue;
      session.ending = type;
      session.notify(type);
      marked.push(session);
    }
    return marked;
  }

  /** Closes every session and forgets it. */
  closeAll(): void {
    for (const session of this.all()) session.close();
    this.sessions.clear();
  }
}
