// SPDX-License-Identifier: EUPL-1.2
/**
 * Audit records of the ledger `hello` (Story 70.1; security spec §0.11 item
 * 7). Both go through `AuditLogService.logEvent('data_access', …)` so the
 * closed `AuditEventType` union does not change:
 *
 * - refused: `{ action: 'agent_hello_refused', host_id, host_authenticated:
 *   false, reason, at }`, no `session_id`, coalesced per `(host, reason)`
 *   within 10 s;
 * - accepted: `{ action: 'agent_hello', host_id, session_id, profile, at }`.
 *
 * Audit failures are logged and swallowed: they never change what the
 * connection does.
 */
import { logger } from '../../../utils/logger';
import type { AuditLogSink } from '../../../mcp/auditSink';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../../../mcp/catalog/types';
import type { HelloRefusalReason } from './helloHandshake';
import {
  RefusalCoalescer,
  type CoalescerScheduler,
  type RefusalSummary,
} from './refusalCoalescer';

export const AGENT_HELLO_ACTION = 'agent_hello';
export const AGENT_HELLO_REFUSED_ACTION = 'agent_hello_refused';

export class LedgerAuditor {
  private readonly coalescer: RefusalCoalescer;
  /** Writes not finished yet; {@link flush} awaits them (Story 70.6). */
  private readonly pendingWrites = new Set<Promise<void>>();

  constructor(
    private readonly sink: () => AuditLogSink | null,
    private readonly now: () => number = Date.now,
    schedule?: CoalescerScheduler
  ) {
    this.coalescer = new RefusalCoalescer({
      onSummary: (summary) => this.writeSummary(summary),
      now,
      schedule,
    });
  }

  helloRefused(
    host_id: AssistantHostId | null,
    reason: HelloRefusalReason
  ): void {
    if (!this.coalescer.admit(host_id, reason)) return;
    this.write('Agent connection refused', {
      action: AGENT_HELLO_REFUSED_ACTION,
      host_id,
      host_authenticated: false,
      reason,
      at: this.at(),
    });
  }

  /**
   * Writes every pending coalesced count now (ledger stop) and resolves once
   * every audit write still in flight has finished. Never rejects.
   */
  async flush(): Promise<void> {
    this.coalescer.flushAll();
    await Promise.all([...this.pendingWrites]);
  }

  /** One record for the refusals folded into a window. */
  private writeSummary(summary: RefusalSummary): void {
    this.write('Agent connections refused (coalesced)', {
      action: AGENT_HELLO_REFUSED_ACTION,
      host_id: summary.host,
      host_authenticated: false,
      reason: summary.reason,
      coalesced: summary.suppressed,
      at: this.at(),
    });
  }

  helloAccepted(session: {
    host_id: AssistantHostId;
    session_id: string;
    profile: AgentProfile;
  }): void {
    this.write('Agent session opened', {
      action: AGENT_HELLO_ACTION,
      host_id: session.host_id,
      session_id: session.session_id,
      profile: session.profile,
      at: this.at(),
    });
  }

  private at(): string {
    return new Date(this.now()).toISOString();
  }

  private write(description: string, metadata: Record<string, unknown>): void {
    const sink = this.sink();
    if (!sink) {
      logger.warn('Agent ledger audit skipped: audit log unavailable', {
        action: metadata.action,
      });
      return;
    }
    const pending = sink
      .logEvent('data_access', description, {
        integration: 'mcp',
        processed_locally: true,
        metadata_json: JSON.stringify(metadata),
      })
      .then((result) => {
        if (!result.success) {
          logger.warn('Agent ledger audit write failed', {
            action: metadata.action,
            error: result.error,
          });
        }
      })
      .catch((error: unknown) => {
        logger.warn('Agent ledger audit write threw', {
          action: metadata.action,
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => this.pendingWrites.delete(pending));
    this.pendingWrites.add(pending);
  }
}
