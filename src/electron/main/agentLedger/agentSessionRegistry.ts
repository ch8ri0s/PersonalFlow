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

export interface AgentSession {
  readonly session_id: string;
  readonly host_id: AssistantHostId;
  readonly profile: AgentProfile;
  readonly protocol: number;
  readonly created_at: string;
  /** Set by {@link AgentSessionRegistry.revokeHost}; calls then refuse. */
  revoked: boolean;
  /** Sends a ledger-to-proxy `notify` on this session's connection. */
  notify(type: LedgerNotifyType): void;
  /** Ends the connection. */
  close(): void;
}

export class AgentSessionRegistry {
  private readonly sessions = new Map<string, AgentSession>();

  get size(): number {
    return this.sessions.size;
  }

  add(session: AgentSession): void {
    this.sessions.set(session.session_id, session);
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

  /** Notifies every session, closes it and forgets it. */
  closeAll(type: LedgerNotifyType): void {
    for (const session of this.all()) {
      session.notify(type);
      session.close();
    }
    this.sessions.clear();
  }
}
